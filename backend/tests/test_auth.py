from datetime import datetime, timedelta, timezone

import jwt

from backend import config, database


def test_health_check(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_default_admin_is_seeded_with_hashed_password(client):
    with database.db_session() as conn:
        row = conn.execute(
            "SELECT username, password_hash, role FROM users WHERE username = ?",
            (config.DEFAULT_ADMIN_USERNAME,),
        ).fetchone()
    assert row is not None
    assert row["role"] == "admin"
    assert row["password_hash"] != config.DEFAULT_ADMIN_PASSWORD
    assert row["password_hash"].startswith("scrypt$")


def test_login_success(client):
    resp = client.post(
        "/api/auth/login",
        json={
            "username": config.DEFAULT_ADMIN_USERNAME,
            "password": config.DEFAULT_ADMIN_PASSWORD,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == config.DEFAULT_ADMIN_USERNAME
    assert data["user"]["role"] == "admin"


def test_login_rejects_wrong_password(client):
    resp = client.post(
        "/api/auth/login",
        json={
            "username": config.DEFAULT_ADMIN_USERNAME,
            "password": "incorrect-password",
        },
    )
    assert resp.status_code == 401


def test_login_rejects_unknown_user(client):
    resp = client.post(
        "/api/auth/login",
        json={"username": "no_such_user", "password": "secret"},
    )
    assert resp.status_code == 401


def test_me_requires_valid_token(client, auth_headers):
    # No token
    assert client.get("/api/auth/me").status_code == 401

    # Invalid token
    assert (
        client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code
        == 401
    )

    # Expired token
    expired = jwt.encode(
        {
            "sub": config.DEFAULT_ADMIN_USERNAME,
            "role": "admin",
            "uid": 1,
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        config.JWT_SECRET_KEY,
        algorithm=config.JWT_ALGORITHM,
    )
    assert (
        client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code
        == 401
    )

    # Valid token
    ok = client.get("/api/auth/me", headers=auth_headers)
    assert ok.status_code == 200
    assert ok.json()["user"]["username"] == config.DEFAULT_ADMIN_USERNAME


def test_logout_endpoint(client):
    resp = client.post("/api/auth/logout")
    assert resp.status_code == 200


def test_change_password_flow(client, auth_headers):
    # Wrong current password rejected
    bad = client.post(
        "/api/auth/change-password",
        json={"current_password": "wrong", "new_password": "NewPassword@123"},
        headers=auth_headers,
    )
    assert bad.status_code == 400

    # Valid password change
    ok = client.post(
        "/api/auth/change-password",
        json={
            "current_password": config.DEFAULT_ADMIN_PASSWORD,
            "new_password": "NewPassword@123",
        },
        headers=auth_headers,
    )
    assert ok.status_code == 200

    # Old password no longer works
    old_login = client.post(
        "/api/auth/login",
        json={
            "username": config.DEFAULT_ADMIN_USERNAME,
            "password": config.DEFAULT_ADMIN_PASSWORD,
        },
    )
    assert old_login.status_code == 401

    # New password works
    new_login = client.post(
        "/api/auth/login",
        json={
            "username": config.DEFAULT_ADMIN_USERNAME,
            "password": "NewPassword@123",
        },
    )
    assert new_login.status_code == 200
