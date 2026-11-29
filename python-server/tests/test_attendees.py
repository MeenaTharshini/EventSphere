from datetime import date, timedelta
from bson import ObjectId


def create_test_event(db):
    event_date = (
        date.today() + timedelta(days=30)
    ).isoformat()

    result = db["events"].insert_one({
        "name": "Attendee Testing Event",
        "status": "Scheduled",
        "event_date": event_date,
        "end_date": event_date,
        "start_time": "10:00",
        "end_time": "17:00",
        "organizer_id": "65a000000000000000000001",
        "attendee_count": 0,
    })

    return str(result.inserted_id)


def test_attendee_registration(
    client,
    db,
    attendee_headers,
):
    event_id = create_test_event(db)

    payload = {
        "name": "Test Attendee",
        "email": "attendee@example.com",
        "phone": "9876543210",
        "event_id": event_id,
        "category": "General",
    }

    response = client.post(
        "/api/attendees/register",
        json=payload,
        headers=attendee_headers,
    )

    assert response.status_code == 201

    data = response.json()

    assert data["success"] is True
    assert data["status"] == "Registered"
    assert data["ticket_created"] is True

    registration = db["attendees"].find_one({
        "_id": ObjectId(data["attendee_id"])
    })

    assert registration is not None
    assert registration["email"] == "attendee@example.com"

    event = db["events"].find_one({
        "_id": ObjectId(event_id)
    })

    assert event["attendee_count"] == 1


def test_duplicate_attendee_registration(
    client,
    db,
    attendee_headers,
):
    event_id = create_test_event(db)

    payload = {
        "name": "Test Attendee",
        "email": "attendee@example.com",
        "phone": "9876543210",
        "event_id": event_id,
        "category": "General",
    }

    first_response = client.post(
        "/api/attendees/register",
        json=payload,
        headers=attendee_headers,
    )

    assert first_response.status_code == 201

    second_response = client.post(
        "/api/attendees/register",
        json=payload,
        headers=attendee_headers,
    )

    assert second_response.status_code == 409


def test_attendee_rejects_invalid_email(
    client,
    attendee_headers,
):
    payload = {
        "name": "Test Attendee",
        "email": "invalid-email",
        "phone": "9876543210",
        "event_id": "65a000000000000000000001",
        "category": "General",
    }

    response = client.post(
        "/api/attendees/register",
        json=payload,
        headers=attendee_headers,
    )

    assert response.status_code == 422