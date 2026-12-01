"""Dashboard, reports and CSV export. Every figure is computed by the loan engine."""
import csv
import io
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse

from ..deps import Ctx, get_ctx
from ..services import Portfolio, add_month, f, period_range, today
from .loans import loan_row

router = APIRouter(tags=["insights"])


def _flows_out(d: dict) -> dict:
    return {k: (f(v) if not isinstance(v, int) else v) for k, v in d.items()}


def _months(n: Optional[int], ytd: bool) -> list[date]:
    first = today().replace(day=1)
    if ytd:
        return [date(first.year, m, 1) for m in range(1, first.month + 1)]
    n = n or 6
    return [add_month(first, i - n + 1) for i in range(n)]


@router.get("/dashboard")
def dashboard(period: str = "month", chart: str = "6", ctx: Ctx = Depends(get_ctx)):
    pf = Portfolio(ctx.db, ctx.org)
    t = pf.on
    r = period_range(period)
    cur = pf.flows(r["start"], r["end"])
    prev = pf.flows(r["prev_start"], r["prev_end"]) if r["prev_start"] else None
    summ = pf.summary()
    ytd = chart == "ytd"
    months = _months(None if ytd else int(chart), ytd)
    n = len(months)
    prev_months = [date(m.year - 1, m.month, 1) for m in months] if ytd else [add_month(months[0], i - n) for i in range(n)]
    week = pf.expected(t, t + timedelta(days=6))
    due_today = [x for x in week if x["due"] == t]
    warnings = pf.warnings()
    warn_ids = {w["view"].loan.id for w in warnings}
    last_rem = pf.last_reminders()
    late = pf.late()
    received_yesterday = pf.flows(t - timedelta(days=1), t - timedelta(days=1))

    def item(v, line, amount, amount_note, action=None, tag=None):
        return dict(loan_id=v.loan.id, borrower=v.loan.borrower.name, line=line, amount=f(amount), amount_note=amount_note, action=action, tag=tag)

    attention = dict(
        overdue=[item(v, f"{v.state.days_past_due} days late · {v.loan.reference}", v.state.arrears, "overdue", "remind", dict(days_late=v.state.days_past_due)) for v in late],
        approvals=[dict(loan_id=l.id, borrower=l.borrower.name, line=f"{l.product_name} · applied {l.applied_on:%d %b}", amount=f(l.principal),
                        amount_note="to approve" if l.status == "pending" else "to pay out", action="review" if l.status == "pending" else "disburse",
                        tag=dict(risk=pf.risk(l.borrower_id).band)) for l in sorted([l for l in pf.loans if l.status in ("pending", "approved")], key=lambda l: l.created_at)],
        upcoming=[item(pf.by_id[x["loan"].id], ("Due today" if x["due"] == t else f"Due {x['due']:%d %b}") + f" · {x['loan'].reference}", x["amount"],
                       "may miss" if x["loan"].id in warn_ids else "", "remind", dict(warning=x["loan"].id in warn_ids))
                  for x in week if pf.by_id[x["loan"].id].state.days_past_due == 0],
        followup=[item(v, (f"Last reminded {last_rem[v.loan.id]:%d %b}" if v.loan.id in last_rem else "Never reminded") + f" · {v.state.days_past_due} days late",
                       v.state.arrears, "overdue", "remind") for v in late if v.loan.id not in last_rem or (t - last_rem[v.loan.id]).days > 7]
        + [item(w["view"], w["reasons"][0], w["view"].state.next_amount or 0, f"due {w['view'].state.next_due:%d %b}", "remind", dict(warning=True))
           for w in warnings if w["view"].loan.id not in last_rem or (t - last_rem[w["view"].loan.id]).days > 3],
    )
    return dict(
        today=t.isoformat(), organization=ctx.org.name, currency=ctx.org.currency,
        period=dict(key=period, label=r["label"], start=r["start"].isoformat(), end=r["end"].isoformat()),
        flows=_flows_out(cur), previous=_flows_out(prev) if prev else None,
        summary={k: (f(v) if hasattr(v, "quantize") else v) for k, v in summ.items()},
        briefing=dict(
            due_today=dict(count=len(due_today), amount=f(sum(x["amount"] for x in due_today)), names=[x["loan"].borrower.name for x in due_today]),
            expected_week=dict(count=len(week), amount=f(sum(x["amount"] for x in week))),
            overdue=dict(count=len(late), amount=f(sum(v.state.arrears for v in late))),
            received_yesterday=dict(count=received_yesterday["payments"], amount=f(received_yesterday["collected"])),
            pending=summ["pending"], approved=summ["approved"], warnings=len(warnings),
        ),
        chart=dict(range=chart, months=pf.monthly(months), previous=pf.monthly(prev_months)),
        attention=attention,
        buckets=pf.buckets(),
        warnings=[dict(loan_id=w["view"].loan.id, borrower=w["view"].loan.borrower.name, phone=w["view"].loan.borrower.phone,
                       reference=w["view"].loan.reference, due=w["view"].state.next_due.isoformat(), amount=f(w["view"].state.next_amount or 0),
                       days=w["days"], reasons=w["reasons"]) for w in warnings],
    )


@router.get("/arrears")
def arrears(ctx: Ctx = Depends(get_ctx)):
    pf = Portfolio(ctx.db, ctx.org)
    t = pf.on
    last_rem = pf.last_reminders()
    rows = []
    for v in pf.late():
        row = loan_row(v)
        row["last_reminder"] = last_rem.get(v.loan.id).isoformat() if v.loan.id in last_rem else None
        row["risk"] = pf.risk(v.loan.borrower_id).band
        rows.append(row)
    soon = []
    for x in pf.expected(t, t + timedelta(days=7)):
        v = pf.by_id[x["loan"].id]
        if v.state.days_past_due == 0:
            row = loan_row(v)
            row.update(due=x["due"].isoformat(), amount=f(x["amount"]), last_reminder=last_rem.get(v.loan.id).isoformat() if v.loan.id in last_rem else None)
            soon.append(row)
    return dict(late=rows, upcoming=soon, warnings=[dict(loan_id=w["view"].loan.id, borrower=w["view"].loan.borrower.name, phone=w["view"].loan.borrower.phone,
                reference=w["view"].loan.reference, due=w["view"].state.next_due.isoformat(), amount=f(w["view"].state.next_amount or 0), days=w["days"],
                reasons=w["reasons"]) for w in pf.warnings()], penalty_pct=float(ctx.org.penalty_pct), grace_days=ctx.org.grace_days)


def _report(ctx: Ctx, period: str, start: Optional[date], end: Optional[date]) -> dict:
    pf = Portfolio(ctx.db, ctx.org)
    r = period_range(period, start, end)
    if period == "all":
        firsts = [v.loan.disbursed_on for v in pf.live if v.loan.disbursed_on]
        r["start"] = min(firsts) if firsts else pf.on
    cur = pf.flows(r["start"], r["end"])
    prev = pf.flows(r["prev_start"], r["prev_end"]) if r["prev_start"] else None
    months, m = [], r["start"].replace(day=1)
    while m <= r["end"] and len(months) < 60:
        months.append(m)
        m = add_month(m, 1)
    methods: dict[str, list] = {}
    for v in pf.live:
        for p in v.loan.payments:
            if r["start"] <= p.paid_on <= r["end"]:
                e = methods.setdefault(p.method or "Other", [0, 0])
                e[0] += 1
                e[1] += p.amount
    income = cur["interest_earned"] + cur["penalties_collected"] + cur["fees_charged"]
    summ = pf.summary()
    return dict(
        period=dict(key=period, label=r["label"], start=r["start"].isoformat(), end=r["end"].isoformat()),
        currency=ctx.org.currency, organization=ctx.org.name,
        flows=_flows_out(cur), previous=_flows_out(prev) if prev else None, total_income=f(income),
        net_cash_flow=f(cur["collected"] - cur["cash_paid_out"]),
        months=pf.monthly(months), products=pf.products(r["start"], r["end"]),
        methods=sorted([dict(method=k, payments=a, amount=f(b)) for k, (a, b) in methods.items()], key=lambda x: -x["amount"]),
        new_applications=sum(1 for l in pf.loans if r["start"] <= l.applied_on <= r["end"]),
        closed=sum(1 for l in pf.loans if l.closed_on and r["start"] <= l.closed_on <= r["end"]),
        overdue=[dict(**loan_row(v), risk=pf.risk(v.loan.borrower_id).band) for v in pf.late()],
        largest=[loan_row(v) for v in sorted(pf.active, key=lambda v: -v.state.outstanding)[:10]],
        summary={k: (f(v) if hasattr(v, "quantize") else v) for k, v in summ.items()},
    )


@router.get("/reports")
def report(period: str = "month", start: Optional[date] = Query(None), end: Optional[date] = Query(None), ctx: Ctx = Depends(get_ctx)):
    return _report(ctx, period, start, end)


@router.get("/reports.csv")
def report_csv(period: str = "month", start: Optional[date] = Query(None), end: Optional[date] = Query(None), ctx: Ctx = Depends(get_ctx)):
    d = _report(ctx, period, start, end)
    buf = io.StringIO()
    w = csv.writer(buf)
    fl = d["flows"]
    w.writerows([
        [f"{d['organization']} - Lendina report"], ["Period", d["period"]["start"], d["period"]["end"]], ["Currency", d["currency"]], [],
        ["Income"], ["Interest earned", fl["interest_earned"]], ["Penalties collected", fl["penalties_collected"]], ["Fees charged", fl["fees_charged"]], ["Total income", d["total_income"]], [],
        ["Cash flow"], ["Cash paid out", fl["cash_paid_out"]], ["Repayments collected", fl["collected"]], ["Principal recovered", fl["principal_repaid"]], ["Net cash flow", d["net_cash_flow"]], [],
        ["Monthly breakdown"], ["Month", "Loans paid out", "Paid out", "Collected", "Principal", "Interest", "Penalties", "Fees"],
        *[[m["month"], m["loans"], m["paid_out"], m["collected"], m["principal"], m["interest"], m["penalty"], m["fees"]] for m in d["months"]], [],
        ["Loan products"], ["Product", "Active loans", "Paid out", "Collected", "Interest", "Outstanding today", "Late today", "PAR30 %"],
        *[[p["name"], p["active"], p["paid_out"], p["collected"], p["interest"], p["outstanding"], p["late"], p["par30"]] for p in d["products"]], [],
        ["Collections by method"], ["Method", "Payments", "Amount"], *[[m["method"], m["payments"], m["amount"]] for m in d["methods"]], [],
        ["Overdue (today)"], ["Borrower", "Phone", "Loan", "Days late", "Overdue", "Balance"],
        *[[o["borrower"]["name"], o["borrower"]["phone"] or "", o["reference"], o["days_late"], o["overdue"], o["balance"]] for o in d["overdue"]],
    ])
    name = f"lendina-report-{d['period']['start']}-to-{d['period']['end']}.csv"
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}"'})
