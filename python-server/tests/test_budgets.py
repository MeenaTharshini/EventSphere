from datetime import date
from bson import ObjectId


def create_budget_event(db):
    result = db["events"].insert_one({
        "name": "Budget Testing Event",
        "organizer_id": "65a000000000000000000001",
        "budget": 50000,
        "attendee_count": 0,
        "status": "Scheduled",
        "event_date": "2026-12-29",
        "end_date": "2026-12-29",
        "start_time": "10:00",
        "end_time": "17:00",
    })

    return str(result.inserted_id)


def test_event_budget_update(
    client,
    db,
    organizer_headers,
):
    event_id = create_budget_event(db)

    response = client.put(
        f"/api/budgets/event/{event_id}",
        json={"total_budget": 75000},
        headers=organizer_headers,
    )

    assert response.status_code == 200
    assert response.json()["success"] is True

    event = db["events"].find_one({
        "_id": ObjectId(event_id)
    })

    assert event["budget"] == 75000


def test_add_expense(
    client,
    db,
    organizer_headers,
):
    event_id = create_budget_event(db)

    payload = {
        "description": "Catering expense",
        "category": "Catering",
        "amount": 5000,
        "expense_date": date.today().isoformat(),
        "notes": "Testing expense entry",
    }

    response = client.post(
        f"/api/budgets/event/{event_id}/expenses",
        json=payload,
        headers=organizer_headers,
    )

    assert response.status_code == 200 or response.status_code == 201

    assert response.json()["success"] is True

    expense = db["expenses"].find_one({
        "event_id": event_id,
        "description": "Catering expense",
    })

    assert expense is not None
    assert expense["amount"] == 5000
    assert expense["status"] == "Pending"


def test_budget_rejects_negative_amount(
    client,
    db,
    organizer_headers,
):
    event_id = create_budget_event(db)

    response = client.put(
        f"/api/budgets/event/{event_id}",
        json={"total_budget": -1000},
        headers=organizer_headers,
    )

    assert response.status_code == 422