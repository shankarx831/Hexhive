import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure repo root is importable
ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend import config, database, main  # noqa: E402


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """Provide a TestClient backed by an isolated temp SQLite DB and uploads folder."""
    db_file = tmp_path / "test_hexhive.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(config, "DB_PATH", db_file)
    monkeypatch.setattr(database, "DB_PATH", db_file)
    monkeypatch.setattr(config, "UPLOAD_DIR", upload_dir)
    monkeypatch.setattr(main, "UPLOAD_DIR", upload_dir)

    database.init_db()

    with TestClient(main.app) as tc:
        yield tc


@pytest.fixture()
def auth_headers(client):
    """Sign in as the seeded admin user and return Authorization headers."""
    resp = client.post(
        "/api/auth/login",
        json={
            "username": config.DEFAULT_ADMIN_USERNAME,
            "password": config.DEFAULT_ADMIN_PASSWORD,
        },
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
