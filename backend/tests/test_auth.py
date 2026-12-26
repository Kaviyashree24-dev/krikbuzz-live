"""Automated tests for Phase 2: Authentication, bcrypt, JWT, and role protection."""

import uuid

from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import User
from app.security import create_access_token, hash_password, require_admin, verify_password


async def test_health_contract_preserved(client: AsyncClient) -> None:
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_bcrypt_hashing_and_verification() -> None:
    raw = "StrongPass123!"
    hashed = hash_password(raw)
    assert hashed != raw
    assert hashed.startswith("$2")
    assert verify_password(raw, hashed) is True
    assert verify_password("WrongPass123!", hashed) is False
    # Over 72 bytes should safely fail verification without crashing
    assert verify_password("a" * 80, hashed) is False


async def test_signup_creates_fan_and_hides_password(
    client: AsyncClient, db_session: AsyncSession, unique_email: str
) -> None:
    client.created_emails.append(unique_email)  # type: ignore[attr-defined]

    resp = await client.post(
        "/api/auth/signup",
        json={
            "email": f"  {unique_email.upper()}  ",
            "password": "CricketFanPassword1!",
            "name": "  Riya Verma  ",
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert "token" in data and isinstance(data["token"], str) and len(data["token"]) > 20
    user = data["user"]
    assert user["email"] == unique_email
    assert user["name"] == "Riya Verma"
    assert user["role"] == "fan"
    assert "password" not in user
    assert "password_hash" not in user

    # Verify stored password in PostgreSQL is hashed, never plaintext
    db_user = (
        await db_session.execute(select(User).where(User.email == unique_email))
    ).scalar_one()
    assert db_user.password_hash != "CricketFanPassword1!"
    assert verify_password("CricketFanPassword1!", db_user.password_hash) is True


async def test_signup_prevents_admin_self_assignment(
    client: AsyncClient, unique_email: str
) -> None:
    client.created_emails.append(unique_email)  # type: ignore[attr-defined]

    resp = await client.post(
        "/api/auth/signup",
        json={
            "email": unique_email,
            "password": "TryAdminPassword1!",
            "name": "Sneaky User",
            "role": "admin",
        },
    )
    assert resp.status_code == 201
    assert resp.json()["user"]["role"] == "fan"


async def test_signup_duplicate_email_returns_409(
    client: AsyncClient, unique_email: str
) -> None:
    client.created_emails.append(unique_email)  # type: ignore[attr-defined]
    payload = {
        "email": unique_email,
        "password": "ValidPassword1!",
        "name": "Duplicate Tester",
    }
    first = await client.post("/api/auth/signup", json=payload)
    assert first.status_code == 201

    second = await client.post("/api/auth/signup", json=payload)
    assert second.status_code == 409
    assert "already exists" in second.json()["detail"].lower()


async def test_signup_input_validation(client: AsyncClient) -> None:
    # Bad email
    r1 = await client.post(
        "/api/auth/signup",
        json={"email": "not-an-email", "password": "ValidPassword1!", "name": "Test"},
    )
    assert r1.status_code == 422

    # Short password
    r2 = await client.post(
        "/api/auth/signup",
        json={"email": f"short-{uuid.uuid4().hex[:6]}@example.com", "password": "123", "name": "Test"},
    )
    assert r2.status_code == 422

    # Blank name
    r3 = await client.post(
        "/api/auth/signup",
        json={"email": f"blank-{uuid.uuid4().hex[:6]}@example.com", "password": "ValidPassword1!", "name": "   "},
    )
    assert r3.status_code == 422

    # Over 72-byte password (bcrypt limit)
    r4 = await client.post(
        "/api/auth/signup",
        json={"email": f"long-{uuid.uuid4().hex[:6]}@example.com", "password": "x" * 73, "name": "Test"},
    )
    assert r4.status_code == 422


async def test_login_success_and_invalid_credentials(
    client: AsyncClient, unique_email: str
) -> None:
    client.created_emails.append(unique_email)  # type: ignore[attr-defined]
    await client.post(
        "/api/auth/signup",
        json={
            "email": unique_email,
            "password": "CorrectPassword1!",
            "name": "Vikram Rao",
        },
    )

    ok = await client.post(
        "/api/auth/login",
        json={"email": unique_email.upper(), "password": "CorrectPassword1!"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["user"]["email"] == unique_email
    assert body["user"]["role"] == "fan"
    assert "token" in body
    assert "password_hash" not in body["user"]

    wrong_pw = await client.post(
        "/api/auth/login",
        json={"email": unique_email, "password": "WrongPassword!"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.json()["detail"] == "Invalid email or password."

    unknown_email = await client.post(
        "/api/auth/login",
        json={"email": f"missing-{uuid.uuid4().hex[:8]}@example.com", "password": "AnyPassword1!"},
    )
    assert unknown_email.status_code == 401
    # Same generic message prevents account enumeration
    assert unknown_email.json()["detail"] == "Invalid email or password."


async def test_auth_me_requires_valid_token(client: AsyncClient, unique_email: str) -> None:
    client.created_emails.append(unique_email)  # type: ignore[attr-defined]

    # Missing header -> 401
    missing = await client.get("/api/auth/me")
    assert missing.status_code == 401

    # Tampered token -> 401
    bad = await client.get(
        "/api/auth/me", headers={"Authorization": "Bearer not.a.valid.jwt"}
    )
    assert bad.status_code == 401

    # Sign up and fetch /me
    signup = await client.post(
        "/api/auth/signup",
        json={"email": unique_email, "password": "MePassword1!", "name": "Me User"},
    )
    token = signup.json()["token"]
    user_id = signup.json()["user"]["id"]

    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["id"] == user_id
    assert me.json()["email"] == unique_email
    assert "password_hash" not in me.json()

    # Expired token -> 401
    expired = create_access_token(
        user_id=user_id, role="fan", email=unique_email, expires_minutes=-5
    )
    exp_resp = await client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {expired}"}
    )
    assert exp_resp.status_code == 401
    assert "expired" in exp_resp.json()["detail"].lower()


async def test_seeded_accounts_and_require_admin_protection(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    settings = get_settings()

    # Verify seeded admin can log in and has role='admin'
    admin_login = await client.post(
        "/api/auth/login",
        json={
            "email": settings.seed_admin_email,
            "password": settings.seed_admin_password,
        },
    )
    assert admin_login.status_code == 200
    assert admin_login.json()["user"]["role"] == "admin"
    admin_token = admin_login.json()["token"]

    # Verify seeded optional demo fan can log in and has role='fan'
    fan_login = await client.post(
        "/api/auth/login",
        json={
            "email": settings.seed_fan_email,
            "password": settings.seed_fan_password,
        },
    )
    assert fan_login.status_code == 200
    assert fan_login.json()["user"]["role"] == "fan"
    fan_token = fan_login.json()["token"]

    # Mount a test-only mini app using the real require_admin dependency
    guard_app = FastAPI()

    async def override_get_db():
        yield db_session

    guard_app.dependency_overrides[get_db] = override_get_db

    @guard_app.post("/admin-check")
    async def admin_check(admin: User = Depends(require_admin)):
        return {"ok": True, "role": admin.role}

    async with AsyncClient(
        transport=ASGITransport(app=guard_app), base_url="http://guardtest"
    ) as gc:
        unauth = await gc.post("/admin-check")
        assert unauth.status_code == 401

        as_fan = await gc.post(
            "/admin-check", headers={"Authorization": f"Bearer {fan_token}"}
        )
        assert as_fan.status_code == 403

        as_admin = await gc.post(
            "/admin-check", headers={"Authorization": f"Bearer {admin_token}"}
        )
        assert as_admin.status_code == 200
        assert as_admin.json() == {"ok": True, "role": "admin"}
