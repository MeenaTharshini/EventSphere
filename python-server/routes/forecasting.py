from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from statistics import mean

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from routes.auth import get_current_user

router = APIRouter(prefix="/api/forecasting", tags=["Forecasting"])
PLANNING_BUFFER = 0.15
FORECAST_HORIZON_MONTHS = 6


def require_admin_or_organizer(user: dict = Depends(get_current_user)) -> dict:
    role = str(user.get("role") or "").strip().lower()
    if role not in {"admin", "organizer"}:
        raise HTTPException(status_code=403, detail="You are not allowed to access forecasting.")
    return user


def parse_event_date(event: dict):
    value = event.get("event_date") or event.get("date")
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def safe_int(value, default=0) -> int:
    try:
        number = int(float(value or 0))
        return max(0, number)
    except (TypeError, ValueError, OverflowError):
        return default


def safe_float(value, default=0.0) -> float:
    try:
        number = float(value or 0)
        if number != number or number in (float("inf"), float("-inf")):
            return default
        return max(0.0, number)
    except (TypeError, ValueError, OverflowError):
        return default


def safe_attendee_count(event: dict) -> int:
    return safe_int(event.get("attendee_count"))


def normalize_event_type(event: dict) -> str:
    value = str(event.get("event_type") or "Other").strip()
    return value or "Other"


def normalize_id(value):
    if isinstance(value, ObjectId):
        return str(value)
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def month_key(value: date) -> str:
    return value.strftime("%Y-%m")


def month_label(value: date) -> str:
    return value.strftime("%b %Y")


def add_months(value: date, count: int) -> date:
    month_index = value.year * 12 + (value.month - 1) + count
    year, month_zero = divmod(month_index, 12)
    return date(year, month_zero + 1, 1)


def first_day(value: date) -> date:
    return date(value.year, value.month, 1)


def safe_collection_documents(db, collection_name: str):
    try:
        return list(db[collection_name].find({}))
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not load {collection_name} forecasting data.",
        ) from exc


@router.get("/attendance", dependencies=[Depends(require_admin_or_organizer)])
def get_attendance_forecast(
    request: Request,
    months: int = Query(default=6, ge=1, le=36),
):
    """Return evidence-based baseline forecasts from EventSphere records.

    Attendance is estimated using historical event-type averages (or the
    overall historical average when a category has no history). This is a
    deterministic baseline, not a trained machine-learning model.
    """
    db = request.app.state.db
    today = datetime.now(timezone.utc).date()
    history_start = today - timedelta(days=months * 30)

    events = safe_collection_documents(db, "events")
    venues = safe_collection_documents(db, "venues")
    resources = safe_collection_documents(db, "resources")

    venue_by_id = {normalize_id(item.get("_id")): item for item in venues}
    resource_by_id = {normalize_id(item.get("_id")): item for item in resources}

    historical = []
    upcoming = []

    for event in events:
        event_date = parse_event_date(event)
        if not event_date:
            continue

        status = str(event.get("status") or "").strip().lower()
        if status in {"cancelled", "canceled"}:
            continue

        event_type = normalize_event_type(event)
        attendee_count = safe_attendee_count(event)

        if history_start <= event_date < today:
            historical.append({
                "event": event,
                "event_date": event_date,
                "attendee_count": attendee_count,
                "event_type": event_type,
            })
        elif event_date >= today and status not in {"completed", "cancelled", "canceled"}:
            upcoming.append({
                "event": event,
                "event_date": event_date,
                "event_type": event_type,
            })

    historical_total = sum(item["attendee_count"] for item in historical)
    overall_average = mean([item["attendee_count"] for item in historical]) if historical else 0.0

    attendance_by_type = defaultdict(list)
    for item in historical:
        attendance_by_type[item["event_type"].strip().lower()].append(item["attendee_count"])

    forecasts = []
    used_venue_ids = set()
    used_resource_ids = set()
    resource_demand_by_type = defaultdict(lambda: {"quantity": 0, "items": 0})
    estimated_budget_total = 0.0
    unassigned_venue_events = 0

    for item in sorted(upcoming, key=lambda entry: entry["event_date"]):
        event = item["event"]
        event_type = item["event_type"]
        category_history = attendance_by_type.get(event_type.strip().lower(), [])

        if category_history:
            predicted = mean(category_history)
            method = "Historical event-type average"
        elif historical:
            predicted = overall_average
            method = "Overall historical average"
        else:
            predicted = 0.0
            method = "Unavailable: no historical attendance data"

        expected_attendance = round(predicted) if historical else 0
        planning_attendance = round(predicted * (1 + PLANNING_BUFFER)) if historical else 0

        venue_id = normalize_id(event.get("venue_id"))
        venue = venue_by_id.get(venue_id) if venue_id else None
        venue_capacity = safe_int(venue.get("capacity")) if venue else 0
        venue_name = (
            (venue.get("name") or venue.get("venue_name"))
            if venue else (event.get("venue_name") or event.get("venue") or "Not assigned")
        )

        if venue_id and venue:
            used_venue_ids.add(venue_id)
        else:
            unassigned_venue_events += 1

        if not venue_id:
            venue_status = "Venue not assigned"
        elif venue_capacity <= 0:
            venue_status = "Capacity unavailable"
        elif planning_attendance <= venue_capacity:
            venue_status = "Capacity sufficient"
        else:
            venue_status = "Capacity may be insufficient"

        assigned_resources = []
        raw_resource_ids = event.get("resource_ids") or []
        if not isinstance(raw_resource_ids, list):
            raw_resource_ids = []

        for raw_id in raw_resource_ids:
            resource_id = normalize_id(raw_id)
            resource = resource_by_id.get(resource_id) if resource_id else None
            if not resource:
                continue

            resource_key = normalize_id(resource.get("_id")) or resource_id
            assigned_resources.append({
                "id": resource_key,
                "name": resource.get("name") or "Resource",
                "type": resource.get("type") or "Other",
                "quantity": safe_int(resource.get("quantity"), 1),
                "availability_status": resource.get("availability_status") or "Unknown",
            })

            # Aggregate each catalog item once across upcoming events; the
            # event schema stores resource IDs, not per-event requested quantities.
            if resource_key not in used_resource_ids:
                used_resource_ids.add(resource_key)
                resource_type = str(resource.get("type") or "Other").strip() or "Other"
                resource_demand_by_type[resource_type]["quantity"] += safe_int(resource.get("quantity"))
                resource_demand_by_type[resource_type]["items"] += 1

        event_budget = safe_float(event.get("budget"))
        estimated_budget_total += event_budget

        forecasts.append({
            "event_id": normalize_id(event.get("_id")),
            "event_name": event.get("name") or event.get("title") or "Untitled event",
            "event_type": event.get("event_type") or "Other",
            "event_date": item["event_date"].isoformat(),
            "current_registered": safe_attendee_count(event),
            "expected_attendance": expected_attendance,
            "planning_attendance": planning_attendance,
            "forecast_method": method,
            "venue_id": venue_id,
            "venue_name": venue_name,
            "venue_capacity": venue_capacity,
            "venue_status": venue_status,
            "event_budget": round(event_budget, 2),
            "assigned_resources": assigned_resources,
        })

    # Monthly historical attendance and six-month upcoming forecast series.
    current_month = first_day(today)
    history_months = []
    cursor_month = first_day(history_start)
    while cursor_month <= current_month:
        history_months.append(cursor_month)
        cursor_month = add_months(cursor_month, 1)
    historical_month_totals = defaultdict(int)
    for item in historical:
        historical_month_totals[month_key(item["event_date"])] += item["attendee_count"]

    forecast_month_totals = defaultdict(int)
    for item in forecasts:
        forecast_month_totals[item["event_date"][:7]] += item["expected_attendance"]

    monthly_trend = []
    for month_date in history_months:
        key = month_key(month_date)
        monthly_trend.append({
            "month": month_label(month_date),
            "month_key": key,
            "historical_attendance": historical_month_totals.get(key, 0),
            "forecast_attendance": forecast_month_totals.get(key),
        })

    for offset in range(1, FORECAST_HORIZON_MONTHS + 1):
        month_date = add_months(current_month, offset)
        key = month_key(month_date)
        monthly_trend.append({
            "month": month_label(month_date),
            "month_key": key,
            "historical_attendance": None,
            "forecast_attendance": forecast_month_totals.get(key, 0),
        })

    # A simple recent-vs-previous historical comparison. It is omitted when
    # there are too few historical months or the previous period is zero.
    monthly_history_values = [historical_month_totals.get(month_key(m), 0) for m in history_months]
    growth_percent = None
    if len(monthly_history_values) >= 2:
        split = max(1, len(monthly_history_values) // 2)
        previous_avg = mean(monthly_history_values[:split])
        recent_avg = mean(monthly_history_values[split:]) if monthly_history_values[split:] else previous_avg
        if previous_avg > 0:
            growth_percent = round(((recent_avg - previous_avg) / previous_avg) * 100, 1)

    resource_demand = [
        {
            "type": resource_type,
            "quantity": values["quantity"],
            "items": values["items"],
        }
        for resource_type, values in sorted(resource_demand_by_type.items())
    ]

    available_resource_items = sum(
        1 for resource_id in used_resource_ids
        if str(resource_by_id.get(resource_id, {}).get("availability_status") or "").strip().lower() == "available"
    )

    forecasted_attendees = sum(item["expected_attendance"] for item in forecasts)
    planning_attendees = sum(item["planning_attendance"] for item in forecasts)
    capacity_warnings = sum(1 for item in forecasts if item["venue_status"] == "Capacity may be insufficient")
    peak_month = None
    future_month_rows = [row for row in monthly_trend if row["month_key"] >= month_key(current_month)]
    if future_month_rows:
        peak = max(future_month_rows, key=lambda row: row["forecast_attendance"] or 0)
        if (peak["forecast_attendance"] or 0) > 0:
            peak_month = peak["month"]

    return {
        "period_months": months,
        "forecast_horizon_months": FORECAST_HORIZON_MONTHS,
        "history_start": history_start.isoformat(),
        "history_end": today.isoformat(),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "historical_event_count": len(historical),
        "historical_attendance": historical_total,
        "average_attendance": round(overall_average, 2),
        "forecasted_attendees": forecasted_attendees,
        "planning_attendees": planning_attendees,
        "required_venues": len(used_venue_ids),
        "unassigned_venue_events": unassigned_venue_events,
        "required_equipment": len(used_resource_ids),
        "available_assigned_resources": available_resource_items,
        "estimated_budget": round(estimated_budget_total, 2),
        "budget_source": "Sum of the budget values saved on upcoming events",
        "resource_demand": resource_demand,
        "monthly_trend": monthly_trend,
        "insights": {
            "historical_growth_percent": growth_percent,
            "peak_month": peak_month,
            "capacity_warnings": capacity_warnings,
            "resource_readiness": (
                "No assigned resources" if not used_resource_ids else
                "All assigned items available" if available_resource_items == len(used_resource_ids) else
                "Review resource availability"
            ),
        },
        "data_sources": [
            {"name": "Events", "status": "Loaded", "records": len(events)},
            {"name": "Venues", "status": "Loaded", "records": len(venues)},
            {"name": "Resources", "status": "Loaded", "records": len(resources)},
        ],
        "planning_buffer_percent": int(PLANNING_BUFFER * 100),
        "forecast_method": (
            "Historical event-type average; overall historical average used "
            "when category history is unavailable. A 15% planning buffer is applied."
        ) if historical else "No historical attendance data; attendance estimates are unavailable.",
        "forecasts": forecasts,
        "message": None if historical else (
            "Complete past events and maintain attendee counts to generate "
            "attendance estimates. Budget, venue and assigned-resource summaries "
            "can still be displayed from upcoming event records."
        ),
    }
