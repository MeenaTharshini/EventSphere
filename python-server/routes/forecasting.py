
# python-server/routes/forecasting.py

from datetime import date, datetime, timedelta, timezone
from statistics import mean

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from routes.auth import get_current_user


router = APIRouter(
    prefix="/api/forecasting",
    tags=["Forecasting"],
)


def require_admin_or_organizer(
    user: dict = Depends(get_current_user),
) -> dict:
    if user.get("role") not in ("Admin", "Organizer"):
        raise HTTPException(
            status_code=403,
            detail="You are not allowed to access forecasting.",
        )

    return user


def parse_event_date(event: dict):
    value = event.get("event_date") or event.get("date")

    if not value:
        return None

    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def safe_attendee_count(event: dict) -> int:
    try:
        return max(0, int(event.get("attendee_count") or 0))
    except (TypeError, ValueError):
        return 0


def normalize_event_type(event: dict) -> str:
    return str(
        event.get("event_type") or "Other"
    ).strip().lower()


def get_venue_id(event: dict):
    value = event.get("venue_id")

    if isinstance(value, ObjectId):
        return value

    if isinstance(value, str) and ObjectId.is_valid(value):
        return ObjectId(value)

    return None


@router.get(
    "/attendance",
    dependencies=[Depends(require_admin_or_organizer)],
)
def get_attendance_forecast(
    request: Request,
    months: int = Query(default=6, ge=1, le=36),
):
    """
    Forecast attendance for upcoming events using historical
    attendance averages from the selected time period.

    This is a baseline forecast, not a machine-learning model.
    """

    db = request.app.state.db
    today = datetime.now(timezone.utc).date()
    history_start = today - timedelta(days=months * 30)

    try:
        events = list(db["events"].find({}))
        venues = list(db["venues"].find({}))
        resources = list(db["resources"].find({}))
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Could not load forecasting data.",
        ) from exc

    venue_by_id = {
        str(venue.get("_id")): venue
        for venue in venues
    }

    resource_by_id = {
        str(resource.get("_id")): resource
        for resource in resources
    }

    historical = []
    upcoming = []

    for event in events:
        event_date = parse_event_date(event)
        if not event_date:
            continue

        status = str(event.get("status") or "").strip().lower()

        if status in {"cancelled", "canceled"}:
            continue

        attendee_count = safe_attendee_count(event)

        if history_start <= event_date < today:
            historical.append({
                "event": event,
                "event_date": event_date,
                "attendee_count": attendee_count,
                "event_type": normalize_event_type(event),
            })

        elif event_date >= today and status not in {
            "completed",
            "cancelled",
            "canceled",
        }:
            upcoming.append({
                "event": event,
                "event_date": event_date,
                "event_type": normalize_event_type(event),
            })

    if not historical:
        return {
            "period_months": months,
            "historical_event_count": 0,
            "historical_attendance": 0,
            "average_attendance": 0,
            "forecast_method": "No historical data available",
            "forecasts": [],
            "message": (
                "Complete or past events with attendance data "
                "are required to produce a forecast."
            ),
        }

    overall_average = mean(
        item["attendee_count"] for item in historical
    )

    attendance_by_type = {}

    for item in historical:
        attendance_by_type.setdefault(
            item["event_type"], []
        ).append(item["attendee_count"])

    forecasts = []

    for item in sorted(
        upcoming,
        key=lambda value: value["event_date"],
    ):
        event = item["event"]
        event_type = item["event_type"]

        category_history = attendance_by_type.get(
            event_type, []
        )

        if category_history:
            predicted = mean(category_history)
            method = "Historical event-type average"
        else:
            predicted = overall_average
            method = "Overall historical average"

        # Add a 15% planning buffer for capacity preparation.
        expected_attendance = round(predicted)
        planning_attendance = round(predicted * 1.15)

        venue_id = get_venue_id(event)
        venue = (
            venue_by_id.get(str(venue_id))
            if venue_id
            else None
        )

        venue_capacity = 0
        if venue:
            try:
                venue_capacity = int(
                    venue.get("capacity") or 0
                )
            except (TypeError, ValueError):
                venue_capacity = 0

        venue_status = "Venue not assigned"

        if venue_capacity > 0:
            if planning_attendance <= venue_capacity:
                venue_status = "Capacity sufficient"
            else:
                venue_status = "Capacity may be insufficient"

        assigned_resources = []

        for resource_id in event.get("resource_ids") or []:
            resource = resource_by_id.get(str(resource_id))

            if resource:
                assigned_resources.append({
                    "id": str(resource.get("_id")),
                    "name": resource.get("name", "Resource"),
                    "type": resource.get("type", "Other"),
                    "quantity": resource.get("quantity", 1),
                })

        forecasts.append({
            "event_id": str(event.get("_id")),
            "event_name": event.get("name", "Event"),
            "event_type": event.get("event_type", "Other"),
            "event_date": item["event_date"].isoformat(),
            "current_registered": safe_attendee_count(event),
            "expected_attendance": expected_attendance,
            "planning_attendance": planning_attendance,
            "forecast_method": method,
            "venue_name": (
                venue.get("name")
                if venue
                else event.get("venue_name", "Not assigned")
            ),
            "venue_capacity": venue_capacity,
            "venue_status": venue_status,
            "assigned_resources": assigned_resources,
        })

    return {
        "period_months": months,
        "history_start": history_start.isoformat(),
        "history_end": today.isoformat(),
        "historical_event_count": len(historical),
        "historical_attendance": sum(
            item["attendee_count"] for item in historical
        ),
        "average_attendance": round(overall_average, 2),
        "forecast_method": (
            "Historical event-type average; "
            "overall average used when category history is missing"
        ),
        "planning_buffer_percent": 15,
        "forecasts": forecasts,
    }
