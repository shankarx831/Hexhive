import base64

from backend import main

ONE_PX_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


def test_products_require_auth(client):
    assert client.get("/api/inventory/products").status_code == 401
    assert client.post("/api/inventory/products", data={"name": "Item"}).status_code == 401


def test_create_product_logs_opening_stock(client, auth_headers):
    resp = client.post(
        "/api/inventory/products",
        data={
            "name": "Raspberry Pi 5",
            "sku": "LAB-RPI-01",
            "category": "Hardware",
            "description": "4GB lab board",
            "quantity": "6",
            "unit": "kits",
            "min_stock": "2",
            "unit_price": "0",
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201
    product = resp.json()["product"]
    assert product["name"] == "Raspberry Pi 5"
    assert product["quantity"] == 6
    assert product["borrowed_quantity"] == 0
    assert product["stock_status"] == "in_stock"

    # Opening stock automatically creates a RECEIVE transaction
    tx_resp = client.get("/api/inventory/transactions?type=RECEIVE", headers=auth_headers)
    assert tx_resp.status_code == 200
    txs = tx_resp.json()["transactions"]
    assert len(txs) == 1
    assert txs[0]["product_name"] == "Raspberry Pi 5"
    assert txs[0]["quantity"] == 6


def test_create_product_with_image_and_remove_on_edit(client, auth_headers):
    resp = client.post(
        "/api/inventory/products",
        data={
            "name": "ESP32 DevKit",
            "sku": "LAB-ESP-01",
            "category": "Microcontrollers",
            "quantity": "10",
            "unit": "pcs",
            "min_stock": "3",
        },
        files={"image": ("esp32.png", ONE_PX_PNG, "image/png")},
        headers=auth_headers,
    )
    assert resp.status_code == 201
    product = resp.json()["product"]
    assert product["image_url"] is not None
    image_filename = product["image_path"]
    assert (main.UPLOAD_DIR / image_filename).exists()

    # Edit and remove image
    edit_resp = client.put(
        f"/api/inventory/products/{product['id']}",
        data={
            "name": "ESP32 DevKit v2",
            "sku": "LAB-ESP-01",
            "category": "Microcontrollers",
            "description": "Updated board",
            "unit": "pcs",
            "min_stock": "3",
            "unit_price": "0",
            "remove_image": "true",
        },
        headers=auth_headers,
    )
    assert edit_resp.status_code == 200
    updated = edit_resp.json()["product"]
    assert updated["name"] == "ESP32 DevKit v2"
    assert updated["image_url"] is None
    assert not (main.UPLOAD_DIR / image_filename).exists()


def test_reject_invalid_image_extension(client, auth_headers):
    resp = client.post(
        "/api/inventory/products",
        data={"name": "Bad File Item", "quantity": "1"},
        files={"image": ("notes.txt", b"hello", "text/plain")},
        headers=auth_headers,
    )
    assert resp.status_code == 400


def test_reject_duplicate_sku_and_negative_values(client, auth_headers):
    first = client.post(
        "/api/inventory/products",
        data={"name": "Arduino Uno", "sku": "LAB-ARD-01", "quantity": "3"},
        headers=auth_headers,
    )
    assert first.status_code == 201

    dup = client.post(
        "/api/inventory/products",
        data={"name": "Arduino Uno Copy", "sku": "LAB-ARD-01", "quantity": "2"},
        headers=auth_headers,
    )
    assert dup.status_code == 409

    neg = client.post(
        "/api/inventory/products",
        data={"name": "Negative Item", "quantity": "-5"},
        headers=auth_headers,
    )
    assert neg.status_code == 400


def test_list_filters_and_delete_preserves_history(client, auth_headers):
    p1 = client.post(
        "/api/inventory/products",
        data={"name": "Multimeter", "sku": "LAB-MM-01", "category": "Tools", "quantity": "1", "min_stock": "2"},
        headers=auth_headers,
    ).json()["product"]
    client.post(
        "/api/inventory/products",
        data={"name": "HDMI Cable", "sku": "LAB-HD-01", "category": "Cables", "quantity": "10", "min_stock": "2"},
        headers=auth_headers,
    )

    # Search
    res = client.get("/api/inventory/products?search=Multi", headers=auth_headers).json()["products"]
    assert len(res) == 1 and res[0]["sku"] == "LAB-MM-01"

    # Category filter
    res = client.get("/api/inventory/products?category=Cables", headers=auth_headers).json()["products"]
    assert len(res) == 1 and res[0]["sku"] == "LAB-HD-01"

    # Low stock filter
    res = client.get("/api/inventory/products?stock_status=low_stock", headers=auth_headers).json()["products"]
    assert len(res) == 1 and res[0]["id"] == p1["id"]

    # Delete product
    assert client.delete(f"/api/inventory/products/{p1['id']}", headers=auth_headers).status_code == 200
    assert client.get(f"/api/inventory/products/{p1['id']}", headers=auth_headers).status_code == 404

    # Historical transaction kept with product_id NULL
    txs = client.get("/api/inventory/transactions?search=Multimeter", headers=auth_headers).json()["transactions"]
    assert len(txs) == 1
    assert txs[0]["product_id"] is None
