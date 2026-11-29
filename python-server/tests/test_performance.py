def test_backend_health_response(client):
    response = client.get("/api/testing/health")

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["status"] == "passed"
    assert data["response_time_ms"] >= 0


def test_single_performance_measurement(client):
    response = client.get(
        "/api/testing/performance"
    )

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["test_type"] == "single_request"
    assert data["load_test_performed"] is False


def test_batch_performance_measurement(client):
    response = client.get(
        "/api/testing/performance/batch?iterations=5"
    )

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["iterations"] == 5

    assert data["average_response_time_ms"] >= 0
    assert data["minimum_response_time_ms"] >= 0
    assert data["maximum_response_time_ms"] >= 0

    assert len(data["samples_ms"]) == 5


def test_batch_performance_rejects_excessive_iterations(client):
    response = client.get(
        "/api/testing/performance/batch?iterations=100"
    )

    assert response.status_code == 422


def test_multiple_health_requests(client):
    response_times = []

    for _ in range(10):
        response = client.get("/api/testing/health")

        assert response.status_code == 200

        response_times.append(
            response.json()["response_time_ms"]
        )

    assert len(response_times) == 10
    assert all(value >= 0 for value in response_times)