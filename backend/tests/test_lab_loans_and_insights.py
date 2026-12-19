from datetime import date, timedelta


def _create_item(client, auth_headers, name="Arduino Kit", sku="LAB-KIT-01", qty=5):
    resp = client.post(
        "/api/inventory/products",
        data={
            "name": name,
            "sku": sku,
            "category": "Lab Hardware",
            "quantity": str(qty),
            "unit": "kits",
            "min_stock": "2",
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201
    return resp.json()["product"]


def test_borrow_with_optional_fields_omitted(client, auth_headers):
    item = _create_item(client, auth_headers, qty=4)
    resp = client.post(
        "/api/inventory/loans",
        json={"product_id": item["id"], "quantity": 1},
        headers=auth_headers,
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["product"]["quantity"] == 3
    assert data["product"]["borrowed_quantity"] == 1
    assert data["loan"]["borrower_name"] == ""
    assert data["loan"]["borrower_phone"] == ""
    assert data["loan"]["due_status"] == "no_due_date"


def test_due_status_overdue_due_soon_and_on_time(client, auth_headers):
    item = _create_item(client, auth_headers, qty=10)
    today = date.today()

    overdue = client.post(
        "/api/inventory/loans",
        json={
            "product_id": item["id"],
            "quantity": 1,
            "borrower_name": "Arjun",
            "borrower_phone": "9876543210",
            "expected_return_date": (today - timedelta(days=3)).isoformat(),
        },
        headers=auth_headers,
    ).json()["loan"]
    assert overdue["due_status"] == "overdue"
    assert overdue["days_until_due"] == -3

    due_soon = client.post(
        "/api/inventory/loans",
        json={
            "product_id": item["id"],
            "quantity": 1,
            "borrower_name": "Priya",
            "expected_return_date": (today + timedelta(days=1)).isoformat(),
        },
        headers=auth_headers,
    ).json()["loan"]
    assert due_soon["due_status"] == "due_soon"

    on_time = client.post(
        "/api/inventory/loans",
        json={
            "product_id": item["id"],
            "quantity": 1,
            "borrower_name": "Karan",
            "expected_return_date": (today + timedelta(days=10)).isoformat(),
        },
        headers=auth_headers,
    ).json()["loan"]
    assert on_time["due_status"] == "on_time"

    # Overdue filter returns only Arjun
    overdue_list = client.get("/api/inventory/loans?status=overdue", headers=auth_headers).json()["loans"]
    assert len(overdue_list) == 1
    assert overdue_list[0]["borrower_name"] == "Arjun"

    # Insights reflect all 3 active loans
    ins = client.get("/api/inventory/insights", headers=auth_headers).json()
    assert ins["total_products"] == 1
    assert ins["total_available_units"] == 7
    assert ins["total_borrowed_units"] == 3
    assert ins["total_owned_units"] == 10
    assert ins["active_loans_count"] == 3
    assert ins["overdue_loans_count"] == 1
    assert ins["due_soon_loans_count"] == 1


def test_borrow_more_than_available_is_rejected(client, auth_headers):
    item = _create_item(client, auth_headers, qty=2)
    resp = client.post(
        "/api/inventory/loans",
        json={"product_id": item["id"], "quantity": 5, "borrower_name": "Too Many"},
        headers=auth_headers,
    )
    assert resp.status_code == 400
    after = client.get(f"/api/inventory/products/{item['id']}", headers=auth_headers).json()["product"]
    assert after["quantity"] == 2


def test_partial_full_and_double_return(client, auth_headers):
    item = _create_item(client, auth_headers, qty=5)
    loan = client.post(
        "/api/inventory/loans",
        json={"product_id": item["id"], "quantity": 3, "borrower_name": "Batch 12"},
        headers=auth_headers,
    ).json()["loan"]

    # Over-return blocked
    assert (
        client.post(
            f"/api/inventory/loans/{loan['id']}/return",
            json={"quantity": 4},
            headers=auth_headers,
        ).status_code
        == 400
    )

    # Partial return (1 of 3)
    partial = client.post(
        f"/api/inventory/loans/{loan['id']}/return",
        json={"quantity": 1, "note": "Returned one kit"},
        headers=auth_headers,
    )
    assert partial.status_code == 200
    p_data = partial.json()
    assert p_data["loan"]["status"] == "partial"
    assert p_data["loan"]["quantity_remaining"] == 2
    assert p_data["product"]["quantity"] == 3
    assert p_data["product"]["borrowed_quantity"] == 2

    # Full return (remaining 2)
    full = client.post(
        f"/api/inventory/loans/{loan['id']}/return",
        json={"note": "Returned remaining"},
        headers=auth_headers,
    )
    assert full.status_code == 200
    f_data = full.json()
    assert f_data["loan"]["status"] == "returned"
    assert f_data["loan"]["returned_at"] is not None
    assert f_data["product"]["quantity"] == 5
    assert f_data["product"]["borrowed_quantity"] == 0

    # Double return blocked
    assert (
        client.post(
            f"/api/inventory/loans/{loan['id']}/return",
            json={},
            headers=auth_headers,
        ).status_code
        == 400
    )

    # Check returned filter
    returned_list = client.get("/api/inventory/loans?status=returned", headers=auth_headers).json()["loans"]
    assert len(returned_list) == 1
    assert returned_list[0]["id"] == loan["id"]
