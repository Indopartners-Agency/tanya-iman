"""Token verification.

Seeker identity comes from a Google ID token (Google Sign-In), a Firebase ID
token (Firebase Auth), or a dev token in development environments.

In development, `AUTH_ALLOW_INSECURE_DEV_TOKENS` accepts `dev:<uid>:<method>` so
the app runs with no external identity provider. Outside development, dev tokens
are strictly rejected.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

import jwt
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from config import get_settings
from models.enums import AuthMethod


class InvalidTokenError(Exception):
    pass


@dataclass(frozen=True)
class Principal:
    uid: str
    auth_method: AuthMethod
    email: str | None = None


def _parse_dev_token(token: str) -> Principal:
    try:
        _, uid, method = token.split(":", 2)
    except ValueError as exc:
        raise InvalidTokenError("malformed dev token") from exc
    if not uid:
        raise InvalidTokenError("dev token has no uid")
    try:
        return Principal(uid=uid, auth_method=AuthMethod(method))
    except ValueError as exc:
        raise InvalidTokenError(f"unknown auth method '{method}'") from exc


def _decode_unverified_claims(token: str) -> dict[str, Any]:
    try:
        return jwt.decode(token, options={"verify_signature": False})
    except Exception as exc:
        raise InvalidTokenError(f"malformed token: {exc}") from exc


async def _verify_google_token(token: str) -> Principal:
    settings = get_settings()
    audience = settings.google_client_id.strip() or None

    # Google OAuth2 Access Token (e.g. from popup flow initTokenClient)
    if token.startswith("ya29."):
        import httpx

        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    "https://oauth2.googleapis.com/tokeninfo",
                    params={"access_token": token},
                )
                if resp.status_code != 200:
                    raise InvalidTokenError(
                        f"Google access token invalid (status {resp.status_code})"
                    )
                data = resp.json()
                token_aud = data.get("audience") or data.get("issued_to")
                if audience and token_aud and token_aud != audience:
                    raise InvalidTokenError("Google access token audience mismatch")
                user_id = data.get("user_id") or data.get("sub")
                if not user_id:
                    raise InvalidTokenError("Google access token missing user id")
                email = data.get("email")
                return Principal(
                    uid=f"google_{user_id}",
                    auth_method=AuthMethod.google,
                    email=email,
                )
        except InvalidTokenError:
            raise
        except Exception as exc:
            raise InvalidTokenError(f"Google access token verification error: {exc}") from exc

    # Google ID Token (JWT)
    try:
        claims = google_id_token.verify_oauth2_token(
            token,
            google_requests.Request(),
            audience=audience,
        )
    except Exception as exc:
        raise InvalidTokenError(f"Google ID token verification failed: {exc}") from exc

    sub = claims.get("sub")
    if not sub:
        raise InvalidTokenError("Google ID token missing 'sub' claim")

    email = claims.get("email")
    return Principal(uid=f"google_{sub}", auth_method=AuthMethod.google, email=email)


def _ensure_firebase_app():
    import firebase_admin
    from firebase_admin import credentials

    if firebase_admin._apps:
        return firebase_admin.get_app()

    settings = get_settings()
    if settings.firebase_service_account:
        try:
            sa_info = json.loads(settings.firebase_service_account)
            cred = credentials.Certificate(sa_info)
            return firebase_admin.initialize_app(cred)
        except Exception:
            pass

    return firebase_admin.initialize_app()


async def _verify_firebase_token(token: str) -> Principal:
    try:
        from firebase_admin import auth as fb_auth

        _ensure_firebase_app()
        decoded = fb_auth.verify_id_token(token)
    except Exception as exc:
        raise InvalidTokenError(f"Firebase ID token verification failed: {exc}") from exc

    uid = decoded.get("uid")
    if not uid:
        raise InvalidTokenError("Firebase token missing 'uid'")

    email = decoded.get("email")
    provider = decoded.get("firebase", {}).get("sign_in_provider", "")

    if provider == "google.com":
        auth_method = AuthMethod.google
    elif provider == "phone":
        auth_method = AuthMethod.sms
    elif provider == "whatsapp":
        auth_method = AuthMethod.whatsapp
    elif provider == "anonymous":
        auth_method = AuthMethod.guest
    else:
        auth_method = AuthMethod.google if "google" in provider else AuthMethod.guest

    return Principal(uid=uid, auth_method=auth_method, email=email)


async def verify_token(token: str) -> Principal:
    settings = get_settings()

    if token.startswith("dev:"):
        if not (settings.is_development and settings.auth_allow_insecure_dev_tokens):
            raise InvalidTokenError("dev tokens are rejected outside development")
        return _parse_dev_token(token)

    if token.startswith("ya29."):
        return await _verify_google_token(token)

    # Inspect token issuer to route to either Google ID Token or Firebase ID Token verifier
    claims = _decode_unverified_claims(token)
    iss = str(claims.get("iss", ""))

    if "accounts.google.com" in iss:
        return await _verify_google_token(token)

    if "securetoken.google.com" in iss:
        return await _verify_firebase_token(token)

    # Fallback attempt if iss is non-standard
    try:
        return await _verify_google_token(token)
    except InvalidTokenError:
        return await _verify_firebase_token(token)
