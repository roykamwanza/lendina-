"""Create a demo lending business with sample data.

    python -m app.seed            # creates the demo if it doesn't exist
    python -m app.seed --reset    # deletes and recreates it

Sign in with demo@lendina.app / lendina-demo (admin), officer@lendina.app or cashier@lendina.app (same password).
Dates are relative to today, so the demo always has current, late and upcoming loans.
"""
import sys
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal as D

from sqlalchemy import select

from .db import SessionLocal
from .models import Borrower, Loan, LoanProduct, Membership, Organization, Payment, Reminder, User
from .security import hash_password
from .services import new_reference, rewrite_allocations, write_schedule

BASE = date(2026, 12, 1)  # sample written against this date; shifted to today
PASSWORD = "lendina-demo"
ORG_NAME = "Kafue Credit (sample)"


def shift(d: date) -> date:
    return d + (date.today() - BASE)


def run(reset: bool = False) -> None:
    db = SessionLocal()
    existing = db.scalar(select(Organization).where(Organization.name == ORG_NAME))
    if existing and not reset:
        print("Demo already exists. Use --reset to recreate it.")
        return
    if existing:
        db.delete(existing)
        db.commit()

    org = Organization(name=ORG_NAME, currency="ZMW", country_code="260", penalty_pct=D("5"), grace_days=3, lending_capital=D("150000"))
    db.add(org)
    db.flush()
    for email, name, role in [("demo@lendina.app", "Edina Mwanza", "admin"), ("officer@lendina.app", "Mutale Chanda", "officer"), ("cashier@lendina.app", "Bupe Lungu", "cashier")]:
        u = db.scalar(select(User).where(User.email == email)) or User(email=email, name=name, password_hash=hash_password(PASSWORD))
        db.add(u)
        db.flush()
        db.add(Membership(organization_id=org.id, user_id=u.id, role=role))
    admin = db.scalar(select(User).where(User.email == "demo@lendina.app"))

    P = {}
    for key, kw in {
        "salary": dict(name="Salary loan", method="flat", rate=D("15"), rate_period="month", frequency="monthly", min_term=1, max_term=6, min_amount=D("500"), max_amount=D("20000"), fee_pct=D("2")),
        "trader": dict(name="Market trader weekly", method="flat", rate=D("20"), rate_period="term", frequency="weekly", min_term=4, max_term=12, min_amount=D("300"), max_amount=D("10000"), fee_pct=D("1")),
        "sme": dict(name="SME business loan", method="reducing", rate=D("36"), rate_period="year", frequency="monthly", min_term=6, max_term=24, min_amount=D("10000"), max_amount=D("250000"), fee_pct=D("3")),
    }.items():
        P[key] = LoanProduct(organization_id=org.id, **kw)
        db.add(P[key])

    B = {}
    for i, (key, name, phone, employer) in enumerate([
        ("b1", "Mwila Banda", "0971000101", "Ministry of Health"), ("b2", "Chanda Mulenga", "0962000202", "Zambia Revenue Authority"),
        ("b3", "Natasha Phiri", "0773000303", "Soweto Market, stall 41"), ("b4", "Joseph Tembo", "0954000404", "Lusaka City Council"),
        ("b5", "Grace Zulu", "0976000505", "University Teaching Hospital"), ("b6", "Kapembwa Hardware Ltd", "0965000606", "Hardware shop, Kabwata"),
        ("b7", "Peter Mwansa", "0778000707", "City Market, stall 12")], start=1):
        B[key] = Borrower(organization_id=org.id, name=name, phone=phone, employer=employer, id_number=f"{100000 + i * 1111}/10/1",
                          address="Lusaka", consent_at=datetime.now(timezone.utc), created_by=admin.id, is_sample=True)
        db.add(B[key])
    db.flush()

    def loan(b, p, principal, term, status, applied, approved=None, disbursed=None, purpose="", closed=None, payments=()):
        pr = P[p]
        l = Loan(organization_id=org.id, reference=new_reference(db, org.id), borrower_id=B[b].id, product_id=pr.id, product_name=pr.name,
                 method=pr.method, rate=pr.rate, rate_period=pr.rate_period, frequency=pr.frequency, fee_pct=pr.fee_pct,
                 principal=D(str(principal)), term=term, purpose=purpose, status=status, applied_on=shift(applied), applied_by=admin.id,
                 approved_on=shift(approved) if approved else None, approved_by=admin.id if approved else None,
                 disbursed_on=shift(disbursed) if disbursed else None, disbursed_by=admin.id if disbursed else None,
                 disburse_method="Mobile money" if disbursed else None, closed_on=shift(closed) if closed else None, is_sample=True)
        db.add(l)
        db.flush()
        if disbursed:
            write_schedule(db, l)
        for n, (amount, on, method) in enumerate(payments, start=1):
            db.add(Payment(organization_id=org.id, loan_id=l.id, amount=D(str(amount)), paid_on=shift(on), method=method, recorded_by=admin.id, seq=n, is_sample=True))
        if payments:
            rewrite_allocations(db, l, org)
        return l

    d = date
    loan("b1", "salary", 5000, 3, "active", d(2026, 10, 13), d(2026, 10, 14), d(2026, 10, 15), "School fees", payments=[(2416.67, d(2026, 11, 14), "Payroll deduction")])
    l2 = loan("b2", "salary", 3000, 2, "active", d(2026, 9, 18), d(2026, 9, 19), d(2026, 9, 20), "Household", payments=[(1950, d(2026, 10, 22), "Mobile money")])
    loan("b3", "trader", 4000, 8, "active", d(2026, 10, 5), d(2026, 10, 5), d(2026, 10, 6), "Stock for stall",
         payments=[(600, d(2026, 10, 13), "Mobile money"), (600, d(2026, 10, 20), "Mobile money"), (600, d(2026, 10, 27), "Mobile money"), (600, d(2026, 11, 3), "Mobile money"), (600, d(2026, 11, 10), "Mobile money")])
    loan("b4", "salary", 8000, 6, "active", d(2026, 5, 8), d(2026, 5, 9), d(2026, 5, 10), "Building materials", payments=[(2533.33, d(2026, 6, 10), "Payroll deduction"), (2533.33, d(2026, 7, 10), "Payroll deduction")])
    loan("b6", "sme", 60000, 12, "active", d(2026, 6, 25), d(2026, 6, 28), d(2026, 7, 1), "Cement and roofing stock",
         payments=[(6027.73, d(2026, 8, 1), "Bank transfer"), (6027.73, d(2026, 9, 1), "Bank transfer"), (6027.73, d(2026, 10, 1), "Bank transfer"), (6027.73, d(2026, 11, 2), "Bank transfer")])
    loan("b5", "salary", 2000, 2, "pending", d(2026, 11, 29), purpose="Medical bills")
    loan("b7", "trader", 2500, 6, "approved", d(2026, 11, 28), d(2026, 11, 30), purpose="Vegetable stock")
    loan("b1", "salary", 2000, 1, "closed", d(2026, 7, 30), d(2026, 7, 31), d(2026, 8, 1), closed=d(2026, 8, 30), payments=[(2300, d(2026, 8, 30), "Cash")])
    loan("b3", "trader", 1500, 4, "active", d(2026, 11, 23), d(2026, 11, 23), d(2026, 11, 24), "Restock", payments=[(450, d(2026, 12, 1), "Cash")])
    db.add(Reminder(organization_id=org.id, loan_id=l2.id, borrower_id=B["b2"].id, channel="WhatsApp", sent_by=admin.id,
                    body="Hello Chanda, your repayment on loan is now late. Please pay as soon as possible."))
    db.commit()
    print(f"Created {ORG_NAME}. Sign in with demo@lendina.app / {PASSWORD}")


if __name__ == "__main__":
    run(reset="--reset" in sys.argv)
