def test_vendor_profile_creation(
    client,
    db,
    vendor_headers,
):
    payload = {
        "business_name": "Test Catering Services",
        "category": "Catering",
        "contact_person": "Test Vendor",
        "email": "vendor@example.com",
        "phone": "9876543210",
        "description": "Testing vendor profile",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "country": "India",
        "address": "Test Street",
        "services": ["Food Catering"],
        "price_from": 5000,
        "website": "https://example.com",
    }

    response = client.post(
        "/api/vendors/profile",
        json=payload,
        headers=vendor_headers,
    )

    assert response.status_code == 201

    data = response.json()

    assert data["success"] is True
    assert data["vendor"]["status"] == "Pending"

    saved_vendor = db["vendors"].find_one({
        "user_id": "65a000000000000000000003"
    })

    assert saved_vendor is not None
    assert saved_vendor["business_name"] == "Test Catering Services"


def test_duplicate_vendor_profile(
    client,
    vendor_headers,
):
    payload = {
        "business_name": "Test Catering Services",
        "category": "Catering",
        "contact_person": "Test Vendor",
        "email": "vendor@example.com",
        "phone": "9876543210",
        "description": "Testing vendor profile",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "country": "India",
        "address": "Test Street",
        "services": ["Food Catering"],
        "price_from": 5000,
        "website": "https://example.com",
    }

    first = client.post(
        "/api/vendors/profile",
        json=payload,
        headers=vendor_headers,
    )

    second = client.post(
        "/api/vendors/profile",
        json=payload,
        headers=vendor_headers,
    )

    assert first.status_code == 201
    assert second.status_code == 409


def test_organizer_cannot_create_vendor_profile(
    client,
    organizer_headers,
):
    response = client.post(
        "/api/vendors/profile",
        json={
            "business_name": "Unauthorized Vendor",
            "category": "Catering",
            "contact_person": "Test Person",
            "email": "test@example.com",
            "phone": "9876543210",
        },
        headers=organizer_headers,
    )

    assert response.status_code == 403