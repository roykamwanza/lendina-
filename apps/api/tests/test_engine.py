"""Loan engine tests. Expected figures match the Lendina prototype."""
from datetime import date
from decimal import Decimal as D

from app.engine.loan_engine import PaymentIn, allocate, borrower_risk, build_schedule, loan_state


def test_flat_monthly_rate():
    # K5,000, 15% per month flat, 6 monthly instalments
    s = build_schedule(5000, 6, "flat", 15, "month", "monthly", date(2026, 12, 1))
    assert len(s) == 6
    assert s[0].total == D("1583.33")
    assert sum(i.interest for i in s) == D("4500.00")
    assert sum(i.total for i in s) == D("9500.00")
    assert sum(i.principal for i in s) == D("5000.00")
    assert s[0].due == date(2027, 1, 1)


def test_flat_rate_for_whole_term_weekly():
    s = build_schedule(4000, 8, "flat", 20, "term", "weekly", date(2026, 10, 6))
    assert s[0].total == D("600.00")
    assert s[0].due == date(2026, 10, 13)
    assert sum(i.total for i in s) == D("4800.00")


def test_reducing_balance_yearly_rate():
    s = build_schedule(60000, 12, "reducing", 36, "year", "monthly", date(2026, 7, 1))
    assert s[0].total == D("6027.73")
    assert s[0].interest == D("1800.00")
    assert sum(i.principal for i in s) == D("60000.00")


def test_month_end_dates_clamp():
    s = build_schedule(1000, 3, "flat", 10, "month", "monthly", date(2026, 1, 31))
    assert [i.due for i in s] == [date(2026, 2, 28), date(2026, 3, 31), date(2026, 4, 30)]


def test_late_loan_state_and_penalty():
    # Prototype sample LN-L2: K3,000, 2 months at 15%/month, paid out 20 Sep 2026; one payment.
    s = build_schedule(3000, 2, "flat", 15, "month", "monthly", date(2026, 9, 20))
    pays = [PaymentIn("p1", D("1950"), date(2026, 10, 22))]
    st = loan_state(s, pays, status="active", penalty_pct=5, grace_days=3, today=date(2026, 12, 1))
    assert st.days_past_due == 11
    assert st.penalty == D("97.50")
    assert st.arrears == D("2047.50")
    assert st.outstanding == D("2047.50")
    assert st.instalments[0].status == "paid" and not st.instalments[0].late  # 2 days late, inside grace
    assert st.instalments[1].status == "late"


def test_allocation_splits_interest_proportionally():
    s = build_schedule(5000, 3, "flat", 15, "month", "monthly", date(2026, 10, 15))
    a = allocate(s, [PaymentIn("p1", D("2416.67"), date(2026, 11, 14))])
    assert a[0].interest == D("750.00")
    assert a[0].principal == D("1666.67")
    assert a[0].penalty == D("0.00")


def test_overpayment_goes_to_penalty_and_closes():
    s = build_schedule(2000, 1, "flat", 15, "month", "monthly", date(2026, 8, 1))
    st = loan_state(s, [PaymentIn("p", D("2300"), date(2026, 8, 30))], status="active", penalty_pct=5, grace_days=3, today=date(2026, 12, 1))
    assert st.outstanding == D("0.00")
    assert st.days_past_due == 0


def test_risk_bands():
    s = build_schedule(3000, 2, "flat", 15, "month", "monthly", date(2026, 9, 20))
    st = loan_state(s, [PaymentIn("p1", D("1950"), date(2026, 10, 22))], status="active", penalty_pct=5, grace_days=3, today=date(2026, 12, 1))
    r = borrower_risk([("active", st)], date(2026, 12, 1))
    assert r.band == "High"
    assert r.factors[0].text.startswith("Paid 1 of 2")
    assert borrower_risk([], date(2026, 12, 1)).band == "New"
