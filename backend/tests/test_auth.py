from unittest.mock import patch

import jwt
import pytest

from config.settings import Env, Settings
from models.enums import AuthMethod
from services.auth import (
    InvalidTokenError,
    _parse_dev_token,
    verify_token,
)


def test_parse_dev_token_valid():
    p = _parse_dev_token("dev:u_google_123:google")
    assert p.uid == "u_google_123"
    assert p.auth_method == AuthMethod.google

    p_guest = _parse_dev_token("dev:guest_abc:guest")
    assert p_guest.uid == "guest_abc"
    assert p_guest.auth_method == AuthMethod.guest


def test_parse_dev_token_invalid():
    with pytest.raises(InvalidTokenError, match="malformed dev token"):
        _parse_dev_token("invalid_token")

    with pytest.raises(InvalidTokenError, match="dev token has no uid"):
        _parse_dev_token("dev::google")

    with pytest.raises(InvalidTokenError, match="unknown auth method"):
        _parse_dev_token("dev:u_123:unknown_method")


@pytest.mark.asyncio
async def test_verify_dev_token_in_dev_env():
    p = await verify_token("dev:seeker_test:google")
    assert p.uid == "seeker_test"
    assert p.auth_method == AuthMethod.google


@pytest.mark.asyncio
async def test_verify_dev_token_rejected_in_prod():
    prod_settings = Settings(
        env=Env.production,
        auth_allow_insecure_dev_tokens=False,
    )
    with (
        patch("services.auth.get_settings", return_value=prod_settings),
        pytest.raises(InvalidTokenError, match="rejected outside development"),
    ):
        await verify_token("dev:seeker_test:google")


@pytest.mark.asyncio
async def test_verify_google_id_token_success():
    fake_payload = {
        "iss": "https://accounts.google.com",
        "sub": "10987654321",
        "email": "seeker@example.com",
    }
    secret = "secret-key-that-is-at-least-32-bytes-long"
    fake_token = jwt.encode(fake_payload, secret, algorithm="HS256")

    with patch(
        "services.auth.google_id_token.verify_oauth2_token",
        return_value=fake_payload,
    ):
        principal = await verify_token(fake_token)
        assert principal.uid == "google_10987654321"
        assert principal.auth_method == AuthMethod.google
        assert principal.email == "seeker@example.com"


@pytest.mark.asyncio
async def test_verify_google_access_token_success():
    fake_token = "ya29.a0ARrdaM_fake_access_token_123"
    fake_tokeninfo = {
        "audience": "1044050797112-rcb0in38u14enk2q4p47ij6t1370vum8.apps.googleusercontent.com",
        "user_id": "9876543210",
        "email": "access_seeker@example.com",
        "scope": "openid email profile",
    }

    class MockResponse:
        status_code = 200

        def json(self):
            return fake_tokeninfo

    class MockAsyncClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, params=None):
            return MockResponse()

    with patch("httpx.AsyncClient", return_value=MockAsyncClient()):
        principal = await verify_token(fake_token)
        assert principal.uid == "google_9876543210"
        assert principal.auth_method == AuthMethod.google
        assert principal.email == "access_seeker@example.com"


@pytest.mark.asyncio
async def test_verify_google_access_token_mismatch():
    fake_token = "ya29.a0ARrdaM_mismatch_token"
    fake_tokeninfo = {
        "audience": "other-unauthorized-client-id.apps.googleusercontent.com",
        "user_id": "9876543210",
    }

    class MockResponse:
        status_code = 200

        def json(self):
            return fake_tokeninfo

    class MockAsyncClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, params=None):
            return MockResponse()

    with (
        patch("httpx.AsyncClient", return_value=MockAsyncClient()),
        pytest.raises(InvalidTokenError, match="audience mismatch"),
    ):
        await verify_token(fake_token)


@pytest.mark.asyncio
async def test_verify_firebase_id_token_google_provider():
    fake_payload = {
        "iss": "https://securetoken.google.com/project-philip-501910",
        "uid": "fb_user_456",
        "email": "user@gmail.com",
        "firebase": {"sign_in_provider": "google.com"},
    }
    secret = "secret-key-that-is-at-least-32-bytes-long"
    fake_token = jwt.encode(fake_payload, secret, algorithm="HS256")

    with (
        patch("firebase_admin.auth.verify_id_token", return_value=fake_payload),
        patch("services.auth._ensure_firebase_app"),
    ):
        principal = await verify_token(fake_token)
        assert principal.uid == "fb_user_456"
        assert principal.auth_method == AuthMethod.google
        assert principal.email == "user@gmail.com"
