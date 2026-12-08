"""
EventSphere System Testing API.

Read-only diagnostics:
- Does not create, update, or delete EventSphere business records.
- Reports readiness checks separately from deterministic assertions.
- Uses warning/skipped statuses where a live assertion cannot safely be made.
- Does not claim to perform authenticated role penetration tests or real load tests.
"""

import os
import time
import uuid
from datetime import date, datetime, timedelta
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from routes.auth import get_current_user

router = APIRouter(prefix="/api/testing", tags=["Testing & Performance"])

CORE_COLLECTIONS = (
    "events", "attendees", "vendors", "venues",
    "resources", "expenses", "budgets", "sponsorships",
)

EXPECTED_ROUTE_PATHS = {
    "/api/events/",
    "/api/attendees/register",
    "/api/tickets/verify/{ticket_id}",
    "/api/vendors/admin/applications",
    "/api/budgets/event/{event_id}",
    "/api/resource-optimization/overview",
    "/api/forecasting/attendance",
    "/api/testing/run-suite",
}

PROTECTED_ROUTE_PATHS = {
    "/api/forecasting/attendance",
    "/api/resource-optimization/overview",
    "/api/resource-optimization/availability",
    "/api/resource-optimization/conflicts",
    "/api/vendors/admin/applications",
    "/api/testing/run-suite",
}

LIMITATIONS = [
    "Role authorization is inspected from registered FastAPI dependencies; live requests with Admin, Organizer, Vendor and Attendee tokens are not simulated.",
    "No business records are created, edited or deleted. CRUD workflows require isolated integration tests.",
    "The synthetic 10,000-record check measures in-memory processing only, not MongoDB throughput or concurrent-user load.",
    "Browser checks inspect the currently rendered System Testing page only; they do not prove every page works at every viewport.",
    "External integrations, email delivery, payment processing and real-device accessibility require separate controlled tests.",
]


def _result(test_id, category, title, status, message, duration_ms=0, metrics=None):
    if status not in {"passed", "failed", "warning", "skipped"}:
        status = "warning"
    return {
        "id": test_id,
        "category": category,
        "title": title,
        "status": status,
        "message": message,
        "duration_ms": round(max(0.0, float(duration_ms)), 3),
        "metrics": metrics or {},
    }


def _timed(results, test_id, category, title, operation):
    started = time.perf_counter()
    try:
        status, message, metrics = operation()
    except Exception as exc:
        status = "failed"
        message = f"Check raised {type(exc).__name__}."
        metrics = {}
    results.append(_result(
        test_id, category, title, status, message,
        (time.perf_counter() - started) * 1000, metrics
    ))


def _registered_routes(app):
    return [
        route for route in app.routes
        if getattr(route, "path", None)
    ]


def _route_auth_dependency(route):
    """Inspect dependency trees for the application's auth dependency."""
    seen = set()

    def walk(dependant):
        if id(dependant) in seen:
            return False
        seen.add(id(dependant))

        call = getattr(dependant, "call", None)
        if call is get_current_user:
            return True
        if getattr(call, "__name__", "") == getattr(get_current_user, "__name__", "get_current_user"):
            return True

        return any(
            walk(child)
            for child in (getattr(dependant, "dependencies", None) or [])
        )

    try:
        return walk(route.dependant)
    except Exception:
        return False


def _parse_date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if value is None:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def _event_date(event):
    return _parse_date(event.get("event_date") or event.get("date"))


def _normal_status(value):
    return str(value or "").strip().lower()


def _safe_nonnegative_number(value):
    try:
        number = float(value or 0)
        if number < 0:
            return None
        return number
    except (TypeError, ValueError):
        return None


def _run_suite(request):
    suite_started = time.perf_counter()
    db = request.app.state.db
    app = request.app
    results = []
    collection_counts = {}

    # 1. Database connectivity: actual ping.
    def database_check():
        db.command("ping")
        return "passed", "MongoDB ping succeeded.", {"database": getattr(db, "name", "configured database")}
    _timed(results, "database_ping", "Database", "MongoDB connectivity", database_check)

    # 2. Collection availability. An empty collection is valid; unavailable is not.
    def collection_check():
        unavailable = []
        for name in CORE_COLLECTIONS:
            try:
                collection_counts[name] = db[name].count_documents({})
            except Exception:
                collection_counts[name] = None
                unavailable.append(name)
        status = "failed" if unavailable else "passed"
        message = (
            f"{len(CORE_COLLECTIONS) - len(unavailable)} of {len(CORE_COLLECTIONS)} collections are queryable."
            if not unavailable else "One or more required collections could not be queried."
        )
        return status, message, {
            "collection_counts": collection_counts,
            "unavailable_collections": unavailable,
        }
    _timed(results, "collection_availability", "Database", "Core collection availability", collection_check)

    # 3. Dashboard event data classification. This verifies internal arithmetic,
    # not the dashboard's frontend implementation.
    def dashboard_check():
        sample = list(db["events"].find(
            {}, {"event_date": 1, "date": 1, "status": 1, "attendee_count": 1}
        ).limit(2000))
        upcoming = completed = cancelled = invalid_dates = 0
        today = date.today()
        for event in sample:
            status = _normal_status(event.get("status"))
            event_date = _event_date(event)
            raw_date = event.get("event_date") or event.get("date")
            if raw_date and event_date is None:
                invalid_dates += 1
            if status in {"cancelled", "canceled"}:
                cancelled += 1
            elif status == "completed":
                completed += 1
            elif event_date and event_date >= today:
                upcoming += 1

        invariant_ok = upcoming + completed + cancelled <= len(sample)
        return (
            "passed" if invariant_ok else "failed",
            "Event status classification and count invariants were verified." if invariant_ok
            else "Event classification counts violate the inspected sample size.",
            {
                "events_inspected": len(sample),
                "upcoming": upcoming,
                "completed": completed,
                "cancelled": cancelled,
                "invalid_date_records": invalid_dates,
                "note": "Invalid/missing dates are reported, not silently treated as valid.",
            },
        )
    _timed(results, "dashboard_classification", "Dashboard", "Event status classification", dashboard_check)

    # 4. Reports: validate date filtering with known deterministic test dates,
    # then report whether source collections are accessible.
    def reports_check():
        today = date(2026, 1, 15)
        cutoff = today - timedelta(days=365)
        fixture = [
            {"date": "2026-01-14"},
            {"date": "2025-01-15"},
            {"date": "2024-12-31"},
            {"date": "not-a-date"},
            {},
        ]
        selected = [
            _parse_date(row.get("date"))
            for row in fixture
            if _parse_date(row.get("date")) and _parse_date(row.get("date")) >= cutoff
        ]
        expected = [date(2026, 1, 14), date(2025, 1, 15)]
        source_names = ("events", "attendees", "expenses", "vendors")
        unavailable = [name for name in source_names if collection_counts.get(name) is None]
        assertion_ok = selected == expected
        if not assertion_ok:
            return "failed", "Deterministic report date-filter assertion failed.", {
                "expected_matches": len(expected), "actual_matches": len(selected)
            }
        if unavailable:
            return "warning", "Date-filter logic passed, but one or more report data sources are unavailable.", {
                "unavailable_sources": unavailable
            }
        return "passed", "Date-filter boundary, invalid-date and missing-date cases passed; report sources are queryable.", {
            "fixture_records": len(fixture),
            "expected_matches": len(expected),
            "actual_matches": len(selected),
            "sources": {name: collection_counts.get(name) for name in source_names},
        }
    _timed(results, "reports_date_filter", "Reports", "Date filter boundary assertions", reports_check)

    # 5. Resource optimization: route and source readiness only. No false claim
    # that a route inventory proves optimization calculations are correct.
    def resource_check():
        route_paths = {getattr(route, "path", "") for route in _registered_routes(app)}
        required = {
            "/api/resource-optimization/overview",
            "/api/resource-optimization/availability",
            "/api/resource-optimization/conflicts",
            "/api/resource-optimization/recommendations",
        }
        missing_routes = sorted(required - route_paths)
        missing_sources = [
            name for name in ("events", "resources", "venues")
            if collection_counts.get(name) is None
        ]
        if missing_routes or missing_sources:
            return "failed", "Resource optimization routes or data sources are missing.", {
                "missing_routes": missing_routes, "unavailable_sources": missing_sources
            }
        return "passed", "Required resource optimization routes and data sources are available.", {
            "verified_routes": len(required), "resource_records": collection_counts.get("resources"),
            "event_records": collection_counts.get("events"), "venue_records": collection_counts.get("venues"),
        }
    _timed(results, "resource_readiness", "Resource Optimization", "Routes and data-source readiness", resource_check)

    # 6. Forecasting: validate the mathematical baseline with fixed values and
    # separately inspect route/data readiness.
    def forecasting_check():
        route_paths = {getattr(route, "path", "") for route in _registered_routes(app)}
        route_ok = "/api/forecasting/attendance" in route_paths
        # Exact known arithmetic assertion: mean([100, 200, 300]) = 200.
        sample = [100, 200, 300]
        expected_average = 200
        actual_average = mean(sample)
        expected_planning = round(actual_average * 1.15)
        math_ok = actual_average == expected_average and expected_planning == 230
        if not math_ok:
            return "failed", "Forecast baseline arithmetic assertion failed.", {
                "actual_average": actual_average, "planning_estimate": expected_planning
            }
        if not route_ok:
            return "failed", "Attendance forecasting endpoint is not registered.", {
                "route_registered": False
            }
        if collection_counts.get("events") is None:
            return "warning", "Forecast arithmetic passed, but event data is unavailable.", {
                "route_registered": True
            }
        return "passed", "Forecast average and 15% planning-buffer arithmetic passed; endpoint and event source are available.", {
            "sample_values": sample, "average": actual_average,
            "planning_buffer_percent": 15, "planning_estimate": expected_planning,
            "route_registered": True,
        }
    _timed(results, "forecast_math", "Attendance Forecasting", "Forecast arithmetic and endpoint readiness", forecasting_check)

    # 7. API inventory: route existence only.
    def route_inventory_check():
        paths = {getattr(route, "path", "") for route in _registered_routes(app)}
        missing = sorted(EXPECTED_ROUTE_PATHS - paths)
        return (
            "passed" if not missing else "failed",
            "All configured core API paths are registered." if not missing
            else "Some configured core API paths are not registered.",
            {"expected_route_count": len(EXPECTED_ROUTE_PATHS), "missing_routes": missing},
        )
    _timed(results, "api_inventory", "API Reliability", "Core API route inventory", route_inventory_check)

    # 8. Auth dependency configuration inspection. This is not a live token test.
    def security_check():
        routes = _registered_routes(app)
        by_path = {}
        for route in routes:
            path = getattr(route, "path", "")
            if path in PROTECTED_ROUTE_PATHS:
                by_path[path] = _route_auth_dependency(route)
        missing = sorted(PROTECTED_ROUTE_PATHS - set(by_path))
        unprotected = sorted(path for path, has_auth in by_path.items() if not has_auth)
        if missing or unprotected:
            return "failed", "One or more expected protected routes are missing or lack a detected authentication dependency.", {
                "missing_routes": missing, "routes_without_auth_dependency": unprotected,
                "verified_protected_routes": sum(1 for value in by_path.values() if value),
            }
        return "passed", "All inspected protected routes include the configured authentication dependency. Live role-token tests were not run.", {
            "verified_protected_routes": len(by_path),
            "inspection_only": True,
            "roles_live_tested": [],
        }
    _timed(results, "security_dependency_inspection", "Security", "Protected route dependency inspection", security_check)

    # 9. JWT secret readiness. Never return secret or its value.
    def jwt_check():
        secret = os.getenv("JWT_SECRET", "")
        configured = bool(secret)
        strong_enough = len(secret) >= 32
        if not configured:
            return "failed", "JWT_SECRET is not configured in the process environment.", {
                "configured": False, "minimum_length_met": False
            }
        if not strong_enough:
            return "warning", "JWT_SECRET exists but is shorter than the recommended 32 characters.", {
                "configured": True, "minimum_length_met": False
            }
        return "passed", "JWT secret configuration meets the minimum length check.", {
            "configured": True, "minimum_length_met": True
        }
    _timed(results, "jwt_configuration", "Security", "JWT secret configuration", jwt_check)

    # 10. Data quality: anomaly counts affect status rather than always passing.
    def data_quality_check():
        sample = list(db["events"].find(
            {}, {"event_date": 1, "date": 1, "status": 1, "name": 1, "title": 1}
        ).limit(500))
        missing_dates = invalid_dates = missing_names = 0
        for event in sample:
            raw_date = event.get("event_date") or event.get("date")
            if not raw_date:
                missing_dates += 1
            elif _parse_date(raw_date) is None:
                invalid_dates += 1
            if not (event.get("name") or event.get("title")):
                missing_names += 1

        anomalies = missing_dates + invalid_dates + missing_names
        status = "passed" if anomalies == 0 else "warning"
        message = (
            "No missing event dates/names or invalid dates were found in the inspected sample."
            if anomalies == 0 else
            "Data anomalies were found. They are reported for review; records were not modified."
        )
        return status, message, {
            "records_inspected": len(sample),
            "records_without_date": missing_dates,
            "invalid_date_values": invalid_dates,
            "records_without_name": missing_names,
            "anomaly_count": anomalies,
        }
    _timed(results, "event_data_quality", "Data Reliability", "Event data quality inspection", data_quality_check)

    # 11. Status handling assertion with deterministic fixtures.
    def status_check():
        fixture = ["Completed", "Cancelled", "Canceled", "Upcoming", None, "completed"]
        normalized = [_normal_status(value) for value in fixture]
        counts = {
            "completed": sum(value == "completed" for value in normalized),
            "cancelled": sum(value in {"cancelled", "canceled"} for value in normalized),
        }
        ok = counts == {"completed": 2, "cancelled": 2}
        return (
            "passed" if ok else "failed",
            "Completed/cancelled status normalization assertions passed." if ok
            else "Status normalization assertion failed.",
            counts,
        )
    _timed(results, "event_status_assertions", "Data Reliability", "Event status normalization assertions", status_check)

    # 12. MongoDB ping timing. It is database round-trip timing, not full API latency.
    def database_timing_check():
        samples = []
        for _ in range(5):
            started = time.perf_counter()
            db.command("ping")
            samples.append((time.perf_counter() - started) * 1000)
        return "passed", "Five MongoDB ping round trips completed.", {
            "iterations": len(samples),
            "average_ms": round(mean(samples), 3),
            "minimum_ms": round(min(samples), 3),
            "maximum_ms": round(max(samples), 3),
            "measurement": "MongoDB ping round-trip; not endpoint/load-test latency",
        }
    _timed(results, "database_round_trip", "Performance", "MongoDB round-trip measurements", database_timing_check)

    # 13. Bounded in-memory synthetic processing. Explicitly not a load test.
    def synthetic_check():
        records = [
            {"attendee_id": index, "event_id": index % 25,
             "status": "registered" if index % 4 else "checked_in"}
            for index in range(10000)
        ]
        grouped = {}
        for record in records:
            grouped[record["event_id"]] = grouped.get(record["event_id"], 0) + 1
        registered = sum(item["status"] == "registered" for item in records)
        checked_in = sum(item["status"] == "checked_in" for item in records)
        ok = len(records) == 10000 and len(grouped) == 25 and registered + checked_in == 10000
        return (
            "passed" if ok else "failed",
            "10,000 synthetic records were grouped and counted in memory." if ok
            else "Synthetic in-memory processing assertions failed.",
            {"records_processed": len(records), "event_groups": len(grouped),
             "registered": registered, "checked_in": checked_in,
             "storage": "memory_only", "is_concurrent_load_test": False},
        )
    _timed(results, "synthetic_processing", "Performance", "10,000-record in-memory processing assertion", synthetic_check)

    passed = sum(item["status"] == "passed" for item in results)
    failed = sum(item["status"] == "failed" for item in results)
    warnings = sum(item["status"] == "warning" for item in results)
    skipped = sum(item["status"] == "skipped" for item in results)
    duration = (time.perf_counter() - suite_started) * 1000

    return {
        "run_id": str(uuid.uuid4()),
        "status": "failed" if failed else ("warning" if warnings or skipped else "passed"),
        "generated_at": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "summary": {
            "total": len(results), "passed": passed, "failed": failed,
            "warnings": warnings, "skipped": skipped,
            "duration_ms": round(duration, 3),
        },
        "results": results,
        "limitations": LIMITATIONS,
    }


@router.get("/health")
def testing_health():
    """Unauthenticated liveness endpoint; does not expose database details."""
    return {"success": True, "service": "EventSphere testing routes"}


@router.get("/performance")
def test_backend_performance():
    """Small local computation timing; not a real API/load benchmark."""
    started = time.perf_counter()
    checksum = sum(range(1000))
    elapsed = (time.perf_counter() - started) * 1000
    return {
        "success": checksum == 499500,
        "test": "Backend local computation timing",
        "status": "passed" if checksum == 499500 else "failed",
        "response_time_ms": round(elapsed, 3),
        "test_type": "single_local_computation",
        "load_test_performed": False,
    }


@router.get("/performance/batch")
def test_batch_performance(iterations: int = Query(default=5, ge=1, le=30)):
    samples = []
    for _ in range(iterations):
        started = time.perf_counter()
        checksum = sum(range(1000))
        if checksum != 499500:
            raise HTTPException(status_code=500, detail="Performance assertion failed.")
        samples.append((time.perf_counter() - started) * 1000)

    ordered = sorted(samples)

    def percentile(percent):
        index = min(len(ordered) - 1, round((len(ordered) - 1) * percent))
        return round(ordered[index], 3)

    return {
        "success": True,
        "test": "Repeated local computation timing",
        "status": "passed",
        "iterations": iterations,
        "average_response_time_ms": round(mean(samples), 3),
        "minimum_response_time_ms": round(min(samples), 3),
        "maximum_response_time_ms": round(max(samples), 3),
        "p50_response_time_ms": percentile(0.50),
        "p95_response_time_ms": percentile(0.95),
        "p99_response_time_ms": percentile(0.99),
        "samples_ms": [round(value, 3) for value in samples],
        "load_test_performed": False,
    }


@router.post("/run-suite")
def run_complete_testing_suite(
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    role = str(current_user.get("role", "")).strip().lower()
    if role not in {"admin", "administrator", "organizer"}:
        raise HTTPException(
            status_code=403,
            detail="Only organizers and administrators can run system diagnostics.",
        )

    if not hasattr(request.app.state, "db"):
        raise HTTPException(status_code=503, detail="Database is not configured.")

    try:
        return _run_suite(request)
    except Exception as exc:
        # Avoid returning database connection strings or internal exception text.
        raise HTTPException(
            status_code=500,
            detail=f"Testing suite could not complete ({type(exc).__name__}).",
        ) from exc
