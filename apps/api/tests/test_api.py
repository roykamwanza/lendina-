"""End-to-end API tests against a real PostgreSQL database (TEST_DATABASE_URL)."""
import os
from datetime import date

import pytest

os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres@localhost:5432/lendina_test")

from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True, scope="module")
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


def signup(org="Test Lending", email="owner@test.zm"):
    r = client.post("/auth/signup", json=dict(organization_name=org, name="Owner", email=email, password="password123"))
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_full_loan_lifecycle_and_isolation():
    h = signup()
    p = client.post("/products", headers=h, json=dict(name="Salary loan", method="flat", rate=15, rate_period="month", frequency="monthly", min_term=1, max_term=6, fee_pct=2)).json()
    b = client.post("/borrowers", headers=h, json=dict(name="Mwila Banda", phone="0971000101", consent=True)).json()

    q = client.post("/calc/quote", headers=h, json=dict(product_id=p["id"], principal=5000, term=6)).json()
    assert q["first_instalment"] == 1583.33 and q["total_interest"] == 4500.0 and q["fee"] == 100.0

    assert client.post("/loans", headers=h, json=dict(borrower_id=b["id"], product_id=p["id"], principal=5000, term=7)).status_code == 422
    loan = client.post("/loans", headers=h, json=dict(borrower_id=b["id"], product_id=p["id"], principal=5000, term=6)).json()
    lid = loan["id"]
    assert client.post(f"/loans/{lid}/disburse", headers=h, json=dict(disbursed_on=str(date.today()))).status_code == 409
    assert client.post(f"/loans/{lid}/approve", headers=h).status_code == 200
    assert client.post(f"/loans/{lid}/disburse", headers=h, json=dict(disbursed_on=str(date.today()), method="Mobile money")).status_code == 200

    d = client.get(f"/loans/{lid}", headers=h).json()
    assert d["status"] == "active" and len(d["schedule"]) == 6 and d["balance"] == 9500.0

    pay = client.post(f"/loans/{lid}/payments", headers=h, json=dict(amount=1583.33, paid_on=str(date.today()))).json()
    d = client.get(f"/loans/{lid}", headers=h).json()
    assert d["balance"] == 7916.67 and d["payments"][0]["interest"] == 750.0

    full = client.post(f"/loans/{lid}/payments", headers=h, json=dict(amount=7916.67, paid_on=str(date.today()))).json()
    assert full["closed"] is True
    assert client.post(f"/payments/{full['id']}/reverse", headers=h).status_code == 200
    assert client.get(f"/loans/{lid}", headers=h).json()["status"] == "active"

    dash = client.get("/dashboard", headers=h).json()
    assert dash["flows"]["collected"] == 1583.33 and dash["flows"]["interest_earned"] == 750.0
    assert dash["summary"]["active_loans"] == 1
    rep = client.get("/reports?period=month", headers=h).json()
    assert rep["flows"]["fees_charged"] == 100.0 and rep["products"][0]["name"] == "Salary loan"
    assert client.get("/reports.csv", headers=h).text.startswith("Test Lending")

    # A second lender can't see or touch the first lender's records.
    h2 = signup("Other Lender", "other@test.zm")
    assert client.get(f"/loans/{lid}", headers=h2).status_code == 404
    assert client.get("/borrowers", headers=h2).json() == []
    assert client.post(f"/payments/{pay['id']}/reverse", headers=h2).status_code == 404


def test_roles_are_enforced():
    h = {"Authorization": "Bearer " + client.post("/auth/login", json=dict(email="owner@test.zm", password="password123")).json()["token"]}
    client.post("/staff", headers=h, json=dict(name="Cashier", email="cash@test.zm", role="cashier", temporary_password="temporary1"))
    ch = {"Authorization": "Bearer " + client.post("/auth/login", json=dict(email="cash@test.zm", password="temporary1")).json()["token"]}
    assert client.get("/auth/me", headers=ch).json()["role"] == "cashier"
    assert client.post("/borrowers", headers=ch, json=dict(name="Someone")).status_code == 403
    assert client.post("/products", headers=ch, json=dict(name="X", method="flat", rate=1, rate_period="month", frequency="monthly")).status_code == 403
    assert client.get("/audit", headers=ch).status_code == 403
    assert client.post("/auth/login", json=dict(email="cash@test.zm", password="wrong")).status_code == 401
