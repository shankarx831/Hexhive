def _sample_invoice(inv_no="208", customer_name="Acme Labs"):
    return {
        "inv_no": inv_no,
        "date": "2026-12-19",
        "customer_name": customer_name,
        "customer_addr": "Puducherry, India",
        "customer_phone": "9876543210",
        "buyer_gst": "34AABCU9603R1ZM",
        "gst_mode": "inclusive",
        "gst_rate": 18,
        "tax_type": "cgst_sgst",
        "display_options": {"showBankDetails": True, "showBuyerGst": True},
        "items": [
            {"id": 1, "desc": "DevOps Training", "hsn": "999293", "qty": 1, "total": 11800}
        ],
        "subtotal": 10000,
        "cgst": 900,
        "sgst": 900,
        "igst": 0,
        "total_tax": 1800,
        "grand_total": 11800,
    }


def test_invoices_require_auth(client):
    assert client.get("/api/invoices").status_code == 401
    assert client.get("/api/invoices/208").status_code == 401
    assert client.post("/api/invoices", json=_sample_invoice()).status_code == 401
    assert client.delete("/api/invoices/208").status_code == 401


def test_save_and_retrieve_invoice_case_insensitive(client, auth_headers):
    save = client.post("/api/invoices", json=_sample_invoice("INV-208", "Beta Corp"), headers=auth_headers)
    assert save.status_code == 200
    assert save.json()["action"] == "created"

    # Case-insensitive lookup
    get = client.get("/api/invoices/inv-208", headers=auth_headers)
    assert get.status_code == 200
    inv = get.json()["invoice"]
    assert inv["inv_no"] == "INV-208"
    assert inv["customer_name"] == "Beta Corp"
    assert inv["grand_total"] == 11800
    assert len(inv["items"]) == 1
    assert inv["display_options"]["showBuyerGst"] is True


def test_update_existing_invoice_by_number(client, auth_headers):
    assert client.post("/api/invoices", json=_sample_invoice("301", "First Name"), headers=auth_headers).json()["action"] == "created"

    upd = client.post("/api/invoices", json=_sample_invoice("301", "Updated Name"), headers=auth_headers)
    assert upd.status_code == 200
    assert upd.json()["action"] == "updated"
    assert upd.json()["invoice"]["customer_name"] == "Updated Name"

    all_invs = client.get("/api/invoices", headers=auth_headers).json()["invoices"]
    assert len(all_invs) == 1


def test_search_and_delete_invoice(client, auth_headers):
    client.post("/api/invoices", json=_sample_invoice("401", "Alpha Tech"), headers=auth_headers)
    client.post("/api/invoices", json=_sample_invoice("402", "Omega Systems"), headers=auth_headers)

    by_name = client.get("/api/invoices?search=Omega", headers=auth_headers).json()["invoices"]
    assert len(by_name) == 1 and by_name[0]["inv_no"] == "402"

    assert client.get("/api/invoices/999").status_code == 401
    assert client.get("/api/invoices/999", headers=auth_headers).status_code == 404

    assert client.delete("/api/invoices/401", headers=auth_headers).status_code == 200
    assert client.get("/api/invoices/401", headers=auth_headers).status_code == 404
    assert client.delete("/api/invoices/401", headers=auth_headers).status_code == 404
