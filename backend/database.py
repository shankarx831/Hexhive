import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from .config import DB_PATH, DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USERNAME
from .security import hash_password


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create database tables and seed the default admin user if missing."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'admin',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                sku TEXT UNIQUE,
                category TEXT NOT NULL DEFAULT 'General',
                description TEXT DEFAULT '',
                quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
                unit TEXT NOT NULL DEFAULT 'pcs',
                min_stock INTEGER NOT NULL DEFAULT 5 CHECK (min_stock >= 0),
                unit_price REAL NOT NULL DEFAULT 0.0 CHECK (unit_price >= 0),
                image_path TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER,
                product_name TEXT NOT NULL,
                product_sku TEXT,
                type TEXT NOT NULL CHECK (type IN ('GIVE', 'RECEIVE')),
                quantity INTEGER NOT NULL CHECK (quantity > 0),
                previous_quantity INTEGER NOT NULL,
                new_quantity INTEGER NOT NULL,
                party TEXT DEFAULT '',
                borrower_name TEXT DEFAULT '',
                borrower_phone TEXT DEFAULT '',
                expected_return_date TEXT,
                loan_id INTEGER,
                note TEXT DEFAULT '',
                performed_by TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS loans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER,
                product_name TEXT NOT NULL,
                product_sku TEXT,
                quantity_borrowed INTEGER NOT NULL CHECK (quantity_borrowed > 0),
                quantity_returned INTEGER NOT NULL DEFAULT 0 CHECK (quantity_returned >= 0),
                borrower_name TEXT DEFAULT '',
                borrower_phone TEXT DEFAULT '',
                borrowed_at TEXT NOT NULL,
                expected_return_date TEXT,
                returned_at TEXT,
                status TEXT NOT NULL DEFAULT 'borrowed' CHECK (status IN ('borrowed', 'partial', 'returned')),
                note TEXT DEFAULT '',
                issued_by TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS invoices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                inv_no TEXT UNIQUE NOT NULL,
                date TEXT NOT NULL,
                customer_name TEXT DEFAULT '',
                customer_addr TEXT DEFAULT '',
                customer_phone TEXT DEFAULT '',
                buyer_gst TEXT DEFAULT '',
                gst_mode TEXT NOT NULL DEFAULT 'inclusive',
                gst_rate REAL NOT NULL DEFAULT 18,
                tax_type TEXT NOT NULL DEFAULT 'cgst_sgst',
                display_options_json TEXT NOT NULL DEFAULT '{}',
                items_json TEXT NOT NULL DEFAULT '[]',
                subtotal REAL NOT NULL DEFAULT 0,
                cgst REAL NOT NULL DEFAULT 0,
                sgst REAL NOT NULL DEFAULT 0,
                igst REAL NOT NULL DEFAULT 0,
                total_tax REAL NOT NULL DEFAULT 0,
                grand_total REAL NOT NULL DEFAULT 0,
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
            CREATE INDEX IF NOT EXISTS idx_transactions_product_id ON transactions(product_id);
            CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);
            CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
            CREATE INDEX IF NOT EXISTS idx_loans_product_id ON loans(product_id);
            CREATE INDEX IF NOT EXISTS idx_loans_expected_return ON loans(expected_return_date);
            CREATE INDEX IF NOT EXISTS idx_invoices_inv_no ON invoices(inv_no);
            """
        )

        # Safe migrations for existing transactions table
        tx_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(transactions)").fetchall()
        }
        for col, ddl in [
            ("borrower_name", "ALTER TABLE transactions ADD COLUMN borrower_name TEXT DEFAULT ''"),
            ("borrower_phone", "ALTER TABLE transactions ADD COLUMN borrower_phone TEXT DEFAULT ''"),
            ("expected_return_date", "ALTER TABLE transactions ADD COLUMN expected_return_date TEXT"),
            ("loan_id", "ALTER TABLE transactions ADD COLUMN loan_id INTEGER"),
        ]:
            if col not in tx_cols:
                conn.execute(ddl)

        existing = conn.execute(
            "SELECT id FROM users WHERE username = ?",
            (DEFAULT_ADMIN_USERNAME,),
        ).fetchone()
        if not existing:
            conn.execute(
                "INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)",
                (
                    DEFAULT_ADMIN_USERNAME,
                    hash_password(DEFAULT_ADMIN_PASSWORD),
                    "admin",
                    utc_now_iso(),
                ),
            )
