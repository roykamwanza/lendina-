"""Lendina loan engine.

Pure functions, no database. Every money figure in Lendina comes from here.
All amounts are Decimal and rounded to 2 places with ROUND_HALF_UP.

Behaviour matches the Lendina prototype exactly, so figures agree across versions.
"""
from __future__ import annotations

import calendar
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Iterable, Optional, Sequence

ZERO = Decimal("0")
CENT = Decimal("0.01")
EPS = Decimal("0.005")

PERIODS_PER_YEAR = {"weekly": 52, "fortnightly": 26, "monthly": 12}
LIVE_STATUSES = ("active", "closed", "written_off")


def money(x) -> Decimal:
    """Round to cents, half up."""
    return Decimal(str(x)).quantize(CENT, rounding=ROUND_HALF_UP)


def add_months(d: date, n: int) -> date:
    y, m = divmod(d.month - 1 + n, 12)
    year, month = d.year + y, m + 1
    last = calendar.monthrange(year, month)[1]
    return date(year, month, min(d.day, last))


def due_date(start: date, freq: str, k: int) -> date:
    if freq == "monthly":
        return add_months(start, k)
    return start + timedelta(days=k * (7 if freq == "weekly" else 14))


def period_rate(rate_pct: Decimal, rate_per: str, freq: str, term: int) -> Decimal:
    """Interest rate per instalment period, as a fraction."""
    rate = Decimal(str(rate_pct)) / 100
    ppy = PERIODS_PER_YEAR.get(freq, 12)
    if rate_per == "year":
        return rate / ppy
    if rate_per == "month":
        return rate * 12 / ppy
    return rate / term  # 'term': flat rate for the whole loan


@dataclass(frozen=True)
class Instalment:
    number: int
    due: date
    principal: Decimal
    interest: Decimal

    @property
    def total(self) -> Decimal:
        return money(self.principal + self.interest)


def build_schedule(
    principal, term: int, method: str, rate_pct, rate_per: str, freq: str, start: date
) -> list[Instalment]:
    """Repayment schedule. First instalment falls one period after `start` (the pay-out date)."""
    n = max(1, int(term))
    p = Decimal(str(principal))
    r = period_rate(Decimal(str(rate_pct)), rate_per, freq, n)
    rows: list[Instalment] = []
    if method == "reducing" and r > 0:
        pmt = money(p * r / (1 - (1 + r) ** -n))
        bal = p
        for k in range(1, n + 1):
            it = money(bal * r)
            pr = money(bal) if k == n else money(pmt - it)
            bal = money(bal - pr)
            rows.append(Instalment(k, due_date(start, freq, k), pr, it))
    else:
        total_interest = p * Decimal(str(rate_pct)) / 100 if rate_per == "term" else p * r * n
        pa = ia = ZERO
        for k in range(1, n + 1):
            pr = money(p - pa) if k == n else money(p / n)
            it = money(total_interest - ia) if k == n else money(total_interest / n)
            pa, ia = money(pa + pr), money(ia + it)
            rows.append(Instalment(k, due_date(start, freq, k), pr, it))
    return rows


@dataclass
class PaymentIn:
    id: str
    amount: Decimal
    paid_on: date
    created_seq: int = 0


@dataclass
class InstalmentState:
    number: int
    due: date
    principal: Decimal
    interest: Decimal
    total: Decimal
    paid_amount: Decimal
    paid_on: Optional[date]
    penalty: Decimal
    late: bool
    status: str  # paid | part_paid | late | due_today | upcoming


@dataclass
class Allocation:
    payment_id: str
    principal: Decimal
    interest: Decimal
    penalty: Decimal


@dataclass
class LoanState:
    instalments: list[InstalmentState]
    total: Decimal
    interest: Decimal
    paid: Decimal
    penalty: Decimal
    penalty_paid: Decimal
    outstanding: Decimal
    arrears: Decimal
    days_past_due: int
    principal_outstanding: Decimal
    next_due: Optional[date]
    next_amount: Optional[Decimal]
    first_late_due: Optional[date]
    allocations: list[Allocation] = field(default_factory=list)


def loan_state(
    schedule: Sequence[Instalment],
    payments: Iterable[PaymentIn],
    *,
    status: str,
    penalty_pct,
    grace_days: int,
    today: date,
) -> LoanState:
    """Apply payments to the schedule in date order and work out balances, arrears and penalties.

    Payments pay instalments first, oldest first; anything beyond the schedule pays penalties.
    A penalty of `penalty_pct`% of an instalment is charged once when it is paid, or still unpaid,
    more than `grace_days` after its due date (unpaid ones only accrue while the loan is active).
    """
    pays = sorted(payments, key=lambda p: (p.paid_on, p.created_seq))
    total = money(sum((i.total for i in schedule), ZERO))
    interest = money(sum((i.interest for i in schedule), ZERO))
    paid = money(sum((Decimal(str(p.amount)) for p in pays), ZERO))
    to_inst = min(paid, total)
    pct = Decimal(str(penalty_pct)) / 100

    states: list[InstalmentState] = []
    cum = run = ZERO
    pi = 0
    due_before = penalty = prin_out = ZERO
    next_due = next_amount = first_late = None
    for ins in schedule:
        prev = cum
        cum = money(cum + ins.total)
        while pi < len(pays) and run < cum - EPS:
            run = money(run + Decimal(str(pays[pi].amount)))
            pi += 1
        paid_on = pays[pi - 1].paid_on if run >= cum - EPS and pi > 0 else None
        paid_amt = money(max(ZERO, min(ins.total, to_inst - prev)))
        full = paid_amt >= ins.total - EPS
        if paid_on is not None:
            late = (paid_on - ins.due).days > grace_days
        else:
            late = status == "active" and (today - ins.due).days > grace_days
        pen = money(ins.total * pct) if late else ZERO
        penalty = money(penalty + pen)
        if ins.due < today:
            due_before = money(due_before + ins.total)
        if not full and next_due is None:
            next_due, next_amount = ins.due, money(ins.total - paid_amt)
        if not full and ins.due < today and first_late is None:
            first_late = ins.due
        share = paid_amt / ins.total if ins.total else Decimal(1)
        prin_out += ins.principal * (1 - share)
        if full:
            st = "paid"
        elif paid_amt > 0:
            st = "part_paid"
        elif ins.due < today:
            st = "late"
        elif ins.due == today:
            st = "due_today"
        else:
            st = "upcoming"
        states.append(InstalmentState(ins.number, ins.due, ins.principal, ins.interest, ins.total, paid_amt, paid_on, pen, late, st))

    penalty_paid = money(min(penalty, max(ZERO, paid - total)))
    outstanding = money(max(ZERO, total + penalty - paid))
    arrears = money(max(ZERO, due_before - to_inst) + (penalty - penalty_paid))
    dpd = (today - first_late).days if first_late and status == "active" else 0
    if status not in ("active", "written_off"):
        arrears = ZERO
    return LoanState(
        instalments=states, total=total, interest=interest, paid=paid, penalty=penalty,
        penalty_paid=penalty_paid, outstanding=outstanding, arrears=arrears, days_past_due=dpd,
        principal_outstanding=money(prin_out), next_due=next_due, next_amount=next_amount,
        first_late_due=first_late, allocations=allocate(schedule, pays),
    )


def allocate(schedule: Sequence[Instalment], payments: Sequence[PaymentIn]) -> list[Allocation]:
    """Split each payment into principal, interest and penalty.

    Payments pay instalments oldest first; within an instalment, principal and interest are
    paid in proportion to that instalment's own split. Anything beyond the schedule is penalty.
    """
    remaining = [[i.principal, i.total] for i in schedule]
    idx = 0
    out: list[Allocation] = []
    for p in sorted(payments, key=lambda p: (p.paid_on, p.created_seq)):
        amt = Decimal(str(p.amount))
        pr = it = ZERO
        while amt > EPS and idx < len(remaining):
            r_p, r_t = remaining[idx]
            if r_t <= EPS:
                idx += 1
                continue
            take = min(amt, r_t)
            tp = money(r_p * take / r_t)
            pr += tp
            it += take - tp
            remaining[idx] = [money(r_p - tp), money(r_t - take)]
            amt = money(amt - take)
            if remaining[idx][1] <= EPS:
                idx += 1
        out.append(Allocation(p.id, money(pr), money(it), money(max(ZERO, amt))))
    return out


@dataclass
class RiskFactor:
    text: str
    weight: int


@dataclass
class Risk:
    band: str  # Low | Medium | High | New
    score: Optional[int]
    factors: list[RiskFactor]
    on_time_rate: Optional[float] = None
    instalments_due: int = 0


def borrower_risk(loans: Sequence[tuple[str, LoanState]], today: date, money_fmt=lambda d: f"{d:,.2f}") -> Risk:
    """Points-based, explainable risk from a borrower's repayment record with this lender.

    `loans` is a list of (status, LoanState) for the borrower's live loans.
    Higher score = riskier. Bands: Low < 35 <= Medium < 60 <= High.
    """
    rows = []
    cur_dpd = 0
    owed = ZERO
    written_off = closed = 0
    for status, st in loans:
        if status == "active":
            owed += st.outstanding
            cur_dpd = max(cur_dpd, st.days_past_due)
        if status == "written_off":
            written_off += 1
        if status == "closed":
            closed += 1
        for ins in st.instalments:
            if ins.due >= today:
                continue
            full = ins.paid_amount >= ins.total - EPS
            by = max(0, (ins.paid_on - ins.due).days) if ins.paid_on else (0 if full else (today - ins.due).days)
            rows.append((ins.due, by, ins.late))
    rows.sort()
    n = len(rows)
    if not n and not written_off:
        return Risk("New", None, [RiskFactor("No repayment history with you yet", 0)])
    on = sum(1 for r in rows if not r[2])
    rate = on / n if n else 1.0
    worst = max([r[1] for r in rows] or [0])
    f: list[RiskFactor] = []
    s = 20
    p_rate = round((1 - rate) * 40)
    s += p_rate
    f.append(RiskFactor(f"Paid {on} of {n} instalments on time ({round(rate * 100)}%)", p_rate if p_rate else -5))
    if p_rate == 0:
        s -= 5
    for limit, pts in ((60, 25), (30, 15), (7, 7)):
        if worst > limit:
            s += pts
            f.append(RiskFactor(f"Worst delay: {worst} days", pts))
            break
    if cur_dpd > 0:
        v = 25 if cur_dpd > 30 else 15
        s += v
        f.append(RiskFactor(f"Currently {cur_dpd} days late", v))
    if written_off:
        s += 40
        f.append(RiskFactor(f"{written_off} loan{'s' if written_off > 1 else ''} written off", 40))
    if closed:
        v = min(15, closed * 5)
        s -= v
        f.append(RiskFactor(f"{closed} loan{'s' if closed > 1 else ''} fully repaid", -v))
    if n >= 5:
        last, prev = rows[-3:], rows[:-3]
        avg = lambda a: sum(r[1] for r in a) / len(a)
        if avg(last) > avg(prev) + 3:
            s += 8
            f.append(RiskFactor("Recent payments are getting later", 8))
        elif avg(last) <= avg(prev) and all(not r[2] for r in last):
            s -= 4
            f.append(RiskFactor("Last 3 payments on time", -4))
    if owed > 0:
        f.append(RiskFactor(f"Owes {money_fmt(owed)} on active loans", 0))
    s = max(0, min(100, round(s)))
    band = "Low" if s < 35 else "Medium" if s < 60 else "High"
    return Risk(band, s, f, rate, n)
