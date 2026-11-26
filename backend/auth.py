import os
from pathlib import Path
from typing import Any

import requests
from dotenv import dotenv_values, load_dotenv
from fastapi import Depends, Header, HTTPException

from database import get_session

BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")


def _get_firebase_api_key() -> str:
    key = os.getenv("FIREBASE_API_KEY", "").strip()
    if key:
        return key
    frontend_env = BACKEND_DIR.parent / "frontend" / ".env"
    if frontend_env.exists():
        values = dotenv_values(frontend_env)
        return str(values.get("VITE_FIREBASE_API_KEY", "")).strip()
    return ""


def verify_firebase_google_token(id_token: str) -> dict[str, Any]:
    """
    Verify a Firebase ID token using Firebase Identity Toolkit accounts:lookup
    and enforce optional ADMIN_EMAILS allow-list.
    """
    api_key = _get_firebase_api_key()
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="FIREBASE_API_KEY is not configured on the backend.",
        )

    resp = requests.post(
        f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={api_key}",
        json={"idToken": id_token},
        timeout=10,
    )
    if not resp.ok:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Google Firebase token.",
        )

    users = resp.json().get("users") or []
    if not users:
        raise HTTPException(status_code=401, detail="Firebase user not found.")

    fb_user = users[0]
    email = (fb_user.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(
            status_code=401, detail="Google account email is missing."
        )

    allowed_admins_raw = os.getenv("ADMIN_EMAILS", "").strip()
    if allowed_admins_raw:
        allowed_admins = {
            e.strip().lower() for e in allowed_admins_raw.split(",") if e.strip()
        }
        if email not in allowed_admins:
            raise HTTPException(
                status_code=403,
                detail="This Google account is not authorized as an Admin.",
            )

    return {
        "email": email,
        "name": (fb_user.get("displayName") or email).strip(),
    }


def _extract_bearer_token(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please log in.",
        )
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Missing bearer token.")
    return token


def get_current_user(
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """Resolve and validate the current authenticated Admin or User session."""
    token = _extract_bearer_token(authorization)
    session = get_session(token)
    if not session:
        raise HTTPException(
            status_code=401,
            detail="Session expired or invalid. Please log in again.",
        )
    return session


def require_admin(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Ensure the current authenticated session has Admin privileges."""
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=403,
            detail="Admin access required.",
        )
    return current_user
