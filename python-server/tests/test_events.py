from datetime import date, timedelta


def create_test_venue(db):
    result = db["venues"].insert_one({
        "name": "Testing Convention Hall",
        "capacity": 500,
        "city": "Chennai",
        "status": "Available",
    })

    return str(result.inserted_id)


def test_event_creation(client, db, organizer_headers):
    venue_id = create_test_venue(db)

    event_date = (
        date.today() + timedelta(days=30)
    ).isoformat()

    payload = {
        "name": "Testing Conference",
        "event_type": "Conference",
        "event_date": event_date,
        "end_date": event_date,
        "start_time": "10:00",
        "end_time": "17:00",
        "venue_id": venue_id,
        "status": "Scheduled",
        "budget": 50000,
    }

    response = client.post(
        "/api/events/",
        json=payload,
        headers=organizer_headers,
    )

    assert response.status_code == 201

    data = response.json()

    assert data["id"]

    saved_event = db["events"].find_one({
        "_id": __import__("bson").ObjectId(data["id"])
    })

    assert saved_event is not None
    assert saved_event["name"] == "Testing Conference"
    assert saved_event["attendee_count"] == 0


def test_event_rejects_invalid_schedule(
    client,
    db,
    organizer_headers,
):
    venue_id = create_test_venue(db)

    event_date = (
        date.today() + timedelta(days=30)
    ).isoformat()

    payload = {
        "name": "Invalid Schedule",
        "event_type": "Conference",
        "event_date": event_date,
        "end_date": event_date,
        "start_time": "17:00",
        "end_time": "10:00",
        "venue_id": venue_id,
        "status": "Scheduled",
        "budget": 10000,
    }

    response = client.post(
        "/api/events/",
        json=payload,
        headers=organizer_headers,
    )

    assert response.status_code == 400