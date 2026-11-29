import os
import sys
from pathlib import Path

import mongomock
import pytest

from fastapi.testclient import TestClient
from bson import ObjectId


SERVER_DIR = Path(__file__).resolve().parents[1]

if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))


# Set environment variables before importing the application.
os.environ.setdefault(
    "MONGODB_URI",
    "mongodb://localhost:27017/eventsphere_test",
)

os.environ.setdefault(
    "JWT_SECRET",
    "test-only-secret-key-with-at-least-32-characters",
)


import main
from routes.auth import get_current_user


def fake_authenticated_user(request):
    user_id = request.headers.get(
        "X-Test-User-ID",
        "65a000000000000000000001",
    )

    return {
        "_id": ObjectId(user_id),
        "id": user_id,
        "name": request.headers.get(
            "X-Test-Name",
            "Test User",
        ),
        "email": request.headers.get(
            "X-Test-Email",
            "attendee@example.com",
        ),
        "role": request.headers.get(
            "X-Test-Role",
            "Organizer",
        ),
    }


@pytest.fixture
def client(monkeypatch):
    mongo_client = mongomock.MongoClient(
        tz_aware=True
    )

    test_db = mongo_client["eventsphere_test"]

    monkeypatch.setattr(
        main,
        "connect_mongodb",
        lambda: test_db,
    )

    monkeypatch.setattr(
        main,
        "start_reminder_scheduler",
        lambda db: None,
    )

    monkeypatch.setattr(
        main,
        "stop_reminder_scheduler",
        lambda: None,
    )

    # Prevent the test lifespan from closing a real MongoDB client.
    monkeypatch.setattr(
        main,
        "client",
        type(
            "FakeClient",
            (),
            {"close": lambda self: None},
        )(),
    )

    main.app.dependency_overrides[
        get_current_user
    ] = fake_authenticated_user

    try:
        with TestClient(main.app) as test_client:
            yield test_client

    finally:
        main.app.dependency_overrides.clear()
        mongo_client.close()


@pytest.fixture
def db(client):
    return client.app.state.db


@pytest.fixture
def organizer_headers():
    return {
        "X-Test-Role": "Organizer",
        "X-Test-Email": "organizer@example.com",
        "X-Test-User-ID": "65a000000000000000000001",
    }


@pytest.fixture
def attendee_headers():
    return {
        "X-Test-Role": "Attendee",
        "X-Test-Email": "attendee@example.com",
        "X-Test-User-ID": "65a000000000000000000002",
    }


@pytest.fixture
def vendor_headers():
    return {
        "X-Test-Role": "Vendor",
        "X-Test-Email": "vendor@example.com",
        "X-Test-User-ID": "65a000000000000000000003",
    }