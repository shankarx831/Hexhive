import json
import sqlite3
import uuid
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Literal, Optional

import jwt
from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .config import (
    ALLOWED_IMAGE_EXTENSIONS,
    BASE_DIR,
    CORS_ORIGINS,
    MAX_IMAGE_SIZE_BYTES,
    UPLOAD_DIR,
)
from .database import db_session, init_db, utc_now_iso
from .security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from .supabase_client import check_connection as check_supabase_connection
from .supabase_client import is_supabase_configured


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="HexHive Admin & Inventory API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

bearer_scheme = HTTPBearer(auto_error=False)


# ---------- Models ----------

class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, max_length=200)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6, max_length=200)


class TransactionRequest(BaseModel):
    type: Literal["GIVE", "RECEIVE"]
    quantity: int = Field(..., gt=0, le=1_000_000)
    party: str = Field(default="", max_length=200)
    borrower_name: str = Field(default="", max_length=200)
    borrower_phone: str = Field(default="", max_length=50)
    expected_return_date: Optional[str] = Field(default=None, max_length=20)
    note: str = Field(default="", max_length=500)


class CreateLoanRequest(BaseModel):
    product_id: int
    quantity: int = Field(..., gt=0, le=1_000_000)
    borrower_name: str = Field(default="", max_length=200)
    borrower_phone: str = Field(default="", max_length=50)
    expected_return_date: Optional[str] = Field(default=None, max_length=20)
    note: str = Field(default="", max_length=500)


class ReturnLoanRequest(BaseModel):
    quantity: Optional[int] = Field(default=None, gt=0, le=1_000_000)
    note: str = Field(default="", max_length=500)


class SaveInvoiceRequest(BaseModel):
    inv_no: str = Field(..., min_length=1, max_length=100)
    date: str = Field(..., min_length=1, max_length=30)
    customer_name: str = Field(default="", max_length=250)
    customer_addr: str = Field(default="", max_length=500)
    customer_phone: str = Field(default="", max_length=50)
    buyer_gst: str = Field(default="", max_length=50)
    gst_mode: Literal["inclusive", "exclusive"] = "inclusive"
    gst_rate: float = Field(default=18, ge=0, le=100)
    tax_type: Literal["cgst_sgst", "igst"] = "cgst_sgst"
    display_options: dict = Field(default_factory=lambda: {"showBankDetails": True, "showBuyerGst": True})
    items: list = Field(default_factory=list)
    subtotal: float = 0
    cgst: float = 0
    sgst: float = 0
    igst: float = 0
    total_tax: float = 0
    grand_total: float = 0


# ---------- Helpers ----------

def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> dict:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )

    username = payload.get("sub")
    if not username:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload.",
        )

    with db_session() as conn:
        user = conn.execute(
            "SELECT id, username, role, created_at FROM users WHERE username = ?",
            (username,),
        ).fetchone()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found.",
        )
    return dict(user)


def compute_stock_status(quantity: int, min_stock: int) -> str:
    if quantity <= 0:
        return "out_of_stock"
    if quantity <= min_stock:
        return "low_stock"
    return "in_stock"


def serialize_product(row: sqlite3.Row, borrowed_qty: int = 0) -> dict:
    data = dict(row)
    image_path = data.get("image_path")
    data["image_url"] = f"/uploads/{image_path}" if image_path else None
    data["stock_status"] = compute_stock_status(data["quantity"], data["min_stock"])
    data["borrowed_quantity"] = int(borrowed_qty)
    data["total_owned"] = int(data["quantity"]) + int(borrowed_qty)
    data["total_value"] = round(float(data["quantity"]) * float(data["unit_price"]), 2)
    return data


def _borrowed_counts(conn: sqlite3.Connection) -> dict[int, int]:
    rows = conn.execute(
        """
        SELECT product_id, COALESCE(SUM(quantity_borrowed - quantity_returned), 0) AS out_qty
        FROM loans
        WHERE product_id IS NOT NULL AND status IN ('borrowed', 'partial')
        GROUP BY product_id
        """
    ).fetchall()
    return {int(r["product_id"]): int(r["out_qty"]) for r in rows}


def serialize_loan(row: sqlite3.Row) -> dict:
    data = dict(row)
    remaining = max(0, int(data["quantity_borrowed"]) - int(data["quantity_returned"]))
    data["quantity_remaining"] = remaining
    exp = data.get("expected_return_date")
    due_status = "returned" if data["status"] == "returned" else "on_time"
    days_until_due = None

    if data["status"] != "returned" and exp:
        try:
            due_date = date.fromisoformat(exp[:10])
            days_until_due = (due_date - date.today()).days
            if days_until_due < 0:
                due_status = "overdue"
            elif days_until_due <= 2:
                due_status = "due_soon"
            else:
                due_status = "on_time"
        except ValueError:
            due_status = "no_due_date"
    elif data["status"] != "returned":
        due_status = "no_due_date"

    data["due_status"] = due_status
    data["days_until_due"] = days_until_due
    return data


async def save_product_image(upload: UploadFile) -> str:
    filename = upload.filename or ""
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported image format. Allowed: {', '.join(sorted(ALLOWED_IMAGE_EXTENSIONS))}",
        )

    content = await upload.read()
    if len(content) > MAX_IMAGE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image size exceeds the 5 MB limit.",
        )

    stored_name = f"{uuid.uuid4().hex}{ext}"
    dest = UPLOAD_DIR / stored_name
    dest.write_bytes(content)
    return stored_name


def remove_image_file(image_path: Optional[str]) -> None:
    if not image_path:
        return
    # Prevent path traversal by using basename only
    safe_name = Path(image_path).name
    target = UPLOAD_DIR / safe_name
    if target.exists() and target.is_file():
        try:
            target.unlink()
        except OSError:
            pass


# ---------- Health ----------

@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "hexhive-api",
        "supabase_configured": is_supabase_configured(),
    }


@app.get("/api/admin/supabase-status")
def supabase_status(_: dict = Depends(get_current_user)):
    return check_supabase_connection()


# ---------- Protected Admin JS Modules ----------

PROTECTED_MODULES_DIR = BASE_DIR / "protected_modules"
ALLOWED_PROTECTED_MODULES = {"certificate", "invoice"}


@app.get("/api/admin/modules/{module_name}.js")
def get_protected_module(
    module_name: str,
    _: dict = Depends(get_current_user),
):
    """Serve admin-only Certificate and Invoice JS modules only to authenticated admins."""
    if module_name not in ALLOWED_PROTECTED_MODULES:
        raise HTTPException(status_code=404, detail="Module not found.")

    module_path = PROTECTED_MODULES_DIR / f"{module_name}.js"
    if not module_path.exists() or not module_path.is_file():
        raise HTTPException(
            status_code=404,
            detail=f"Protected module '{module_name}' is not built. Run 'npm run build:protected'.",
        )

    return FileResponse(
        path=str(module_path),
        media_type="application/javascript",
        headers={
            "Cache-Control": "no-store, private",
            "X-Content-Type-Options": "nosniff",
        },
    )


# ---------- Auth Routes ----------

@app.post("/api/auth/login")
def login(body: LoginRequest):
    username = body.username.strip()
    with db_session() as conn:
        user = conn.execute(
            "SELECT id, username, password_hash, role, created_at FROM users WHERE username = ?",
            (username,),
        ).fetchone()

    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    token = create_access_token(
        subject=user["username"],
        role=user["role"],
        user_id=user["id"],
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user["id"],
            "username": user["username"],
            "role": user["role"],
            "created_at": user["created_at"],
        },
    }


@app.post("/api/auth/logout")
def logout():
    return {"message": "Signed out successfully."}


@app.get("/api/auth/me")
def me(current_user: dict = Depends(get_current_user)):
    return {"user": current_user}


@app.post("/api/auth/change-password")
def change_password(
    body: ChangePasswordRequest,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        row = conn.execute(
            "SELECT password_hash FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()
        if not row or not verify_password(body.current_password, row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(body.new_password), current_user["id"]),
        )
    return {"message": "Password updated successfully."}


# ---------- Inventory Insights ----------

@app.get("/api/inventory/insights")
def get_insights(_: dict = Depends(get_current_user)):
    with db_session() as conn:
        borrowed_map = _borrowed_counts(conn)
        products = [
            serialize_product(r, borrowed_map.get(r["id"], 0))
            for r in conn.execute("SELECT * FROM products").fetchall()
        ]
        all_active_loans = [
            serialize_loan(r)
            for r in conn.execute(
                """
                SELECT * FROM loans
                WHERE status IN ('borrowed', 'partial')
                ORDER BY
                    CASE WHEN expected_return_date IS NULL OR expected_return_date = '' THEN 1 ELSE 0 END,
                    expected_return_date ASC,
                    borrowed_at DESC
                """
            ).fetchall()
        ]
        recent_tx = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM transactions ORDER BY created_at DESC, id DESC LIMIT 8"
            ).fetchall()
        ]
        tx_summary = conn.execute(
            """
            SELECT
                COUNT(*) AS total_transactions,
                COALESCE(SUM(CASE WHEN type = 'RECEIVE' THEN quantity ELSE 0 END), 0) AS total_received,
                COALESCE(SUM(CASE WHEN type = 'GIVE' THEN quantity ELSE 0 END), 0) AS total_given,
                COALESCE(SUM(CASE WHEN type = 'RECEIVE' THEN 1 ELSE 0 END), 0) AS receive_count,
                COALESCE(SUM(CASE WHEN type = 'GIVE' THEN 1 ELSE 0 END), 0) AS give_count
            FROM transactions
            """
        ).fetchone()

    total_products = len(products)
    total_units = sum(p["quantity"] for p in products)
    total_borrowed_units = sum(l["quantity_remaining"] for l in all_active_loans)
    total_owned_units = total_units + total_borrowed_units
    total_value = round(sum(p["total_value"] for p in products), 2)
    in_stock_count = sum(1 for p in products if p["stock_status"] == "in_stock")
    low_stock_count = sum(1 for p in products if p["stock_status"] == "low_stock")
    out_of_stock_count = sum(1 for p in products if p["stock_status"] == "out_of_stock")

    overdue_loans = [l for l in all_active_loans if l["due_status"] == "overdue"]
    due_soon_loans = [l for l in all_active_loans if l["due_status"] == "due_soon"]

    category_map: dict[str, dict] = {}
    for p in products:
        cat = p["category"] or "General"
        entry = category_map.setdefault(
            cat,
            {"category": cat, "count": 0, "units": 0, "borrowed": 0, "value": 0.0},
        )
        entry["count"] += 1
        entry["units"] += p["quantity"]
        entry["borrowed"] += p["borrowed_quantity"]
        entry["value"] = round(entry["value"] + p["total_value"], 2)

    categories = sorted(category_map.values(), key=lambda c: (c["units"] + c["borrowed"]), reverse=True)
    low_stock_items = sorted(
        [p for p in products if p["stock_status"] in ("low_stock", "out_of_stock")],
        key=lambda p: (0 if p["quantity"] == 0 else 1, p["quantity"]),
    )[:8]

    return {
        "total_products": total_products,
        "total_units": total_units,
        "total_available_units": total_units,
        "total_borrowed_units": total_borrowed_units,
        "total_owned_units": total_owned_units,
        "total_value": total_value,
        "active_loans_count": len(all_active_loans),
        "overdue_loans_count": len(overdue_loans),
        "due_soon_loans_count": len(due_soon_loans),
        "in_stock_count": in_stock_count,
        "low_stock_count": low_stock_count,
        "out_of_stock_count": out_of_stock_count,
        "total_transactions": tx_summary["total_transactions"],
        "total_received": tx_summary["total_received"],
        "total_given": tx_summary["total_given"],
        "receive_count": tx_summary["receive_count"],
        "give_count": tx_summary["give_count"],
        "categories": categories,
        "low_stock_items": low_stock_items,
        "active_loans": all_active_loans[:8],
        "overdue_loans": overdue_loans[:8],
        "recent_transactions": recent_tx,
    }


# ---------- Products CRUD ----------

@app.get("/api/inventory/products")
def list_products(
    search: str = Query(default=""),
    category: str = Query(default=""),
    stock_status: str = Query(default=""),
    _: dict = Depends(get_current_user),
):
    query = "SELECT * FROM products WHERE 1=1"
    params: list = []

    if search.strip():
        like = f"%{search.strip()}%"
        query += " AND (name LIKE ? OR COALESCE(sku, '') LIKE ? OR COALESCE(description, '') LIKE ? OR category LIKE ?)"
        params.extend([like, like, like, like])

    if category.strip() and category != "ALL":
        query += " AND category = ?"
        params.append(category.strip())

    query += " ORDER BY updated_at DESC, id DESC"

    with db_session() as conn:
        borrowed_map = _borrowed_counts(conn)
        rows = conn.execute(query, params).fetchall()
        products = [serialize_product(r, borrowed_map.get(r["id"], 0)) for r in rows]

    if stock_status and stock_status != "ALL":
        products = [p for p in products if p["stock_status"] == stock_status]

    return {"products": products}


@app.get("/api/inventory/products/{product_id}")
def get_product(product_id: int, _: dict = Depends(get_current_user)):
    with db_session() as conn:
        row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Product not found.")
        borrowed_map = _borrowed_counts(conn)
    return {"product": serialize_product(row, borrowed_map.get(row["id"], 0))}


@app.post("/api/inventory/products", status_code=status.HTTP_201_CREATED)
async def create_product(
    name: str = Form(...),
    sku: str = Form(""),
    category: str = Form("General"),
    description: str = Form(""),
    quantity: int = Form(0),
    unit: str = Form("pcs"),
    min_stock: int = Form(5),
    unit_price: float = Form(0.0),
    image: Optional[UploadFile] = File(None),
    current_user: dict = Depends(get_current_user),
):
    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Product name is required.")
    if quantity < 0 or min_stock < 0 or unit_price < 0:
        raise HTTPException(status_code=400, detail="Quantity, min stock, and price cannot be negative.")

    clean_sku = sku.strip() or None
    image_path = await save_product_image(image) if (image and image.filename) else None
    now = utc_now_iso()

    try:
        with db_session() as conn:
            cursor = conn.execute(
                """
                INSERT INTO products
                    (name, sku, category, description, quantity, unit, min_stock, unit_price, image_path, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clean_name,
                    clean_sku,
                    category.strip() or "General",
                    description.strip(),
                    quantity,
                    unit.strip() or "pcs",
                    min_stock,
                    round(float(unit_price), 2),
                    image_path,
                    now,
                    now,
                ),
            )
            product_id = cursor.lastrowid

            # Log initial stock as an automated RECEIVE transaction if quantity > 0
            if quantity > 0:
                conn.execute(
                    """
                    INSERT INTO transactions
                        (product_id, product_name, product_sku, type, quantity, previous_quantity, new_quantity, party, note, performed_by, created_at)
                    VALUES (?, ?, ?, 'RECEIVE', ?, 0, ?, 'Initial Stock', 'Opening balance on product creation', ?, ?)
                    """,
                    (product_id, clean_name, clean_sku, quantity, quantity, current_user["username"], now),
                )

            row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    except sqlite3.IntegrityError:
        remove_image_file(image_path)
        raise HTTPException(status_code=409, detail="A product with that SKU already exists.")
    except Exception:
        remove_image_file(image_path)
        raise

    return {"product": serialize_product(row)}


@app.put("/api/inventory/products/{product_id}")
async def update_product(
    product_id: int,
    name: str = Form(...),
    sku: str = Form(""),
    category: str = Form("General"),
    description: str = Form(""),
    unit: str = Form("pcs"),
    min_stock: int = Form(5),
    unit_price: float = Form(0.0),
    remove_image: bool = Form(False),
    image: Optional[UploadFile] = File(None),
    _: dict = Depends(get_current_user),
):
    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Product name is required.")
    if min_stock < 0 or unit_price < 0:
        raise HTTPException(status_code=400, detail="Min stock and price cannot be negative.")

    with db_session() as conn:
        existing = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=404, detail="Product not found.")

    old_image = existing["image_path"]
    new_image_path = old_image
    uploaded_image = None

    if image and image.filename:
        uploaded_image = await save_product_image(image)
        new_image_path = uploaded_image
    elif remove_image:
        new_image_path = None

    clean_sku = sku.strip() or None
    now = utc_now_iso()

    try:
        with db_session() as conn:
            conn.execute(
                """
                UPDATE products
                SET name = ?, sku = ?, category = ?, description = ?, unit = ?,
                    min_stock = ?, unit_price = ?, image_path = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    clean_name,
                    clean_sku,
                    category.strip() or "General",
                    description.strip(),
                    unit.strip() or "pcs",
                    min_stock,
                    round(float(unit_price), 2),
                    new_image_path,
                    now,
                    product_id,
                ),
            )
            row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    except sqlite3.IntegrityError:
        remove_image_file(uploaded_image)
        raise HTTPException(status_code=409, detail="A product with that SKU already exists.")
    except Exception:
        remove_image_file(uploaded_image)
        raise

    if (uploaded_image or remove_image) and old_image and old_image != new_image_path:
        remove_image_file(old_image)

    return {"product": serialize_product(row)}


@app.delete("/api/inventory/products/{product_id}")
def delete_product(product_id: int, _: dict = Depends(get_current_user)):
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Product not found.")
        conn.execute("DELETE FROM products WHERE id = ?", (product_id,))

    remove_image_file(existing["image_path"])
    return {"message": "Product deleted successfully.", "id": product_id}


# ---------- Lab Borrowing / Loans ----------

@app.get("/api/inventory/loans")
def list_loans(
    loan_status: str = Query(default="all", alias="status"),
    product_id: Optional[int] = Query(default=None),
    search: str = Query(default=""),
    limit: int = Query(default=300, ge=1, le=1000),
    _: dict = Depends(get_current_user),
):
    query = "SELECT * FROM loans WHERE 1=1"
    params: list = []

    if loan_status == "active":
        query += " AND status IN ('borrowed', 'partial')"
    elif loan_status == "returned":
        query += " AND status = 'returned'"
    elif loan_status == "overdue":
        query += " AND status IN ('borrowed', 'partial')"

    if product_id is not None:
        query += " AND product_id = ?"
        params.append(product_id)

    if search.strip():
        like = f"%{search.strip()}%"
        query += " AND (product_name LIKE ? OR COALESCE(product_sku, '') LIKE ? OR COALESCE(borrower_name, '') LIKE ? OR COALESCE(borrower_phone, '') LIKE ? OR COALESCE(note, '') LIKE ?)"
        params.extend([like, like, like, like, like])

    query += """
        ORDER BY
            CASE WHEN status IN ('borrowed', 'partial') THEN 0 ELSE 1 END,
            CASE WHEN expected_return_date IS NULL OR expected_return_date = '' THEN 1 ELSE 0 END,
            expected_return_date ASC,
            borrowed_at DESC
        LIMIT ?
    """
    params.append(limit)

    with db_session() as conn:
        rows = conn.execute(query, params).fetchall()
        loans = [serialize_loan(r) for r in rows]

    if loan_status == "overdue":
        loans = [l for l in loans if l["due_status"] == "overdue"]

    return {"loans": loans}


@app.post("/api/inventory/loans", status_code=status.HTTP_201_CREATED)
def create_loan(
    body: CreateLoanRequest,
    current_user: dict = Depends(get_current_user),
):
    now = utc_now_iso()
    exp_date = body.expected_return_date.strip() if body.expected_return_date else None
    if exp_date:
        try:
            date.fromisoformat(exp_date[:10])
            exp_date = exp_date[:10]
        except ValueError:
            raise HTTPException(status_code=400, detail="Expected return date must be YYYY-MM-DD.")
    else:
        exp_date = None

    b_name = body.borrower_name.strip()
    b_phone = body.borrower_phone.strip()
    party_label = b_name or "Lab Borrower"
    if b_phone:
        party_label = f"{party_label} ({b_phone})"

    with db_session() as conn:
        product = conn.execute("SELECT * FROM products WHERE id = ?", (body.product_id,)).fetchone()
        if not product:
            raise HTTPException(status_code=404, detail="Product not found.")

        prev_qty = int(product["quantity"])
        if body.quantity > prev_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Not enough available in lab. Available: {prev_qty} {product['unit']}.",
            )
        new_qty = prev_qty - body.quantity

        conn.execute(
            "UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?",
            (new_qty, now, body.product_id),
        )
        loan_cursor = conn.execute(
            """
            INSERT INTO loans
                (product_id, product_name, product_sku, quantity_borrowed, quantity_returned,
                 borrower_name, borrower_phone, borrowed_at, expected_return_date, status,
                 note, issued_by, updated_at)
            VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, 'borrowed', ?, ?, ?)
            """,
            (
                body.product_id,
                product["name"],
                product["sku"],
                body.quantity,
                b_name,
                b_phone,
                now,
                exp_date,
                body.note.strip(),
                current_user["username"],
                now,
            ),
        )
        loan_id = loan_cursor.lastrowid

        conn.execute(
            """
            INSERT INTO transactions
                (product_id, product_name, product_sku, type, quantity, previous_quantity, new_quantity,
                 party, borrower_name, borrower_phone, expected_return_date, loan_id, note, performed_by, created_at)
            VALUES (?, ?, ?, 'GIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                body.product_id,
                product["name"],
                product["sku"],
                body.quantity,
                prev_qty,
                new_qty,
                party_label,
                b_name,
                b_phone,
                exp_date,
                loan_id,
                body.note.strip(),
                current_user["username"],
                now,
            ),
        )

        borrowed_map = _borrowed_counts(conn)
        updated_product = conn.execute("SELECT * FROM products WHERE id = ?", (body.product_id,)).fetchone()
        loan_row = conn.execute("SELECT * FROM loans WHERE id = ?", (loan_id,)).fetchone()

    return {
        "product": serialize_product(updated_product, borrowed_map.get(body.product_id, 0)),
        "loan": serialize_loan(loan_row),
    }


@app.post("/api/inventory/loans/{loan_id}/return")
def return_loan(
    loan_id: int,
    body: ReturnLoanRequest,
    current_user: dict = Depends(get_current_user),
):
    now = utc_now_iso()
    with db_session() as conn:
        loan = conn.execute("SELECT * FROM loans WHERE id = ?", (loan_id,)).fetchone()
        if not loan:
            raise HTTPException(status_code=404, detail="Borrow record not found.")
        if loan["status"] == "returned":
            raise HTTPException(status_code=400, detail="This item has already been fully returned.")

        remaining = int(loan["quantity_borrowed"]) - int(loan["quantity_returned"])
        return_qty = body.quantity if body.quantity is not None else remaining
        if return_qty > remaining:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot return {return_qty}. Only {remaining} still borrowed.",
            )

        new_returned = int(loan["quantity_returned"]) + return_qty
        new_status = "returned" if new_returned >= int(loan["quantity_borrowed"]) else "partial"
        returned_at = now if new_status == "returned" else loan["returned_at"]

        conn.execute(
            """
            UPDATE loans
            SET quantity_returned = ?, status = ?, returned_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_returned, new_status, returned_at, now, loan_id),
        )

        product_id = loan["product_id"]
        prev_qty = 0
        new_qty = return_qty
        updated_product = None

        if product_id is not None:
            product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
            if product:
                prev_qty = int(product["quantity"])
                new_qty = prev_qty + return_qty
                conn.execute(
                    "UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?",
                    (new_qty, now, product_id),
                )
                updated_product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()

        b_name = loan["borrower_name"] or ""
        b_phone = loan["borrower_phone"] or ""
        party_label = f"Returned by {b_name or 'Lab Borrower'}"
        if b_phone:
            party_label = f"{party_label} ({b_phone})"

        conn.execute(
            """
            INSERT INTO transactions
                (product_id, product_name, product_sku, type, quantity, previous_quantity, new_quantity,
                 party, borrower_name, borrower_phone, expected_return_date, loan_id, note, performed_by, created_at)
            VALUES (?, ?, ?, 'RECEIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                product_id,
                loan["product_name"],
                loan["product_sku"],
                return_qty,
                prev_qty,
                new_qty,
                party_label,
                b_name,
                b_phone,
                loan["expected_return_date"],
                loan_id,
                body.note.strip() or ("Full return" if new_status == "returned" else "Partial return"),
                current_user["username"],
                now,
            ),
        )

        borrowed_map = _borrowed_counts(conn)
        updated_loan = conn.execute("SELECT * FROM loans WHERE id = ?", (loan_id,)).fetchone()

    return {
        "loan": serialize_loan(updated_loan),
        "product": serialize_product(updated_product, borrowed_map.get(product_id, 0)) if updated_product else None,
    }


# ---------- Transactions (Give / Receive) ----------

@app.post("/api/inventory/products/{product_id}/transaction", status_code=status.HTTP_201_CREATED)
def create_transaction(
    product_id: int,
    body: TransactionRequest,
    current_user: dict = Depends(get_current_user),
):
    now = utc_now_iso()
    with db_session() as conn:
        product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
        if not product:
            raise HTTPException(status_code=404, detail="Product not found.")

        prev_qty = int(product["quantity"])
        if body.type == "GIVE":
            if body.quantity > prev_qty:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock. Available: {prev_qty} {product['unit']}.",
                )
            new_qty = prev_qty - body.quantity
        else:
            new_qty = prev_qty + body.quantity

        conn.execute(
            "UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?",
            (new_qty, now, product_id),
        )
        tx_cursor = conn.execute(
            """
            INSERT INTO transactions
                (product_id, product_name, product_sku, type, quantity, previous_quantity, new_quantity,
                 party, borrower_name, borrower_phone, expected_return_date, note, performed_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                product_id,
                product["name"],
                product["sku"],
                body.type,
                body.quantity,
                prev_qty,
                new_qty,
                body.party.strip(),
                body.borrower_name.strip(),
                body.borrower_phone.strip(),
                body.expected_return_date,
                body.note.strip(),
                current_user["username"],
                now,
            ),
        )

        borrowed_map = _borrowed_counts(conn)
        updated_product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
        tx_row = conn.execute("SELECT * FROM transactions WHERE id = ?", (tx_cursor.lastrowid,)).fetchone()

    return {
        "product": serialize_product(updated_product, borrowed_map.get(product_id, 0)),
        "transaction": dict(tx_row),
    }


@app.get("/api/inventory/transactions")
def list_transactions(
    tx_type: str = Query(default="ALL", alias="type"),
    product_id: Optional[int] = Query(default=None),
    search: str = Query(default=""),
    limit: int = Query(default=200, ge=1, le=1000),
    _: dict = Depends(get_current_user),
):
    query = "SELECT * FROM transactions WHERE 1=1"
    params: list = []

    if tx_type in ("GIVE", "RECEIVE"):
        query += " AND type = ?"
        params.append(tx_type)

    if product_id is not None:
        query += " AND product_id = ?"
        params.append(product_id)

    if search.strip():
        like = f"%{search.strip()}%"
        query += " AND (product_name LIKE ? OR COALESCE(product_sku, '') LIKE ? OR COALESCE(party, '') LIKE ? OR COALESCE(note, '') LIKE ? OR performed_by LIKE ?)"
        params.extend([like, like, like, like, like])

    query += " ORDER BY created_at DESC, id DESC LIMIT ?"
    params.append(limit)

    with db_session() as conn:
        rows = conn.execute(query, params).fetchall()

    return {"transactions": [dict(r) for r in rows]}


# ---------- Invoices (Save & Retrieve by Invoice Number) ----------

def serialize_invoice(row: sqlite3.Row) -> dict:
    data = dict(row)
    try:
        data["display_options"] = json.loads(data.pop("display_options_json", "{}") or "{}")
    except json.JSONDecodeError:
        data["display_options"] = {"showBankDetails": True, "showBuyerGst": True}
    try:
        data["items"] = json.loads(data.pop("items_json", "[]") or "[]")
    except json.JSONDecodeError:
        data["items"] = []
    return data


@app.get("/api/invoices")
def list_invoices(
    search: str = Query(default=""),
    limit: int = Query(default=100, ge=1, le=500),
    _: dict = Depends(get_current_user),
):
    query = "SELECT * FROM invoices WHERE 1=1"
    params: list = []
    if search.strip():
        like = f"%{search.strip()}%"
        query += " AND (inv_no LIKE ? OR COALESCE(customer_name, '') LIKE ? OR COALESCE(customer_phone, '') LIKE ?)"
        params.extend([like, like, like])
    query += " ORDER BY updated_at DESC, id DESC LIMIT ?"
    params.append(limit)
    with db_session() as conn:
        rows = conn.execute(query, params).fetchall()
    return {"invoices": [serialize_invoice(r) for r in rows]}


@app.get("/api/invoices/{inv_no}")
def get_invoice_by_number(
    inv_no: str,
    _: dict = Depends(get_current_user),
):
    clean_no = inv_no.strip()
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM invoices WHERE inv_no = ? COLLATE NOCASE",
            (clean_no,),
        ).fetchone()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Invoice '{clean_no}' not found.",
        )
    return {"invoice": serialize_invoice(row)}


@app.post("/api/invoices")
def save_invoice(
    body: SaveInvoiceRequest,
    current_user: dict = Depends(get_current_user),
):
    clean_no = body.inv_no.strip()
    if not clean_no:
        raise HTTPException(status_code=400, detail="Invoice number is required.")

    now = utc_now_iso()
    display_json = json.dumps(body.display_options or {})
    items_json = json.dumps(body.items or [])

    with db_session() as conn:
        existing = conn.execute(
            "SELECT id FROM invoices WHERE inv_no = ? COLLATE NOCASE",
            (clean_no,),
        ).fetchone()

        if existing:
            conn.execute(
                """
                UPDATE invoices
                SET inv_no = ?, date = ?, customer_name = ?, customer_addr = ?,
                    customer_phone = ?, buyer_gst = ?, gst_mode = ?, gst_rate = ?,
                    tax_type = ?, display_options_json = ?, items_json = ?,
                    subtotal = ?, cgst = ?, sgst = ?, igst = ?, total_tax = ?,
                    grand_total = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    clean_no,
                    body.date.strip(),
                    body.customer_name.strip(),
                    body.customer_addr.strip(),
                    body.customer_phone.strip(),
                    body.buyer_gst.strip(),
                    body.gst_mode,
                    float(body.gst_rate),
                    body.tax_type,
                    display_json,
                    items_json,
                    float(body.subtotal),
                    float(body.cgst),
                    float(body.sgst),
                    float(body.igst),
                    float(body.total_tax),
                    float(body.grand_total),
                    now,
                    existing["id"],
                ),
            )
            row = conn.execute("SELECT * FROM invoices WHERE id = ?", (existing["id"],)).fetchone()
            action = "updated"
        else:
            cursor = conn.execute(
                """
                INSERT INTO invoices
                    (inv_no, date, customer_name, customer_addr, customer_phone, buyer_gst,
                     gst_mode, gst_rate, tax_type, display_options_json, items_json,
                     subtotal, cgst, sgst, igst, total_tax, grand_total,
                     created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clean_no,
                    body.date.strip(),
                    body.customer_name.strip(),
                    body.customer_addr.strip(),
                    body.customer_phone.strip(),
                    body.buyer_gst.strip(),
                    body.gst_mode,
                    float(body.gst_rate),
                    body.tax_type,
                    display_json,
                    items_json,
                    float(body.subtotal),
                    float(body.cgst),
                    float(body.sgst),
                    float(body.igst),
                    float(body.total_tax),
                    float(body.grand_total),
                    current_user["username"],
                    now,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM invoices WHERE id = ?", (cursor.lastrowid,)).fetchone()
            action = "created"

    return {"invoice": serialize_invoice(row), "action": action}


@app.delete("/api/invoices/{inv_no}")
def delete_invoice(
    inv_no: str,
    _: dict = Depends(get_current_user),
):
    clean_no = inv_no.strip()
    with db_session() as conn:
        existing = conn.execute(
            "SELECT id FROM invoices WHERE inv_no = ? COLLATE NOCASE",
            (clean_no,),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Invoice '{clean_no}' not found.")
        conn.execute("DELETE FROM invoices WHERE id = ?", (existing["id"],))
    return {"message": f"Invoice '{clean_no}' deleted.", "inv_no": clean_no}


# ---------- Public Frontend Static Bundle (Single-Service Deploy) ----------

FRONTEND_BUILD_DIR = (BASE_DIR.parent / "frontend" / "build").resolve()


@app.get("/{full_path:path}", include_in_schema=False)
def serve_frontend(full_path: str):
    """Serve built React/Vite static assets and fall back to index.html for SPA routes."""
    if full_path.startswith("api/") or full_path == "api" or full_path.startswith("uploads/"):
        raise HTTPException(status_code=404, detail="Not found.")

    if not FRONTEND_BUILD_DIR.exists():
        raise HTTPException(
            status_code=404,
            detail="Frontend bundle not built. Run 'cd frontend && npm run build'.",
        )

    if full_path:
        candidate = (FRONTEND_BUILD_DIR / full_path).resolve()
        # Prevent path traversal outside frontend/build
        if candidate.is_relative_to(FRONTEND_BUILD_DIR) and candidate.is_file():
            return FileResponse(str(candidate))

    index_file = FRONTEND_BUILD_DIR / "index.html"
    if index_file.is_file():
        return FileResponse(str(index_file))
    raise HTTPException(status_code=404, detail="Frontend index.html not found.")
