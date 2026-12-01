"""Business logic on top of the loan engine: portfolio figures, warnings, references, audit."""
from __future__ import annotations

import secrets
from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .engine.loan_engine import (
    LIVE_STATUSES, ZERO, Instalment, LoanState, PaymentIn, borrower_risk, build_schedule, loan_state, money,
)
from .models import AuditLog, Borrower, Loan, LoanInstalment, Organization, PaymentAllocation, Reminder


def today() -> date:
    return date.today()


def f(x) -> float:
    """Money for JSON output (display only; all maths stays in Decimal)."""
    return float(money(x or 0))


def fmt_money(org: Organization, x) -> str:
    return f"{org.currency} {money(x):,.2f}"


def schedule_for(loan: Loan) -> list[Instalment]:
    if loan.instalments:
        return [Instalment(i.number, i.due_on, i.principal_due, i.interest_due) for i in loan.instalments]
    # Not paid out yet: show the planned schedule as if paid out on the application date.
    return build_schedule(loan.principal, loan.term, loan.method, loan.rate, loan.rate_period, loan.frequency, loan.applied_on)


def state_for(loan: Loan, org: Organization, on: Optional[date] = None) -> LoanState:
    pays = [PaymentIn(p.id, p.amount, p.paid_on, p.seq) for p in loan.payments if p.reversed_at is None]
    return loan_state(schedule_for(loan), pays, status=loan.status, penalty_pct=org.penalty_pct,
                      grace_days=org.grace_days, today=on or today())


def fee(loan: Loan) -> Decimal:
    return money(loan.principal * loan.fee_pct / 100)


def write_schedule(db: Session, loan: Loan) -> None:
    db.execute(delete(LoanInstalment).where(LoanInstalment.loan_id == loan.id))
    for i in build_schedule(loan.principal, loan.term, loan.method, loan.rate, loan.rate_period, loan.frequency, loan.disbursed_on):
        db.add(LoanInstalment(organization_id=loan.organization_id, loan_id=loan.id, number=i.number,
                              due_on=i.due, principal_due=i.principal, interest_due=i.interest))


def rewrite_allocations(db: Session, loan: Loan, org: Organization) -> LoanState:
    db.flush()
    db.expire(loan, ["payments", "instalments"])
    st = state_for(loan, org)
    db.execute(delete(PaymentAllocation).where(PaymentAllocation.loan_id == loan.id))
    by_id = {p.id: p for p in loan.payments}
    for a in st.allocations:
        db.add(PaymentAllocation(organization_id=loan.organization_id, loan_id=loan.id, payment_id=a.payment_id,
                                 paid_on=by_id[a.payment_id].paid_on, principal=a.principal, interest=a.interest, penalty=a.penalty))
    return st


def new_reference(db: Session, org_id: str) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    stamp = today().strftime("%y%m%d")
    while True:
        ref = f"LN-{stamp}-" + "".join(secrets.choice(alphabet) for _ in range(4))
        if not db.scalar(select(Loan.id).where(Loan.organization_id == org_id, Loan.reference == ref)):
            return ref


def audit(db: Session, org_id: str, actor_id: Optional[str], action: str, entity: str, entity_id: Optional[str], **details) -> None:
    db.add(AuditLog(organization_id=org_id, actor_id=actor_id, action=action, entity=entity, entity_id=entity_id,
                    details={k: (str(v) if isinstance(v, (Decimal, date)) else v) for k, v in details.items()} or None))


def month_end(d: date) -> date:
    return date(d.year, d.month, monthrange(d.year, d.month)[1])


def add_month(d: date, n: int) -> date:
    y, m = divmod(d.month - 1 + n, 12)
    return date(d.year + y, m + 1, 1)


def period_range(key: str, start: Optional[date] = None, end: Optional[date] = None) -> dict:
    t = today()
    first = t.replace(day=1)
    if key == "last":
        a = add_month(first, -1)
        return dict(start=a, end=month_end(a), prev_start=add_month(first, -2), prev_end=month_end(add_month(first, -2)), label="Last month")
    if key == "3m":
        a = t - timedelta(days=89)
        return dict(start=a, end=t, prev_start=a - timedelta(days=90), prev_end=a - timedelta(days=1), label="Last 3 months")
    if key == "ytd":
        a = date(t.year, 1, 1)
        return dict(start=a, end=t, prev_start=date(t.year - 1, 1, 1), prev_end=_same_day(t, t.year - 1), label="This year")
    if key == "lastyear":
        return dict(start=date(t.year - 1, 1, 1), end=date(t.year - 1, 12, 31), prev_start=date(t.year - 2, 1, 1), prev_end=date(t.year - 2, 12, 31), label="Last year")
    if key == "all":
        return dict(start=date(2000, 1, 1), end=t, prev_start=None, prev_end=None, label="All time")
    if key == "custom" and start and end:
        if start > end:
            start, end = end, start
        n = (end - start).days + 1
        return dict(start=start, end=end, prev_start=start - timedelta(days=n), prev_end=start - timedelta(days=1), label=f"{start:%d %b %Y} – {end:%d %b %Y}")
    prev = add_month(first, -1)
    return dict(start=first, end=t, prev_start=prev, prev_end=min(month_end(prev), prev.replace(day=min(t.day, month_end(prev).day))), label="This month")


def _same_day(d: date, year: int) -> date:
    return date(year, d.month, min(d.day, monthrange(year, d.month)[1]))


@dataclass
class LoanView:
    loan: Loan
    state: LoanState


class Portfolio:
    """Every loan of one lender, with engine state computed once per request."""

    def __init__(self, db: Session, org: Organization, on: Optional[date] = None):
        self.db, self.org, self.on = db, org, on or today()
        self.loans: list[Loan] = list(db.scalars(select(Loan).where(Loan.organization_id == org.id)).unique())
        self.views = [LoanView(l, state_for(l, org, self.on)) for l in self.loans]
        self.by_id = {v.loan.id: v for v in self.views}
        self._splits = None
        self._risk: dict[str, object] = {}

    # ---- basic sets
    @property
    def active(self) -> list[LoanView]:
        return [v for v in self.views if v.loan.status == "active"]

    @property
    def live(self) -> list[LoanView]:
        return [v for v in self.views if v.loan.status in LIVE_STATUSES]

    def late(self) -> list[LoanView]:
        return sorted([v for v in self.active if v.state.days_past_due > 0], key=lambda v: -v.state.days_past_due)

    # ---- money flows
    def splits(self) -> list[tuple[Loan, date, Decimal, Decimal, Decimal, Decimal]]:
        """(loan, paid_on, amount, principal, interest, penalty) for every payment."""
        if self._splits is None:
            out = []
            for v in self.live:
                pays = {p.id: p for p in v.loan.payments}
                for a in v.state.allocations:
                    p = pays[a.payment_id]
                    out.append((v.loan, p.paid_on, p.amount, a.principal, a.interest, a.penalty))
            self._splits = out
        return self._splits

    def flows(self, start: date, end: date) -> dict:
        sp = [s for s in self.splits() if start <= s[1] <= end]
        paid_out = [v.loan for v in self.live if v.loan.disbursed_on and start <= v.loan.disbursed_on <= end]
        return dict(
            collected=money(sum((s[2] for s in sp), ZERO)), principal_repaid=money(sum((s[3] for s in sp), ZERO)),
            interest_earned=money(sum((s[4] for s in sp), ZERO)), penalties_collected=money(sum((s[5] for s in sp), ZERO)),
            payments=len(sp), paid_out=money(sum((l.principal for l in paid_out), ZERO)), loans_paid_out=len(paid_out),
            fees_charged=money(sum((fee(l) for l in paid_out), ZERO)),
            cash_paid_out=money(sum((l.principal - fee(l) for l in paid_out), ZERO)),
        )

    def monthly(self, months: list[date]) -> list[dict]:
        rows = {m: dict(month=m.isoformat()[:7], paid_out=ZERO, loans=0, fees=ZERO, collected=ZERO, payments=0, principal=ZERO, interest=ZERO, penalty=ZERO) for m in months}
        for loan, d, amt, pr, it, pen in self.splits():
            r = rows.get(d.replace(day=1))
            if r:
                r["collected"] += amt; r["payments"] += 1; r["principal"] += pr; r["interest"] += it; r["penalty"] += pen
        for v in self.live:
            if v.loan.disbursed_on and (r := rows.get(v.loan.disbursed_on.replace(day=1))):
                r["paid_out"] += v.loan.principal; r["loans"] += 1; r["fees"] += fee(v.loan)
        return [{k: (f(x) if isinstance(x, Decimal) else x) for k, x in r.items()} for r in rows.values()]

    def expected(self, start: date, end: date) -> list[dict]:
        items = []
        for v in self.active:
            for i in v.state.instalments:
                if start <= i.due <= end and i.paid_amount < i.total - Decimal("0.005"):
                    items.append(dict(loan=v.loan, due=i.due, amount=money(i.total - i.paid_amount)))
        return sorted(items, key=lambda x: x["due"])

    # ---- snapshot
    def summary(self) -> dict:
        act, late = self.active, self.late()
        prin = money(sum((v.state.principal_outstanding for v in act), ZERO))
        p30 = money(sum((v.state.principal_outstanding for v in act if v.state.days_past_due > 30), ZERO))
        cash_out = money(sum((v.loan.principal - fee(v.loan) for v in self.live if v.loan.disbursed_on), ZERO))
        collected = money(sum((s[2] for s in self.splits()), ZERO))
        cap = money(self.org.lending_capital or 0)
        return dict(
            active_loans=len(act), principal_outstanding=prin, total_to_collect=money(sum((v.state.outstanding for v in act), ZERO)),
            overdue=money(sum((v.state.arrears for v in late), ZERO)), late_loans=len(late),
            par30=float(round(p30 / prin * 100, 1)) if prin else 0.0,
            lending_capital=cap, available_to_lend=money(cap + collected - cash_out) if cap else None,
            pending=sum(1 for l in self.loans if l.status == "pending"), approved=sum(1 for l in self.loans if l.status == "approved"),
        )

    def buckets(self) -> list[dict]:
        spec = [("Current", 0, 0), ("1–30 days late", 1, 30), ("31–60 days late", 31, 60), ("61–90 days late", 61, 90), ("Over 90 days late", 91, 10 ** 9)]
        out = []
        for name, lo, hi in spec:
            g = [v for v in self.active if lo <= v.state.days_past_due <= hi]
            out.append(dict(name=name, loans=len(g), principal=f(sum((v.state.principal_outstanding for v in g), ZERO))))
        return out

    # ---- risk
    def risk(self, borrower_id: str):
        if borrower_id not in self._risk:
            mine = [(v.loan.status, v.state) for v in self.live if v.loan.borrower_id == borrower_id]
            self._risk[borrower_id] = borrower_risk(mine, self.on, lambda d: fmt_money(self.org, d))
        return self._risk[borrower_id]

    def warnings(self) -> list[dict]:
        """Loans not late yet but likely to miss the next payment (due within 7 days)."""
        out = []
        horizon = self.on + timedelta(days=7)
        for v in self.active:
            st = v.state
            if st.days_past_due > 0 or not st.next_due or st.next_due > horizon:
                continue
            days = (st.next_due - self.on).days
            why = []
            paid = [i for i in st.instalments if i.paid_on]
            if paid and paid[-1].late and days <= 3:
                why.append(f"Paid the last instalment {(paid[-1].paid_on - paid[-1].due).days} days late")
            cur = next((i for i in st.instalments if i.due == st.next_due), None)
            if cur and cur.paid_amount > 0:
                why.append("Has only part-paid this instalment")
            others = [o for o in self.active if o.loan.id != v.loan.id and o.loan.borrower_id == v.loan.borrower_id]
            if any(o.state.days_past_due > 0 for o in others):
                why.append("Is late on another loan")
            elif others:
                why.append(f"Has {len(others) + 1} active loans at once")
            r = self.risk(v.loan.borrower_id)
            if r.instalments_due >= 3 and (r.on_time_rate or 1) < 0.7:
                why.append(f"Pays on time only {round((r.on_time_rate or 0) * 100)}% of the time")
            if why:
                out.append(dict(view=v, days=days, reasons=why))
        return sorted(out, key=lambda x: x["days"])

    def last_reminders(self) -> dict[str, date]:
        rows = self.db.execute(select(Reminder.loan_id, Reminder.created_at).where(Reminder.organization_id == self.org.id)).all()
        last: dict[str, date] = {}
        for loan_id, at in rows:
            d = at.date()
            if loan_id not in last or d > last[loan_id]:
                last[loan_id] = d
        return last

    def products(self, start: date, end: date) -> list[dict]:
        groups: dict[str, list[LoanView]] = defaultdict(list)
        for v in self.views:
            groups[v.loan.product_name].append(v)
        out = []
        for name, vs in groups.items():
            act = [v for v in vs if v.loan.status == "active"]
            ids = {v.loan.id for v in vs}
            sp = [s for s in self.splits() if s[0].id in ids and start <= s[1] <= end]
            prin = sum((v.state.principal_outstanding for v in act), ZERO)
            p30 = sum((v.state.principal_outstanding for v in act if v.state.days_past_due > 30), ZERO)
            out.append(dict(
                name=name, loans=len(vs), active=len(act),
                paid_out=f(sum((v.loan.principal for v in vs if v.loan.status in LIVE_STATUSES and v.loan.disbursed_on and start <= v.loan.disbursed_on <= end), ZERO)),
                collected=f(sum((s[2] for s in sp), ZERO)), interest=f(sum((s[4] for s in sp), ZERO)),
                outstanding=f(prin), late=sum(1 for v in act if v.state.days_past_due > 0),
                par30=float(round(p30 / prin * 100, 1)) if prin else 0.0,
            ))
        return sorted(out, key=lambda x: -x["outstanding"])
