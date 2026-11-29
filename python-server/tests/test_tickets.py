def test_valid_ticket_verification(
    client,
    db,
    organizer_headers,
):
    ticket_id = "TEST-TICKET-001"

    db["tickets"].insert_one({
        "ticket_id": ticket_id,
        "status": "Valid",
        "event_name": "Testing Conference",
        "event_date": "2026-12-29",
        "venue": "Testing Convention Hall",
        "category": "General",
    })

    response = client.get(
        f"/api/tickets/verify/{ticket_id}",
        headers=organizer_headers,
    )

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["valid"] is True


def test_invalid_ticket_verification(
    client,
    organizer_headers,
):
    response = client.get(
        "/api/tickets/verify/UNKNOWN-TICKET",
        headers=organizer_headers,
    )

    assert response.status_code == 404


def test_cancelled_ticket_is_not_valid(
    client,
    db,
    organizer_headers,
):
    ticket_id = "TEST-TICKET-CANCELLED"

    db["tickets"].insert_one({
        "ticket_id": ticket_id,
        "status": "Cancelled",
        "event_name": "Testing Conference",
    })

    response = client.get(
        f"/api/tickets/verify/{ticket_id}",
        headers=organizer_headers,
    )

    assert response.status_code == 200
    assert response.json()["valid"] is False


def test_attendee_cannot_verify_ticket(
    client,
    db,
    attendee_headers,
):
    db["tickets"].insert_one({
        "ticket_id": "TEST-RESTRICTED-TICKET",
        "status": "Valid",
        "event_name": "Testing Conference",
    })

    response = client.get(
        "/api/tickets/verify/TEST-RESTRICTED-TICKET",
        headers=attendee_headers,
    )

    assert response.status_code == 403