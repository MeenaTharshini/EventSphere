
import time

from fastapi import APIRouter, Request
from pymongo.errors import PyMongoError


router = APIRouter(
    prefix="/api/testing",
    tags=["Testing & Performance"],
)


# =========================================================
# BASIC TESTING ENDPOINT
# GET /api/testing/health
# =========================================================

@router.get("/health")
def testing_health():
    """
    Confirms that the testing API is available.
    This is a real check, not a simulated test result.
    """

    start_time = time.perf_counter()

    response = {
        "success": True,
        "test": "Testing API Health",
        "status": "passed",
        "message": "Testing API is available.",
    }

    response["response_time_ms"] = round(
        (time.perf_counter() - start_time) * 1000,
        2,
    )

    return response


# =========================================================
# DATABASE CONNECTIVITY TEST
# GET /api/testing/database
# =========================================================

@router.get("/database")
def test_database(request: Request):
    """
    Executes a MongoDB ping and reports the actual result.
    """

    start_time = time.perf_counter()

    try:
        db = request.app.state.db
        db.command("ping")

        response_time = round(
            (time.perf_counter() - start_time) * 1000,
            2,
        )

        return {
            "success": True,
            "test": "MongoDB Connectivity",
            "status": "passed",
            "message": "MongoDB ping succeeded.",
            "response_time_ms": response_time,
        }

    except (PyMongoError, AttributeError) as exc:
        response_time = round(
            (time.perf_counter() - start_time) * 1000,
            2,
        )

        return {
            "success": False,
            "test": "MongoDB Connectivity",
            "status": "failed",
            "message": "MongoDB connectivity check failed.",
            "error_type": type(exc).__name__,
            "response_time_ms": response_time,
        }


# =========================================================
# BACKEND RESPONSE-TIME TEST
# GET /api/testing/performance
# =========================================================

@router.get("/performance")
def test_backend_performance():
    """
    Measures the time taken to execute this endpoint.
    This is a lightweight response-time check, not a load test.
    """

    start_time = time.perf_counter()

    # Small local operation to measure endpoint execution.
    sum(range(1000))

    response_time = round(
        (time.perf_counter() - start_time) * 1000,
        2,
    )

    return {
        "success": True,
        "test": "Backend Response-Time Check",
        "status": "passed",
        "message": "Backend endpoint executed successfully.",
        "response_time_ms": response_time,
        "test_type": "single_request",
        "load_test_performed": False,
    }
