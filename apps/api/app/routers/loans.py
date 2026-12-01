"""Loans: applications, approval, pay-out, repayments, reversals, write-offs, quotes and reminders."""
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select

from ..deps import Ctx, get_ctx, require
from ..engine.loan_engine import build_schedule, money
from ..models import AuditLog, Borrower, Loan, LoanProduct, Payment, Reminder, User
from ..schemas import DisburseIn, LoanIn, PaymentCreate, QuoteIn, ReminderIn
from ..services import LoanView, Portfolio, audit, f, fee, fmt_money, new_reference, rewrite_allocations, state_for, today, write_schedule

router = APIRouter(tags=["loans"])

STATUS_LABEL = {"pending": "Awaiting approval", "approved": "Ready to pay out", "closed": "Closed", "rejected": "Rejected", "written_off": "Written off"}


def status_label(v: LoanView) -> str:
    if v.loan.status == "active":
        d = v.state.days_past_due
        if d:
            return f"{d} day{'s' if d != 1 else ''} late"
        return "Fully paid" if v.state.outstanding <= 0 else "Current"
    return STATUS_LABEL.get(v.loan.status, v.loan.status)


def loan_row(v: LoanView) -> dict:
    l, s = v.loan, v.state
    live = l.status in ("active", "closed", "written_off")
    return dict(
        id=l.id, reference=l.reference, status=l.status, status_label=status_label(v),
        borrower=dict(id=l.borrower.id, name=l.borrower.name, phone=l.borrower.phone),
        product_name=l.product_name, principal=f(l.principal), term=l.term, frequency=l.frequency,
        balance=f(s.outstanding) if live else None, overdue=f(s.arrears), days_late=s.days_past_due,
        next_due=s.next_due.isoformat() if l.status == "active" and s.next_due else None,
        next_amount=f(s.next_amount) if l.status == "active" and s.next_amount is not None else None,
        applied_on=l.applied_on.isoformat(), is_sample=l.is_sample,
    )


def _loan(ctx: Ctx, lid: str) -> Loan:
    l = ctx.db.get(Loan, lid)
    if not l or l.organization_id != ctx.org.id:
        raise HTTPException(404, "Loan not found.")
    return l


def _product(ctx: Ctx, pid: str) -> LoanProduct:
    p = ctx.db.get(LoanProduct, pid)
    if not p or p.organization_id != ctx.org.id:
        raise HTTPException(404, "Loan product not found.")
    return p


def check_limits(p: LoanProduct, principal: Decimal, term: int) -> str | None:
    if p.min_amount and principal < p.min_amount:
        return f"{p.name} starts at {p.min_amount:,.0f}."
    if p.max_amount and principal > p.max_amount:
        return f"{p.name} goes up to {p.max_amount:,.0f}."
    if p.min_term and term < p.min_term:
        return f"{p.name} needs at least {p.min_term} instalments."
    if p.max_term and term > p.max_term:
        return f"{p.name} allows at most {p.max_term} instalments."
    return None


@router.get("/loans")
def list_loans(status: str | None = None, q: str | None = None, ctx: Ctx = Depends(get_ctx)):
    pf = Portfolio(ctx.db, ctx.org)
    vs = pf.views
    if status == "late":
        vs = [v for v in vs if v.loan.status == "active" and v.state.days_past_due > 0]
    elif status == "other":
        vs = [v for v in vs if v.loan.status in ("rejected", "written_off")]
    elif status and status != "all":
        vs = [v for v in vs if v.loan.status == status]
    if q:
        ql = q.lower()
        vs = [v for v in vs if ql in f"{v.loan.reference} {v.loan.borrower.name} {v.loan.borrower.phone or ''}".lower()]
    counts = {k: 0 for k in ("all", "pending", "approved", "active", "late", "closed", "other")}
    for v in pf.views:
        counts["all"] += 1
        s = v.loan.status
        if s in counts:
            counts[s] += 1
        if s in ("rejected", "written_off"):
            counts["other"] += 1
        if s == "active" and v.state.days_past_due > 0:
            counts["late"] += 1
    return dict(loans=[loan_row(v) for v in sorted(vs, key=lambda v: v.loan.created_at, reverse=True)], counts=counts)


@router.post("/loans", status_code=201)
def apply(body: LoanIn, ctx: Ctx = Depends(require("loan.apply"))):
    b = ctx.db.get(Borrower, body.borrower_id)
    if not b or b.organization_id != ctx.org.id:
        raise HTTPException(404, "Borrower not found.")
    p = _product(ctx, body.product_id)
    if not p.is_active:
        raise HTTPException(400, "This product is no longer offered.")
    if err := check_limits(p, body.principal, body.term):
        raise HTTPException(422, err)
    l = Loan(organization_id=ctx.org.id, reference=new_reference(ctx.db, ctx.org.id), borrower_id=b.id, product_id=p.id,
             product_name=p.name, method=p.method, rate=p.rate, rate_period=p.rate_period, frequency=p.frequency, fee_pct=p.fee_pct,
             principal=money(body.principal), term=body.term, purpose=body.purpose, status="pending", applied_on=today(), applied_by=ctx.user.id)
    ctx.db.add(l)
    ctx.db.flush()
    audit(ctx.db, ctx.org.id, ctx.user.id, "loan.applied", "loan", l.id, principal=l.principal)
    ctx.db.commit()
    return {"id": l.id, "reference": l.reference}


@router.get("/loans/{lid}")
def get_loan(lid: str, ctx: Ctx = Depends(get_ctx)):
    l = _loan(ctx, lid)
    pf = Portfolio(ctx.db, ctx.org)
    v = pf.by_id[l.id]
    s = v.state
    names = {u.id: u.name for u in ctx.db.scalars(select(User).where(User.id.in_({x for x in [l.applied_by, l.approved_by, l.disbursed_by] + [p.recorded_by for p in l.payments] if x})))}
    allocs = {a.payment_id: a for a in s.allocations}
    rem = ctx.db.scalars(select(Reminder).where(Reminder.loan_id == l.id).order_by(Reminder.created_at.desc())).all()
    r = pf.risk(l.borrower_id)
    out = loan_row(v)
    out.update(
        method=l.method, rate=float(l.rate), rate_period=l.rate_period, fee_pct=float(l.fee_pct), fee=f(fee(l)),
        purpose=l.purpose, total=f(s.total), interest=f(s.interest), paid=f(s.paid), penalty=f(s.penalty),
        schedule=[dict(number=i.number, due=i.due.isoformat(), principal=f(i.principal), interest=f(i.interest), total=f(i.total),
                       paid=f(i.paid_amount), paid_on=i.paid_on.isoformat() if i.paid_on else None, penalty=f(i.penalty), status=i.status) for i in s.instalments],
        payments=[dict(id=p.id, amount=f(p.amount), paid_on=p.paid_on.isoformat(), method=p.method, reference=p.reference,
                       recorded_by=names.get(p.recorded_by), principal=f(allocs[p.id].principal), interest=f(allocs[p.id].interest),
                       penalty=f(allocs[p.id].penalty)) for p in sorted(l.payments, key=lambda p: (p.paid_on, p.seq), reverse=True)],
        history=[h for h in [
            dict(event="Applied", on=l.applied_on.isoformat(), by=names.get(l.applied_by)),
            l.approved_on and dict(event="Approved", on=l.approved_on.isoformat(), by=names.get(l.approved_by)),
            l.rejected_on and dict(event="Rejected", on=l.rejected_on.isoformat(), by=None),
            l.disbursed_on and dict(event=f"Paid out ({l.disburse_method or 'cash'})", on=l.disbursed_on.isoformat(), by=names.get(l.disbursed_by)),
            l.closed_on and dict(event="Closed", on=l.closed_on.isoformat(), by=None),
            l.written_off_on and dict(event="Written off", on=l.written_off_on.isoformat(), by=None),
            *[dict(event=f"Reminder by {x.channel}", on=x.created_at.date().isoformat(), by=None) for x in rem],
        ] if h],
        risk=dict(band=r.band, score=r.score, factors=[dict(text=x.text, weight=x.weight) for x in r.factors]),
        disbursed_on=l.disbursed_on.isoformat() if l.disbursed_on else None,
    )
    return out


def _status(l: Loan, *allowed: str):
    if l.status not in allowed:
        raise HTTPException(409, f"This loan is {l.status.replace('_', ' ')}, so that can't be done.")


@router.post("/loans/{lid}/approve")
def approve(lid: str, ctx: Ctx = Depends(require("loan.approve"))):
    l = _loan(ctx, lid)
    _status(l, "pending")
    l.status, l.approved_on, l.approved_by = "approved", today(), ctx.user.id
    audit(ctx.db, ctx.org.id, ctx.user.id, "loan.approved", "loan", l.id)
    ctx.db.commit()
    return {"ok": True}


@router.post("/loans/{lid}/reject")
def reject(lid: str, ctx: Ctx = Depends(require("loan.approve"))):
    l = _loan(ctx, lid)
    _status(l, "pending", "approved")
    l.status, l.rejected_on = "rejected", today()
    audit(ctx.db, ctx.org.id, ctx.user.id, "loan.rejected", "loan", l.id)
    ctx.db.commit()
    return {"ok": True}


@router.post("/loans/{lid}/disburse")
def disburse(lid: str, body: DisburseIn, ctx: Ctx = Depends(require("loan.disburse"))):
    l = _loan(ctx, lid)
    _status(l, "approved")
    if body.disbursed_on > today():
        raise HTTPException(422, "The pay-out date can't be in the future.")
    l.status, l.disbursed_on, l.disbursed_by = "active", body.disbursed_on, ctx.user.id
    l.disburse_method, l.disburse_reference = body.method, body.reference
    write_schedule(ctx.db, l)
    audit(ctx.db, ctx.org.id, ctx.user.id, "loan.disbursed", "loan", l.id, on=body.disbursed_on, amount=l.principal - fee(l))
    ctx.db.commit()
    return {"ok": True}


@router.post("/loans/{lid}/payments", status_code=201)
def record_payment(lid: str, body: PaymentCreate, ctx: Ctx = Depends(require("payment.record"))):
    l = _loan(ctx, lid)
    _status(l, "active", "written_off")
    if body.paid_on > today():
        raise HTTPException(422, "The payment date can't be in the future.")
    if l.disbursed_on and body.paid_on < l.disbursed_on:
        raise HTTPException(422, "The payment date is before the loan was paid out.")
    seq = (ctx.db.scalar(select(func.max(Payment.seq)).where(Payment.loan_id == l.id)) or 0) + 1
    p = Payment(organization_id=ctx.org.id, loan_id=l.id, amount=money(body.amount), paid_on=body.paid_on, method=body.method,
                reference=body.reference, recorded_by=ctx.user.id, seq=seq)
    ctx.db.add(p)
    ctx.db.flush()
    st = rewrite_allocations(ctx.db, l, ctx.org)
    closed = False
    if l.status == "active" and st.outstanding <= 0:
        l.status, l.closed_on, closed = "closed", body.paid_on, True
    audit(ctx.db, ctx.org.id, ctx.user.id, "payment.recorded", "loan", l.id, amount=p.amount, paid_on=p.paid_on, payment_id=p.id)
    ctx.db.commit()
    return {"id": p.id, "closed": closed, "balance": f(st.outstanding)}


@router.post("/payments/{pid}/reverse")
def reverse_payment(pid: str, ctx: Ctx = Depends(require("payment.reverse"))):
    p = ctx.db.get(Payment, pid)
    if not p or p.organization_id != ctx.org.id or p.reversed_at:
        raise HTTPException(404, "Payment not found.")
    p.reversed_at, p.reversed_by = datetime.now(timezone.utc), ctx.user.id
    l = ctx.db.get(Loan, p.loan_id)
    ctx.db.flush()
    ctx.db.expire(l, ["payments"])
    st = rewrite_allocations(ctx.db, l, ctx.org)
    if l.status == "closed" and st.outstanding > 0:
        l.status, l.closed_on = "active", None
    audit(ctx.db, ctx.org.id, ctx.user.id, "payment.reversed", "loan", l.id, amount=p.amount, payment_id=p.id)
    ctx.db.commit()
    return {"ok": True}


@router.post("/loans/{lid}/write-off")
def write_off(lid: str, ctx: Ctx = Depends(require("loan.write_off"))):
    l = _loan(ctx, lid)
    _status(l, "active")
    bal = state_for(l, ctx.org).outstanding
    l.status, l.written_off_on = "written_off", today()
    audit(ctx.db, ctx.org.id, ctx.user.id, "loan.written_off", "loan", l.id, balance=bal)
    ctx.db.commit()
    return {"ok": True}


@router.post("/loans/{lid}/close")
def close(lid: str, ctx: Ctx = Depends(require("loan.write_off"))):
    l = _loan(ctx, lid)
    _status(l, "active")
    if state_for(l, ctx.org).outstanding > 0:
        raise HTTPException(409, "This loan still has a balance. Record the payment or write it off.")
    l.status, l.closed_on = "closed", today()
    audit(ctx.db, ctx.org.id, ctx.user.id, "loan.closed", "loan", l.id)
    ctx.db.commit()
    return {"ok": True}


@router.delete("/loans/{lid}", status_code=204)
def delete_loan(lid: str, ctx: Ctx = Depends(require("loan.delete"))):
    l = _loan(ctx, lid)
    _status(l, "pending", "approved", "rejected")
    audit(ctx.db, ctx.org.id, ctx.user.id, "loan.deleted", "loan", l.id, reference=l.reference)
    ctx.db.delete(l)
    ctx.db.commit()


@router.post("/calc/quote")
def quote(body: QuoteIn, ctx: Ctx = Depends(get_ctx)):
    p = _product(ctx, body.product_id)
    start = body.start or today()
    s = build_schedule(body.principal, body.term, p.method, p.rate, p.rate_period, p.frequency, start)
    fe = money(body.principal * p.fee_pct / 100)
    return dict(
        product=p.name, principal=f(body.principal), term=body.term, frequency=p.frequency, warning=check_limits(p, body.principal, body.term),
        first_instalment=f(s[0].total), last_instalment=f(s[-1].total), total_interest=f(sum(i.interest for i in s)),
        total_repayable=f(sum(i.total for i in s)), fee=f(fe), borrower_receives=f(body.principal - fe),
        schedule=[dict(number=i.number, due=i.due.isoformat(), principal=f(i.principal), interest=f(i.interest), total=f(i.total)) for i in s],
    )


@router.get("/loans/{lid}/reminder")
def reminder_text(lid: str, ctx: Ctx = Depends(get_ctx)):
    l = _loan(ctx, lid)
    s = state_for(l, ctx.org)
    late = s.days_past_due > 0
    first = (l.borrower.name or "").split()[0] if l.borrower.name else "there"
    due = s.first_late_due if late else s.next_due
    vals = dict(name=first, amount=fmt_money(ctx.org, s.arrears if late else (s.next_amount or 0)),
                due=due.strftime("%d %b %Y") if due else "", days=str(s.days_past_due), balance=fmt_money(ctx.org, s.outstanding),
                loan=l.reference, org=ctx.org.name)
    tpl = ctx.org.reminder_late_template if late else ctx.org.reminder_due_template
    text = tpl
    for k, v in vals.items():
        text = text.replace("{" + k + "}", v)
    digits = "".join(c for c in (l.borrower.phone or "") if c.isdigit())
    cc = "".join(c for c in ctx.org.country_code if c.isdigit())
    if digits.startswith("00"):
        digits = digits[2:]
    elif digits.startswith("0") and cc:
        digits = cc + digits[1:]
    elif cc and 0 < len(digits) <= 9:
        digits = cc + digits
    return dict(text=text, phone=l.borrower.phone, phone_international=digits or None, kind="late" if late else "due")


@router.post("/loans/{lid}/reminders", status_code=201)
def log_reminder(lid: str, body: ReminderIn, ctx: Ctx = Depends(require("reminder.send"))):
    l = _loan(ctx, lid)
    r = Reminder(organization_id=ctx.org.id, loan_id=l.id, borrower_id=l.borrower_id, channel=body.channel, body=body.body, sent_by=ctx.user.id)
    ctx.db.add(r)
    ctx.db.commit()
    return {"id": r.id}


@router.get("/reminders")
def list_reminders(ctx: Ctx = Depends(get_ctx)):
    rows = ctx.db.execute(
        select(Reminder, Borrower.name, Loan.reference, User.name)
        .join(Borrower, Borrower.id == Reminder.borrower_id).join(Loan, Loan.id == Reminder.loan_id)
        .outerjoin(User, User.id == Reminder.sent_by)
        .where(Reminder.organization_id == ctx.org.id).order_by(Reminder.created_at.desc()).limit(300)
    ).all()
    return [dict(id=r.id, loan_id=r.loan_id, borrower=b, loan=ref, channel=r.channel, body=r.body, by=u, at=r.created_at.isoformat()) for r, b, ref, u in rows]


@router.get("/audit")
def audit_log(ctx: Ctx = Depends(require("audit.read"))):
    rows = ctx.db.execute(select(AuditLog, User.name).outerjoin(User, User.id == AuditLog.actor_id)
                          .where(AuditLog.organization_id == ctx.org.id).order_by(AuditLog.created_at.desc()).limit(500)).all()
    return [dict(at=a.created_at.isoformat(), by=n, action=a.action, entity=a.entity, entity_id=a.entity_id, details=a.details) for a, n in rows]
