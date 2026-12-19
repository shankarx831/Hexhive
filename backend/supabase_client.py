"""Lightweight httpx client for Supabase Storage & PostgREST (low memory for Render Free)."""

from typing import Any, Optional

import httpx

from .config import SUPABASE_SECRET_KEY, SUPABASE_STORAGE_BUCKET, SUPABASE_URL


def is_supabase_configured() -> bool:
    return bool(SUPABASE_URL and SUPABASE_SECRET_KEY)


def _headers(extra: Optional[dict[str, str]] = None) -> dict[str, str]:
    hdrs = {
        "apikey": SUPABASE_SECRET_KEY,
        "Authorization": f"Bearer {SUPABASE_SECRET_KEY}",
    }
    if extra:
        hdrs.update(extra)
    return hdrs


def public_image_url(filename: str) -> str:
    return f"{SUPABASE_URL}/storage/v1/object/public/{SUPABASE_STORAGE_BUCKET}/{filename}"


def upload_image(filename: str, content: bytes, content_type: str) -> Optional[str]:
    """Upload image bytes to Supabase Storage and return its public URL."""
    if not is_supabase_configured():
        return None
    url = f"{SUPABASE_URL}/storage/v1/object/{SUPABASE_STORAGE_BUCKET}/{filename}"
    resp = httpx.post(
        url,
        content=content,
        headers=_headers({"Content-Type": content_type, "x-upsert": "true"}),
        timeout=20,
    )
    if resp.status_code in (200, 201):
        return public_image_url(filename)
    raise RuntimeError(f"Supabase Storage upload failed ({resp.status_code}): {resp.text}")


def delete_image(filename: str) -> None:
    """Remove an image from Supabase Storage (best-effort)."""
    if not is_supabase_configured() or not filename:
        return
    url = f"{SUPABASE_URL}/storage/v1/object/{SUPABASE_STORAGE_BUCKET}"
    try:
        httpx.delete(
            url,
            json={"prefixes": [filename]},
            headers=_headers({"Content-Type": "application/json"}),
            timeout=10,
        )
    except Exception:
        pass


def rest_request(
    method: str,
    table: str,
    params: Optional[dict[str, Any]] = None,
    json_body: Optional[Any] = None,
    prefer: Optional[str] = None,
) -> httpx.Response:
    """Send a PostgREST request to Supabase using the server secret key."""
    url = f"{SUPABASE_URL}/rest/v1/{table}"
    extra = {"Content-Type": "application/json"}
    if prefer:
        extra["Prefer"] = prefer
    return httpx.request(
        method,
        url,
        params=params,
        json=json_body,
        headers=_headers(extra),
        timeout=20,
    )


def check_connection() -> dict[str, Any]:
    """Verify Supabase REST and Storage reachability without leaking secrets."""
    if not is_supabase_configured():
        return {"configured": False, "status": "not_configured"}
    try:
        rest = httpx.get(f"{SUPABASE_URL}/rest/v1/", headers=_headers(), timeout=10)
        storage = httpx.get(f"{SUPABASE_URL}/storage/v1/bucket", headers=_headers(), timeout=10)
        tables = []
        if rest.status_code == 200:
            tables = sorted(
                p.lstrip("/") for p in rest.json().get("paths", {}).keys() if p != "/"
            )
        buckets = []
        if storage.status_code == 200:
            buckets = [b.get("name") for b in storage.json()]
        return {
            "configured": True,
            "url": SUPABASE_URL,
            "rest_status": rest.status_code,
            "storage_status": storage.status_code,
            "tables": tables,
            "buckets": buckets,
        }
    except Exception as exc:
        return {"configured": True, "status": "error", "error": str(exc)}
