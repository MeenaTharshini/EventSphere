
"""Resource and venue utilization analytics for EventSphere.

Events currently store resource_ids as a list of resource IDs.
Each resource_id is counted as one assigned unit per event.
This module derives utilization and conflicts from existing records.
"""

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from routes.auth import get_current_user

router = APIRouter(
    prefix="/api/resource-optimization",
    tags=["Resource Optimization"],
)

IST = timezone(timedelta(hours=5, minutes=30))
INACTIVE_EVENT_STATUSES = {"cancelled", "canceled", "completed"}


def require_admin_or_organizer(
    user: dict = Depends(get_current_user),
) -> dict:
    if user.get("role") not in ("Admin", "Organizer"):
        raise HTTPException(
            status_code=403,
            detail="You are not allowed to access resource optimization.",
        )
    return user


class ResourceRecommendationRequest(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    event_id: Optional[str] = None
    start_datetime: Optional[datetime] = None
    end_datetime: Optional[datetime] = None
    event_type: Optional[str] = Field(default=None, max_length=100)
    expected_attendees: Optional[int] = Field(default=None, ge=0)
    required_resource_types: list[str] = Field(default_factory=list)
    quantity_per_resource: int = Field(default=1, ge=1, le=10000)


# DATABASE HELPERS


def get_collection(request: Request, name: str):
    return request.app.state.db[name]


def _id_text(value: Any) -> str:
    return str(value) if value is not None else ""


def _resource_id(resource: dict) -> str:
    return _id_text(resource.get("_id", resource.get("id")))


def _event_id(event: dict) -> str:
    return _id_text(event.get("_id", event.get("id")))


def _event_resource_ids(event: dict) -> list[str]:
    raw = event.get("resource_ids") or []
    if not isinstance(raw, (list, tuple, set)):
        return []

    result = []
    seen = set()

    for value in raw:
        if value is None:
            continue
        value = str(value).strip()
        if value and value not in seen:
            seen.add(value)
            result.append(value)

    return result


def _status(event: dict) -> str:
    return str(event.get("status") or "Scheduled").strip().lower()


def _is_active_event(event: dict) -> bool:
    return _status(event) not in INACTIVE_EVENT_STATUSES


def _parse_local_datetime(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str):
        value = value.strip()
        if not value:
            return None
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None

    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(IST).replace(tzinfo=None)

    return parsed


def _event_interval(event: dict) -> Optional[tuple[datetime, datetime]]:
    start_date = event.get("event_date") or event.get("date")
    end_date = event.get("end_date") or start_date
    start_time = str(event.get("start_time") or "10:00")
    end_time = str(event.get("end_time") or "16:00")

    start = _parse_local_datetime(f"{start_date}T{start_time}")
    end = _parse_local_datetime(f"{end_date}T{end_time}")

    if start is None or end is None or end <= start:
        return None

    return start, end


def _interval_from_request(
    start_datetime: Optional[datetime],
    end_datetime: Optional[datetime],
) -> tuple[datetime, datetime]:
    now = datetime.now(IST).replace(tzinfo=None)

    start = (
        _parse_local_datetime(start_datetime)
        if start_datetime
        else now
    )

    end = (
        _parse_local_datetime(end_datetime)
        if end_datetime
        else start + timedelta(days=7)
    )

    if start is None or end is None or end <= start:
        raise HTTPException(
            status_code=400,
            detail=(
                "Provide valid start_datetime and end_datetime; "
                "end must be after start."
            ),
        )

    return start, end


def _overlaps(
    first: tuple[datetime, datetime],
    second: tuple[datetime, datetime],
) -> bool:
    return first[0] < second[1] and second[0] < first[1]


def _get_events(request: Request) -> list[dict]:
    return list(get_collection(request, "events").find({}))


def _get_resources(request: Request) -> list[dict]:
    return list(get_collection(request, "resources").find({}))


def _get_venues(request: Request) -> list[dict]:
    return list(get_collection(request, "venues").find({}))


def _resource_assignments(
    events: list[dict],
    resource_id: str,
    window: Optional[tuple[datetime, datetime]] = None,
    exclude_event_id: Optional[str] = None,
) -> list[dict]:
    assignments = []

    for event in events:
        if not _is_active_event(event):
            continue

        event_id = _event_id(event)

        if exclude_event_id and event_id == exclude_event_id:
            continue

        if resource_id not in _event_resource_ids(event):
            continue

        interval = _event_interval(event)

        if interval is None:
            continue

        if window and not _overlaps(interval, window):
            continue

        assignments.append({
            "event_id": event_id,
            "event_name": str(event.get("name") or "Untitled event"),
            "status": event.get("status") or "Scheduled",
            "start": interval[0],
            "end": interval[1],
            "interval": interval,
        })

    return assignments


def _serialize_datetime(value: Optional[datetime]) -> Optional[str]:
    return value.isoformat() if value else None


def _serialize_resource(resource: dict) -> dict:
    result = dict(resource)
    resource_id = result.pop("_id", result.get("id"))
    result["id"] = _id_text(resource_id)
    return result


def _serialize_venue(venue: dict) -> dict:
    result = dict(venue)
    venue_id = result.pop("_id", result.get("id"))
    result["id"] = _id_text(venue_id)
    return result


def _event_venue_id(event: dict) -> str:
    value = event.get("venue_id", event.get("venueId"))
    return _id_text(value).strip()


def _venue_is_available(
    venue_id: str,
    events: list[dict],
    window: tuple[datetime, datetime],
    exclude_event_id: Optional[str] = None,
) -> bool:
    for event in events:
        if not _is_active_event(event):
            continue

        if _event_id(event) == (exclude_event_id or ""):
            continue

        if _event_venue_id(event) != venue_id:
            continue

        interval = _event_interval(event)

        if interval and _overlaps(interval, window):
            return False

    return True


# OVERVIEW


@router.get("/overview")
def get_resource_optimization_overview(
    request: Request,
    user: dict = Depends(require_admin_or_organizer),
):
    resources = _get_resources(request)
    events = _get_events(request)

    total_inventory = 0
    planned_assignments = 0
    available_status_count = 0
    maintenance_count = 0
    unavailable_count = 0

    unused_resources = []
    resource_rows = []
    overbooked_resources = []

    now_local = datetime.now(IST).replace(tzinfo=None)

    for resource in resources:
        resource_id = _resource_id(resource)

        try:
            quantity = max(0, int(resource.get("quantity", 0) or 0))
        except (TypeError, ValueError):
            quantity = 0

        status = str(resource.get("availability_status") or "Available")

        assignments = _resource_assignments(
            events,
            resource_id,
            window=(now_local, datetime.max),
        )

        allocated = len(assignments)
        available = max(quantity - allocated, 0)

        total_inventory += quantity
        planned_assignments += allocated

        if status == "Available":
            available_status_count += 1
        elif status == "Maintenance":
            maintenance_count += 1
        else:
            unavailable_count += 1

        if allocated == 0:
            unused_resources.append({
                "id": resource_id,
                "name": resource.get("name") or "Unnamed resource",
                "type": resource.get("type") or "Other",
                "quantity": quantity,
                "availability_status": status,
            })

        row = {
            "id": resource_id,
            "name": resource.get("name") or "Unnamed resource",
            "type": resource.get("type") or "Other",
            "quantity": quantity,
            "allocated_quantity": allocated,
            "available_quantity": available,
            "utilization_percentage": round(
                (allocated / quantity) * 100, 2
            ) if quantity else 0.0,
            "availability_status": status,
            "overbooked": allocated > quantity,
        }

        resource_rows.append(row)

        if allocated > quantity:
            overbooked_resources.append(row)

    return {
        "summary": {
            "total_resources": len(resources),
            "total_inventory_quantity": total_inventory,
            "planned_allocations": planned_assignments,
            "planned_utilization_percentage": round(
                (planned_assignments / total_inventory) * 100, 2
            ) if total_inventory else 0.0,
            "available_resources": available_status_count,
            "maintenance_resources": maintenance_count,
            "unavailable_resources": unavailable_count,
            "unused_resources_count": len(unused_resources),
            "overbooked_resources_count": len(overbooked_resources),
        },
        "resources": sorted(
            resource_rows,
            key=lambda item: item["name"].lower(),
        ),
        "unused_resources": unused_resources,
        "overbooked_resources": overbooked_resources,
        "calculation_note": (
            "The existing event schema stores resource_ids without quantities. "
            "Each resource_id is counted as one unit per event. Planned utilization "
            "is total event-resource assignments divided by inventory; it can "
            "exceed 100% and is not a simultaneous time-window metric."
        ),
    }

# AVAILABILITY FOR A TIME WINDOW


@router.get("/availability")
def get_resource_availability(
    request: Request,
    start_datetime: Optional[datetime] = Query(default=None),
    end_datetime: Optional[datetime] = Query(default=None),
    exclude_event_id: Optional[str] = Query(default=None),
    user: dict = Depends(require_admin_or_organizer),
):
    window = _interval_from_request(start_datetime, end_datetime)
    events = _get_events(request)
    resources = _get_resources(request)

    result = []

    for resource in resources:
        resource_id = _resource_id(resource)

        try:
            quantity = max(0, int(resource.get("quantity", 0) or 0))
        except (TypeError, ValueError):
            quantity = 0

        status = str(resource.get("availability_status") or "Available")

        assignments = _resource_assignments(
            events,
            resource_id,
            window=window,
            exclude_event_id=exclude_event_id,
        )

        allocated = len(assignments)
        available = max(quantity - allocated, 0)
        can_allocate = status == "Available" and available > 0

        result.append({
            **_serialize_resource(resource),
            "allocated_quantity": allocated,
            "available_quantity": available,
            "utilization_percentage": round(
                (allocated / quantity) * 100, 2
            ) if quantity else 0.0,
            "is_available": can_allocate,
            "overbooked": allocated > quantity,
            "conflicting_events": [
                {
                    "event_id": item["event_id"],
                    "event_name": item["event_name"],
                    "start_datetime": _serialize_datetime(item["start"]),
                    "end_datetime": _serialize_datetime(item["end"]),
                }
                for item in assignments
            ],
        })

    return {
        "window": {
            "start_datetime": _serialize_datetime(window[0]),
            "end_datetime": _serialize_datetime(window[1]),
        },
        "resources": sorted(
            result,
            key=lambda item: item.get("name", "").lower(),
        ),
    }


# CONFLICTS: RESOURCE OVERBOOKING + VENUE OVERLAPS


@router.get("/conflicts")
def get_resource_and_venue_conflicts(
    request: Request,
    start_datetime: Optional[datetime] = Query(default=None),
    end_datetime: Optional[datetime] = Query(default=None),
    user: dict = Depends(require_admin_or_organizer),
):
    window = _interval_from_request(start_datetime, end_datetime)
    resources = _get_resources(request)
    venues = _get_venues(request)
    events = _get_events(request)

    resource_conflicts = []

    for resource in resources:
        resource_id = _resource_id(resource)

        try:
            quantity = max(0, int(resource.get("quantity", 0) or 0))
        except (TypeError, ValueError):
            quantity = 0

        assignments = _resource_assignments(
            events,
            resource_id,
            window=window,
        )

        if quantity == 0:
            for item in assignments:
                resource_conflicts.append({
                    "resource_id": resource_id,
                    "resource_name": resource.get("name") or "Unnamed resource",
                    "resource_quantity": 0,
                    "event_ids": [item["event_id"]],
                    "event_names": [item["event_name"]],
                    "overlap_start": _serialize_datetime(item["start"]),
                    "overlap_end": _serialize_datetime(item["end"]),
                    "message": (
                        "An event is assigned a resource with zero inventory."
                    ),
                })
            continue

        assignments.sort(
            key=lambda item: (item["start"], item["end"])
        )

        active = []
        seen_conflicts = set()

        for current in assignments:
            active = [
                item for item in active
                if item["end"] > current["start"]
            ]

            if len(active) >= quantity:
                for earlier in active:
                    pair = tuple(sorted((
                        earlier["event_id"],
                        current["event_id"],
                    )))

                    if pair in seen_conflicts:
                        continue

                    seen_conflicts.add(pair)

                    resource_conflicts.append({
                        "resource_id": resource_id,
                        "resource_name": resource.get("name") or "Unnamed resource",
                        "resource_quantity": quantity,
                        "event_ids": list(pair),
                        "event_names": [
                            earlier["event_name"],
                            current["event_name"],
                        ],
                        "overlap_start": _serialize_datetime(
                            max(earlier["start"], current["start"])
                        ),
                        "overlap_end": _serialize_datetime(
                            min(earlier["end"], current["end"])
                        ),
                        "message": (
                            "Concurrent event demand exceeds the resource inventory."
                        ),
                    })

            active.append(current)

    venue_conflicts = []

    for venue in venues:
        venue_id = _id_text(venue.get("_id", venue.get("id")))
        venue_events = []

        for event in events:
            if not _is_active_event(event):
                continue

            if _event_venue_id(event) != venue_id:
                continue

            interval = _event_interval(event)

            if interval and _overlaps(interval, window):
                venue_events.append({
                    "event_id": _event_id(event),
                    "event_name": str(
                        event.get("name") or "Untitled event"
                    ),
                    "interval": interval,
                })

        venue_events.sort(
            key=lambda item: item["interval"][0]
        )

        for index, first in enumerate(venue_events):
            for second in venue_events[index + 1:]:
                if second["interval"][0] >= first["interval"][1]:
                    break

                if _overlaps(first["interval"], second["interval"]):
                    venue_conflicts.append({
                        "venue_id": venue_id,
                        "venue_name": venue.get("name") or "Unnamed venue",
                        "event_ids": [
                            first["event_id"],
                            second["event_id"],
                        ],
                        "event_names": [
                            first["event_name"],
                            second["event_name"],
                        ],
                        "overlap_start": _serialize_datetime(
                            max(
                                first["interval"][0],
                                second["interval"][0],
                            )
                        ),
                        "overlap_end": _serialize_datetime(
                            min(
                                first["interval"][1],
                                second["interval"][1],
                            )
                        ),
                        "message": (
                            "Two events are scheduled at the same venue "
                            "during overlapping times."
                        ),
                    })

    return {
        "window": {
            "start_datetime": _serialize_datetime(window[0]),
            "end_datetime": _serialize_datetime(window[1]),
        },
        "resource_conflicts": resource_conflicts,
        "venue_conflicts": venue_conflicts,
        "total_conflicts": (
            len(resource_conflicts) + len(venue_conflicts)
        ),
    }

# RECOMMENDATIONS


@router.post("/recommendations")
def get_resource_recommendations(
    payload: ResourceRecommendationRequest,
    request: Request,
    user: dict = Depends(require_admin_or_organizer),
):
    events = _get_events(request)
    resources = _get_resources(request)
    venues = _get_venues(request)

    target_event: Optional[dict] = None
    exclude_event_id = payload.event_id

    if payload.event_id:
        target_event = next(
            (
                event for event in events
                if _event_id(event) == payload.event_id
            ),
            None,
        )

        if target_event is None:
            raise HTTPException(
                status_code=404,
                detail="Event not found.",
            )

    if target_event:
        event_interval = _event_interval(target_event)

        if event_interval is None and not (
            payload.start_datetime and payload.end_datetime
        ):
            raise HTTPException(
                status_code=400,
                detail=(
                    "The selected event has invalid date/time values. "
                    "Provide start_datetime and end_datetime."
                ),
            )

        window = event_interval or _interval_from_request(
            payload.start_datetime,
            payload.end_datetime,
        )

        event_name = str(
            target_event.get("name") or "Untitled event"
        )

        event_type = str(
            payload.event_type
            or target_event.get("event_type")
            or target_event.get("type")
            or ""
        ).strip()

        expected_attendees = payload.expected_attendees

    else:
        window = _interval_from_request(
            payload.start_datetime,
            payload.end_datetime,
        )

        event_name = "Unassigned event"
        event_type = str(payload.event_type or "").strip()
        expected_attendees = payload.expected_attendees

    requested_types = {
        str(value).strip().lower()
        for value in payload.required_resource_types
        if str(value).strip()
    }

    recommendations = []

    for resource in resources:
        resource_id = _resource_id(resource)
        resource_type = str(resource.get("type") or "Other")

        if (
            requested_types
            and resource_type.lower() not in requested_types
        ):
            continue

        try:
            quantity = max(
                0,
                int(resource.get("quantity", 0) or 0),
            )
        except (TypeError, ValueError):
            quantity = 0

        status = str(
            resource.get("availability_status") or "Available"
        )

        assignments = _resource_assignments(
            events,
            resource_id,
            window=window,
            exclude_event_id=exclude_event_id,
        )

        allocated = len(assignments)
        available = max(quantity - allocated, 0)
        required = payload.quantity_per_resource

        if status != "Available" or available < required:
            continue

        recommendations.append({
            "resource_id": resource_id,
            "resource_name": resource.get("name") or "Unnamed resource",
            "resource_type": resource_type,
            "available_quantity": available,
            "recommended_quantity": required,
            "unit_cost": resource.get("unit_cost", 0),
            "reason": (
                f"Available during the requested event time; "
                f"{available} unit(s) are free and status is Available."
            ),
        })

    recommendations.sort(
        key=lambda item: (
            item["resource_type"].lower(),
            item["resource_name"].lower(),
        )
    )

    # Recommend venues that are not occupied in the event window.
    venue_recommendations = []

    for venue in venues:
        venue_id = _id_text(
            venue.get("_id", venue.get("id"))
        )

        try:
            capacity = max(
                0,
                int(venue.get("capacity", 0) or 0),
            )
        except (TypeError, ValueError):
            capacity = 0

        if not _venue_is_available(
            venue_id,
            events,
            window,
            exclude_event_id=exclude_event_id,
        ):
            continue

        if (
            expected_attendees is not None
            and capacity < expected_attendees
        ):
            continue

        venue_recommendations.append({
            **_serialize_venue(venue),
            "capacity_suitable": (
                capacity >= expected_attendees
                if expected_attendees is not None
                else None
            ),
            "reason": (
                "Venue is not booked during the requested event time"
                + (
                    " and its capacity meets the expected attendance."
                    if expected_attendees is not None
                    else ". Capacity was not supplied, so capacity "
                    "suitability was not checked."
                )
            ),
        })

    venue_recommendations.sort(
        key=lambda item: (
            0 if item.get("capacity_suitable") is True else 1,
            item.get("capacity", 0),
            item.get("name", "").lower(),
        )
    )

    return {
        "event_id": payload.event_id,
        "event_name": event_name,
        "event_type": event_type or None,
        "window": {
            "start_datetime": _serialize_datetime(window[0]),
            "end_datetime": _serialize_datetime(window[1]),
        },
        "resource_recommendations": recommendations,
        "venue_recommendations": venue_recommendations,
        "requirements_note": (
            "EventSphere's current event model stores resource_ids "
            "but not a required resource type or quantity. Supply "
            "required_resource_types and quantity_per_resource for "
            "explicit resource requirements. Recommendations are "
            "availability-based; event_type is descriptive and is "
            "not used to infer equipment needs."
        ),
    }
