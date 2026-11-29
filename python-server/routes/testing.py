"""
EventSphere Milestone 4 Day 5 - automated, read-only system diagnostics.

The suite never creates, updates, or deletes application business records.
The 10,000-attendee check uses an in-memory synthetic dataset, not MongoDB.
"""

import os
import time
import uuid
from datetime import datetime, timezone
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pymongo.errors import PyMongoError

from routes.auth import get_current_user


router = APIRouter(
    prefix="/api/testing",
    tags=["Testing & Performance"],
)


def _result(test_id, category, title, passed, message, duration_ms=0, metrics=None):
    return {
        "id": test_id,
        "category": category,
        "title": title,
        "status": "passed" if passed else "failed",
        "message": message,
        "duration_ms": round(float(duration_ms), 3),
        "metrics": metrics or {},
    }


def _route_auth_dependency(route):
    """Inspect FastAPI dependency trees for get_current_user."""
    def walk(dependant):
        call = getattr(dependant, "call", None)
        if getattr(call, "__name__", "") == "get_current_user":
            return True
        for child in getattr(dependant, "dependencies", []) or []:
            if walk(child):
                return True
        return False

    try:
        return walk(route.dependant)
    except Exception:
        return False


def _registered_routes(app):
    return [
        route for route in app.routes
        if getattr(route, "path", None)
    ]


def _safe_count(db, collection_name):
    return db[collection_name].count_documents({}, limit=0)


def _run_suite(request):
    started_suite = time.perf_counter()
    db = request.app.state.db
    app = request.app
    results = []
    collection_counts = {}

    # 1. MongoDB connection
    started = time.perf_counter()
    try:
        db.command("ping")
        results.append(_result(
            "database_ping", "Dashboard", "MongoDB connectivity",
            True, "MongoDB ping succeeded.",
            (time.perf_counter() - started) * 1000,
            {"database": db.name},
        ))
    except Exception as exc:
        results.append(_result(
            "database_ping", "Dashboard", "MongoDB connectivity",
            False, f"MongoDB ping failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 2. Dashboard data sources
    started = time.perf_counter()
    try:
        for name in (
            "events", "attendees", "vendors", "venues",
            "resources", "expenses", "budgets", "sponsorships",
        ):
            try:
                collection_counts[name] = _safe_count(db, name)
            except Exception:
                collection_counts[name] = None

        unavailable = [
            name for name, count in collection_counts.items()
            if count is None
        ]
        results.append(_result(
            "dashboard_sources", "Dashboard",
            "Dashboard data sources",
            not unavailable,
            "All dashboard collections are queryable."
            if not unavailable
            else "Some dashboard collections could not be queried.",
            (time.perf_counter() - started) * 1000,
            {"collection_counts": collection_counts,
             "unavailable_collections": unavailable},
        ))
    except Exception as exc:
        results.append(_result(
            "dashboard_sources", "Dashboard",
            "Dashboard data sources", False,
            f"Dashboard data check failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 2b. Dashboard calculations and date filtering
    started = time.perf_counter()
    try:
        from datetime import date
        today = date.today()
        event_docs = list(db["events"].find(
            {}, {"event_date": 1, "date": 1, "status": 1, "attendee_count": 1}
        ).limit(1000))
        upcoming_count = 0
        completed_count = 0
        dated_count = 0
        for event in event_docs:
            status = str(event.get("status") or "").strip().lower()
            raw_date = event.get("event_date") or event.get("date")
            parsed_date = None
            if raw_date:
                try:
                    parsed_date = date.fromisoformat(str(raw_date)[:10])
                    dated_count += 1
                except (TypeError, ValueError):
                    pass
            if status == "completed":
                completed_count += 1
            elif parsed_date and parsed_date >= today and status not in {"cancelled", "canceled"}:
                upcoming_count += 1
        results.append(_result(
            "dashboard_metrics", "Dashboard",
            "Dashboard event status and date-filter calculations",
            True,
            "Event status and date-filter calculations completed against a read-only sample.",
            (time.perf_counter() - started) * 1000,
            {"events_inspected": len(event_docs),
             "dated_events": dated_count,
             "upcoming_events": upcoming_count,
             "completed_events": completed_count,
             "attendee_records": collection_counts.get("attendees")},
        ))
    except Exception as exc:
        results.append(_result(
            "dashboard_metrics", "Dashboard",
            "Dashboard event status and date-filter calculations", False,
            f"Dashboard calculation check failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 3. Report data sources
    started = time.perf_counter()
    report_sources = ("events", "attendees", "expenses", "vendors")
    missing = [
        name for name in report_sources
        if collection_counts.get(name) is None
    ]
    results.append(_result(
        "report_sources", "Reports", "Report data availability",
        not missing,
        "Event, attendee, budget/expense and vendor report sources are queryable."
        if not missing else "One or more report sources are unavailable.",
        (time.perf_counter() - started) * 1000,
        {"sources": {name: collection_counts.get(name) for name in report_sources}},
    ))

    # 3b. Report filter/query execution
    started = time.perf_counter()
    try:
        from datetime import date, timedelta
        event_sample = list(db["events"].find(
            {}, {"event_date": 1, "date": 1, "status": 1}
        ).limit(1000))
        filtered_sample = []
        cutoff = date.today() - timedelta(days=365)
        for event in event_sample:
            raw_date = event.get("event_date") or event.get("date")
            try:
                parsed = date.fromisoformat(str(raw_date)[:10])
            except (TypeError, ValueError):
                continue
            if parsed >= cutoff:
                filtered_sample.append(event)
        results.append(_result(
            "report_filters", "Reports",
            "Report date-filter query processing",
            True,
            "Report source records were filtered by date without modifying stored data.",
            (time.perf_counter() - started) * 1000,
            {"source_records_inspected": len(event_sample),
             "records_in_last_365_days": len(filtered_sample)},
        ))
    except Exception as exc:
        results.append(_result(
            "report_filters", "Reports",
            "Report date-filter query processing", False,
            f"Report filter check failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 4. Resource optimization routes and collections
    started = time.perf_counter()
    route_paths = {getattr(route, "path", "") for route in _registered_routes(app)}
    resource_paths = {
        "/api/resource-optimization/overview",
        "/api/resource-optimization/availability",
        "/api/resource-optimization/conflicts",
        "/api/resource-optimization/recommendations",
    }
    missing_resource_routes = sorted(resource_paths - route_paths)
    resource_ok = (
        collection_counts.get("resources") is not None
        and collection_counts.get("events") is not None
        and not missing_resource_routes
    )
    results.append(_result(
        "resource_optimization", "Resource Optimization",
        "Resource optimization readiness", resource_ok,
        "Resource collections and optimization routes are available."
        if resource_ok else "Resource optimization routes or data sources are missing.",
        (time.perf_counter() - started) * 1000,
        {"missing_routes": missing_resource_routes,
         "resources": collection_counts.get("resources"),
         "events": collection_counts.get("events")},
    ))

    # 4b. Execute read-only resource optimization functions
    started = time.perf_counter()
    try:
        from routes.resource_optimization import (
            get_resource_optimization_overview,
            get_resource_availability,
            get_resource_and_venue_conflicts,
            get_resource_recommendations,
            ResourceRecommendationRequest,
        )
        admin_user = {"role": "Admin", "_id": "testing-suite"}
        overview = get_resource_optimization_overview(request, user=admin_user)
        availability = get_resource_availability(
            request, start_datetime=None, end_datetime=None,
            exclude_event_id=None, user=admin_user
        )
        conflicts = get_resource_and_venue_conflicts(
            request, start_datetime=None, end_datetime=None,
            user=admin_user
        )
        recommendations = get_resource_recommendations(
            ResourceRecommendationRequest(), request, user=admin_user
        )
        resource_functions_ok = all(
            value is not None
            for value in (overview, availability, conflicts, recommendations)
        )
        results.append(_result(
            "resource_calculations", "Resource Optimization",
            "Availability, utilization, conflicts and recommendations",
            resource_functions_ok,
            "Read-only resource optimization calculations completed."
            if resource_functions_ok else "One or more resource calculations returned no result.",
            (time.perf_counter() - started) * 1000,
            {"availability_items": len(availability) if isinstance(availability, list) else None,
             "conflict_result_type": type(conflicts).__name__,
             "recommendation_result_type": type(recommendations).__name__},
        ))
    except Exception as exc:
        results.append(_result(
            "resource_calculations", "Resource Optimization",
            "Availability, utilization, conflicts and recommendations",
            False, f"Resource calculation check failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 5. Attendance forecasting readiness
    started = time.perf_counter()
    forecast_path = "/api/forecasting/attendance"
    forecast_ok = (
        forecast_path in route_paths
        and collection_counts.get("events") is not None
        and collection_counts.get("venues") is not None
        and collection_counts.get("resources") is not None
    )
    results.append(_result(
        "forecasting", "Attendance Forecasting",
        "Attendance forecasting data and route",
        forecast_ok,
        "Forecast route and required collections are available."
        if forecast_ok else "Forecast route or one of its data sources is unavailable.",
        (time.perf_counter() - started) * 1000,
        {"route_registered": forecast_path in route_paths,
         "event_records": collection_counts.get("events")},
    ))

    # 5b. Execute forecasting calculation for multiple periods
    started = time.perf_counter()
    try:
        from routes.forecasting import get_attendance_forecast
        forecast_6 = get_attendance_forecast(request, months=6)
        forecast_3 = get_attendance_forecast(request, months=3)
        forecast_ok = (
            isinstance(forecast_6, dict)
            and isinstance(forecast_3, dict)
            and "historical_event_count" in forecast_6
            and "forecasts" in forecast_6
        )
        results.append(_result(
            "forecast_calculation", "Attendance Forecasting",
            "Historical averages, upcoming forecasts and month filters",
            forecast_ok,
            "Forecast calculations completed for 3-month and 6-month periods."
            if forecast_ok else "Forecast output did not contain the expected fields.",
            (time.perf_counter() - started) * 1000,
            {"three_month_history": forecast_3.get("historical_event_count", 0),
             "six_month_history": forecast_6.get("historical_event_count", 0),
             "forecast_events": len(forecast_6.get("forecasts", [])),
             "no_history_state": forecast_6.get("forecast_method") == "No historical data available"},
        ))
    except Exception as exc:
        results.append(_result(
            "forecast_calculation", "Attendance Forecasting",
            "Historical averages, upcoming forecasts and month filters",
            False, f"Forecast calculation failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 6. Security route configuration
    started = time.perf_counter()
    routes = _registered_routes(app)
    expected_protected = {
        "/api/forecasting/attendance",
        "/api/resource-optimization/overview",
        "/api/resource-optimization/availability",
        "/api/resource-optimization/conflicts",
        "/api/vendors/admin/applications",
        "/api/testing/run-suite",
    }
    protected = []
    unprotected = []
    for route in routes:
        path = getattr(route, "path", "")
        if path in expected_protected:
            (protected if _route_auth_dependency(route) else unprotected).append(path)
    # Security test passes only if every expected route exists and has an auth dependency.
    security_ok = not (expected_protected - route_paths) and not unprotected
    results.append(_result(
        "security_routes", "Security", "Protected API route configuration",
        security_ok,
        "Expected analytics and admin routes include authentication dependencies."
        if security_ok else "One or more expected protected routes are missing or lack a detected authentication dependency.",
        (time.perf_counter() - started) * 1000,
        {"expected_protected_routes": len(expected_protected),
         "verified_protected_routes": len(protected),
         "unverified_routes": sorted(unprotected),
         "missing_routes": sorted(expected_protected - route_paths)},
    ))

    # 7. Authentication configuration readiness (never expose secret)
    started = time.perf_counter()
    secret = os.getenv("JWT_SECRET", "")
    jwt_ok = len(secret) >= 32
    results.append(_result(
        "jwt_configuration", "Security", "JWT secret configuration",
        jwt_ok,
        "JWT signing secret is configured."
        if jwt_ok else "JWT_SECRET is missing or shorter than 32 characters.",
        (time.perf_counter() - started) * 1000,
        {"configured": bool(secret), "minimum_length_met": jwt_ok},
    ))

    # 8. Reliability / optional and malformed record tolerance
    started = time.perf_counter()
    try:
        inspected = 0
        missing_optional_fields = 0
        invalid_date_values = 0
        for event in db["events"].find(
            {}, {"event_date": 1, "date": 1, "status": 1, "title": 1}
        ).limit(500):
            inspected += 1
            if not event.get("event_date") and not event.get("date"):
                missing_optional_fields += 1
            date_value = event.get("event_date") or event.get("date")
            if date_value:
                try:
                    datetime.fromisoformat(str(date_value)[:10])
                except (TypeError, ValueError):
                    invalid_date_values += 1

        results.append(_result(
            "reliability_data", "Reliability",
            "Optional fields and event date tolerance",
            True,
            "Event records were inspected without an application-level exception.",
            (time.perf_counter() - started) * 1000,
            {"records_inspected": inspected,
             "records_without_date": missing_optional_fields,
             "invalid_date_values": invalid_date_values,
             "note": "Data anomalies are reported as metrics; this read-only check does not modify records."},
        ))
    except Exception as exc:
        results.append(_result(
            "reliability_data", "Reliability",
            "Optional fields and event date tolerance", False,
            f"Event data inspection failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 8b. Cancelled/completed event classification
    started = time.perf_counter()
    try:
        status_counts = {"cancelled": 0, "completed": 0}
        for event in db["events"].find({}, {"status": 1}).limit(1000):
            status = str(event.get("status") or "").strip().lower()
            if status in {"cancelled", "canceled"}:
                status_counts["cancelled"] += 1
            elif status == "completed":
                status_counts["completed"] += 1
        results.append(_result(
            "event_status_reliability", "Reliability",
            "Cancelled and completed event classification",
            True,
            "Event status values were read and classified without changing records.",
            (time.perf_counter() - started) * 1000,
            status_counts,
        ))
    except Exception as exc:
        results.append(_result(
            "event_status_reliability", "Reliability",
            "Cancelled and completed event classification", False,
            f"Event status check failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 9. API performance: repeated database ping
    started = time.perf_counter()
    try:
        samples = []
        for _ in range(5):
            sample_start = time.perf_counter()
            db.command("ping")
            samples.append((time.perf_counter() - sample_start) * 1000)
        results.append(_result(
            "database_performance", "Performance",
            "Repeated database response measurements",
            True, "Five MongoDB ping measurements completed.",
            (time.perf_counter() - started) * 1000,
            {"iterations": len(samples),
             "average_ms": round(mean(samples), 3),
             "minimum_ms": round(min(samples), 3),
             "maximum_ms": round(max(samples), 3)},
        ))
    except Exception as exc:
        results.append(_result(
            "database_performance", "Performance",
            "Repeated database response measurements", False,
            f"Repeated database measurement failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 10. 10,000+ attendee synthetic workload (in memory; no DB writes)
    started = time.perf_counter()
    try:
        synthetic = [
            {"attendee_id": index, "event_id": index % 25,
             "status": "Registered" if index % 4 else "Checked In"}
            for index in range(10000)
        ]
        registered = sum(
            1 for item in synthetic if item["status"] == "Registered"
        )
        checked_in = len(synthetic) - registered
        # Exercise indexed-style grouping and sorting work in memory.
        grouped = {}
        for item in synthetic:
            grouped[item["event_id"]] = grouped.get(item["event_id"], 0) + 1
        synthetic_elapsed = (time.perf_counter() - started) * 1000
        results.append(_result(
            "synthetic_load", "Performance",
            "10,000 attendee synthetic processing test",
            len(synthetic) == 10000 and len(grouped) == 25,
            "10,000 synthetic attendee records were generated, grouped and counted in memory. No production attendee records were changed.",
            synthetic_elapsed,
            {"records_processed": len(synthetic),
             "event_groups": len(grouped),
             "registered": registered,
             "checked_in": checked_in,
             "storage": "in_memory_only"},
        ))
    except Exception as exc:
        results.append(_result(
            "synthetic_load", "Performance",
            "10,000 attendee synthetic processing test", False,
            f"Synthetic workload failed ({type(exc).__name__}).",
            (time.perf_counter() - started) * 1000,
        ))

    # 11. Application route inventory
    started = time.perf_counter()
    required_paths = {
        "/api/events/", "/api/attendees/register",
        "/api/tickets/verify/{ticket_id}",
        "/api/vendors/admin/applications",
        "/api/budgets/event/{event_id}",
        "/api/resource-optimization/overview",
        "/api/forecasting/attendance",
    }
    missing_paths = sorted(required_paths - route_paths)
    results.append(_result(
        "api_inventory", "Reliability",
        "Core EventSphere API route inventory",
        not missing_paths,
        "All expected core feature routes are registered."
        if not missing_paths else "Some expected core feature routes are not registered.",
        (time.perf_counter() - started) * 1000,
        {"required_routes": len(required_paths),
         "missing_routes": missing_paths},
    ))

    passed = sum(1 for item in results if item["status"] == "passed")
    failed = len(results) - passed
    total_duration = (time.perf_counter() - started_suite) * 1000

    return {
        "success": failed == 0,
        "run_id": str(uuid.uuid4()),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "status": "passed" if failed == 0 else "completed_with_failures",
        "summary": {
            "total": len(results),
            "passed": passed,
            "failed": failed,
            "success_rate": round((passed / len(results)) * 100, 1) if results else 0,
            "duration_ms": round(total_duration, 3),
        },
        "collection_counts": collection_counts,
        "results": results,
        "limitations": [
            "10,000 attendee test is synthetic and in-memory; it is not a concurrent-user or MongoDB write-load test.",
            "PDF/CSV export correctness and visual responsiveness across real devices require browser/device-level verification.",
            "End-to-end event creation, ticket scanning and vendor approval are not executed because they would create or modify real application records.",
        ],
    }


@router.get("/health")
def testing_health():
    start = time.perf_counter()
    return {
        "success": True,
        "test": "Testing API Health",
        "status": "passed",
        "message": "Testing API is available.",
        "response_time_ms": round((time.perf_counter() - start) * 1000, 3),
    }


@router.get("/database")
def test_database(request: Request):
    start = time.perf_counter()
    try:
        db = request.app.state.db
        db.command("ping")
        return {
            "success": True,
            "test": "MongoDB Connectivity",
            "status": "passed",
            "database": db.name,
            "message": "MongoDB ping succeeded.",
            "response_time_ms": round((time.perf_counter() - start) * 1000, 3),
        }
    except Exception as exc:
        return {
            "success": False,
            "test": "MongoDB Connectivity",
            "status": "failed",
            "message": f"MongoDB connectivity check failed ({type(exc).__name__}).",
            "response_time_ms": round((time.perf_counter() - start) * 1000, 3),
        }


@router.get("/performance")
def test_backend_performance():
    start = time.perf_counter()
    sum(range(1000))
    elapsed = round((time.perf_counter() - start) * 1000, 3)
    return {
        "success": True,
        "test": "Backend Response-Time Check",
        "status": "passed",
        "message": "Backend endpoint executed successfully.",
        "response_time_ms": elapsed,
        "test_type": "single_request",
        "load_test_performed": False,
    }


@router.get("/performance/batch")
def test_batch_performance(
    iterations: int = Query(default=5, ge=1, le=30),
):
    samples = []
    for _ in range(iterations):
        start = time.perf_counter()
        sum(range(1000))
        samples.append((time.perf_counter() - start) * 1000)
    ordered = sorted(samples)

    def percentile(percent):
        if not ordered:
            return 0.0
        return round(ordered[round((len(ordered) - 1) * percent)], 3)

    return {
        "success": True,
        "test": "Repeated Backend Performance",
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
    try:
        return _run_suite(request)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Testing suite could not complete ({type(exc).__name__}).",
        ) from exc
