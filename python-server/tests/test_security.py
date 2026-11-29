from routes.auth import get_current_user


def test_user_registration(client):
    payload = {
        "name": "Security Test User",
        "email": "security@example.com",
        "password": "SecureTest123!",
        "role": "Attendee",
    }

    response = client.post(
        "/api/auth/register",
        json=payload,
    )

    assert response.status_code == 201
    assert "successful" in response.json()["message"].lower()


def test_duplicate_user_registration(client):
    payload = {
        "name": "Security Test User",
        "email": "duplicate@example.com",
        "password": "SecureTest123!",
        "role": "Attendee",
    }

    first = client.post(
        "/api/auth/register",
        json=payload,
    )

    second = client.post(
        "/api/auth/register",
        json=payload,
    )

    assert first.status_code == 201
    assert second.status_code == 409


def test_successful_login(client):
    client.post(
        "/api/auth/register",
        json={
            "name": "Login Test User",
            "email": "login@example.com",
            "password": "SecureTest123!",
            "role": "Attendee",
        },
    )

    response = client.post(
        "/api/auth/login",
        json={
            "email": "login@example.com",
            "password": "SecureTest123!",
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["token"]
    assert data["user"]["email"] == "login@example.com"


def test_login_rejects_wrong_password(client):
    client.post(
        "/api/auth/register",
        json={
            "name": "Login Test User",
            "email": "wrongpassword@example.com",
            "password": "SecureTest123!",
            "role": "Attendee",
        },
    )

    response = client.post(
        "/api/auth/login",
        json={
            "email": "wrongpassword@example.com",
            "password": "WrongPassword123!",
        },
    )

    assert response.status_code == 401


def test_protected_endpoint_rejects_missing_token(client):
    # Temporarily remove the test authentication override.
    override = client.app.dependency_overrides.pop(
        get_current_user,
        None,
    )

    try:
        response = client.get("/api/auth/me")

        assert response.status_code == 401

    finally:
        if override is not None:
            client.app.dependency_overrides[
                get_current_user
            ] = override