import pytest


@pytest.mark.parametrize("module_name", ["certificate", "invoice"])
def test_protected_module_requires_auth(client, module_name):
    resp = client.get(f"/api/admin/modules/{module_name}.js")
    assert resp.status_code == 401


@pytest.mark.parametrize("module_name", ["certificate", "invoice"])
def test_protected_module_served_when_authenticated(client, auth_headers, module_name):
    resp = client.get(f"/api/admin/modules/{module_name}.js", headers=auth_headers)
    assert resp.status_code == 200
    assert "javascript" in resp.headers.get("content-type", "").lower()
    assert "no-store" in resp.headers.get("cache-control", "").lower()
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert len(resp.content) > 1000


def test_unknown_protected_module_returns_404(client, auth_headers):
    resp = client.get("/api/admin/modules/nonexistent.js", headers=auth_headers)
    assert resp.status_code == 404


def test_path_traversal_attempt_rejected(client, auth_headers):
    resp = client.get("/api/admin/modules/..%2Fmain.js", headers=auth_headers)
    assert resp.status_code in (400, 404)
