import math
import time

from fastapi import APIRouter, Query, Request
from pymongo.errors import PyMongoError


router = APIRouter(
    prefix="/api/testing",
    tags=["Testing & Performance"],
)


def percentile(values: list[float], percent: float) -> float:
    """Return a percentile using linear interpolation."""
    if not values:
        return 0.0

    ordered = sorted(values)

    if len(ordered) == 1:
        return round(ordered[0], 3)

    position = (len(ordered) - 1) * percent
    lower = math.floor(position)
    upper = math.ceil(position)

    if lower == upper:
        return round(ordered[lower], 3)

    result = (
        ordered[lower] * (upper - position)
        + ordered[upper] * (position - lower)
    )

    return round(result, 3)


@router.get("/health")
def testing_health():
    start = time.perf_counter()

    response = {
        "success": True,
        "test": "Testing API Health",
        "status": "passed",
        "message": "Testing API is available.",
    }

    response["response_time_ms"] = round(
        (time.perf_counter() - start) * 1000,
        3,
    )

    return response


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
            "response_time_ms": round(
                (time.perf_counter() - start) * 1000,
                3,
            ),
        }

    except (PyMongoError, AttributeError) as exc:
        return {
            "success": False,
            "test": "MongoDB Connectivity",
            "status": "failed",
            "message": "MongoDB connectivity check failed.",
            "error_type": type(exc).__name__,
            "response_time_ms": round(
                (time.perf_counter() - start) * 1000,
                3,
            ),
        }


@router.get("/performance")
def test_backend_performance():
    start = time.perf_counter()

    # A small server-side operation.
    sum(range(1000))

    elapsed = round(
        (time.perf_counter() - start) * 1000,
        3,
    )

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
    """
    Repeats a small server-side operation.

    This measures server-side execution time, not full
    network round-trip time or concurrent-user performance.
    """

    samples = []

    for _ in range(iterations):
        start = time.perf_counter()

        sum(range(1000))

        elapsed = (
            time.perf_counter() - start
        ) * 1000

        samples.append(elapsed)

    average = sum(samples) / len(samples)

    return {
        "success": True,
        "test": "Repeated Backend Performance",
        "status": "passed",
        "iterations": iterations,
        "average_response_time_ms": round(average, 3),
        "minimum_response_time_ms": round(min(samples), 3),
        "maximum_response_time_ms": round(max(samples), 3),
        "p50_response_time_ms": percentile(samples, 0.50),
        "p95_response_time_ms": percentile(samples, 0.95),
        "p99_response_time_ms": percentile(samples, 0.99),
        "samples_ms": [
            round(sample, 3)
            for sample in samples
        ],
        "load_test_performed": False,
    }