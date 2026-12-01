"""Settings, staff, loan products and borrowers."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select

from ..deps import Ctx, get_ctx, require
from ..models import Borrower, Loan, LoanProduct, Membership, User
from ..schemas import BorrowerIn, ProductIn, SettingsIn, StaffIn, StaffUpdate
from ..security import hash_password
from ..services import Portfolio, audit, f

router = APIRouter(tags=["core"])


# ---------- settings
def settings_out(o):
    return dict(name=o.name, currency=o.currency, country_code=o.country_code, penalty_pct=float(o.penalty_pct),
                grace_days=o.grace_days, lending_capital=f(o.lending_capital),
                reminder_due_template=o.reminder_due_template, reminder_late_template=o.reminder_late_template)


@router.get("/settings")
def get_settings(ctx: Ctx = Depends(get_ctx)):
    return settings_out(ctx.org)


@router.put("/settings")
def put_settings(body: SettingsIn, ctx: Ctx = Depends(require("settings.write"))):
    for k, v in body.model_dump().items():
        setattr(ctx.org, k, v)
    audit(ctx.db, ctx.org.id, ctx.user.id, "settings.updated", "organization", ctx.org.id)
    ctx.db.commit()
    return settings_out(ctx.org)


# ---------- staff
def staff_out(m: Membership):
    return dict(id=m.id, user_id=m.user_id, name=m.user.name, email=m.user.email, role=m.role, active=m.user.is_active)


@router.get("/staff")
def list_staff(ctx: Ctx = Depends(get_ctx)):
    rows = ctx.db.scalars(select(Membership).where(Membership.organization_id == ctx.org.id).order_by(Membership.created_at)).unique()
    return [staff_out(m) for m in rows]


@router.post("/staff", status_code=201)
def add_staff(body: StaffIn, ctx: Ctx = Depends(require("staff.write"))):
    email = body.email.lower()
    user = ctx.db.scalar(select(User).where(func.lower(User.email) == email))
    if user:
        if ctx.db.scalar(select(Membership).where(Membership.user_id == user.id, Membership.organization_id == ctx.org.id)):
            raise HTTPException(status.HTTP_409_CONFLICT, "This person is already on your team.")
    else:
        user = User(email=email, name=body.name.strip(), password_hash=hash_password(body.temporary_password), must_change_password=True)
        ctx.db.add(user)
        ctx.db.flush()
    m = Membership(organization_id=ctx.org.id, user_id=user.id, role=body.role)
    ctx.db.add(m)
    audit(ctx.db, ctx.org.id, ctx.user.id, "staff.added", "user", user.id, role=body.role)
    ctx.db.commit()
    ctx.db.refresh(m)
    return staff_out(m)


def _membership(ctx: Ctx, mid: str) -> Membership:
    m = ctx.db.get(Membership, mid)
    if not m or m.organization_id != ctx.org.id:
        raise HTTPException(404, "Staff member not found.")
    return m


def _admins(ctx: Ctx) -> int:
    return ctx.db.scalar(select(func.count()).select_from(Membership).where(Membership.organization_id == ctx.org.id, Membership.role == "admin"))


@router.patch("/staff/{mid}")
def update_staff(mid: str, body: StaffUpdate, ctx: Ctx = Depends(require("staff.write"))):
    m = _membership(ctx, mid)
    if m.role == "admin" and body.role != "admin" and _admins(ctx) <= 1:
        raise HTTPException(400, "Keep at least one admin.")
    m.role = body.role
    audit(ctx.db, ctx.org.id, ctx.user.id, "staff.role_changed", "user", m.user_id, role=body.role)
    ctx.db.commit()
    return staff_out(m)


@router.delete("/staff/{mid}", status_code=204)
def remove_staff(mid: str, ctx: Ctx = Depends(require("staff.write"))):
    m = _membership(ctx, mid)
    if m.user_id == ctx.user.id:
        raise HTTPException(400, "You can't remove yourself.")
    if m.role == "admin" and _admins(ctx) <= 1:
        raise HTTPException(400, "Keep at least one admin.")
    audit(ctx.db, ctx.org.id, ctx.user.id, "staff.removed", "user", m.user_id)
    ctx.db.delete(m)
    ctx.db.commit()


# ---------- products
def product_out(p: LoanProduct):
    return dict(id=p.id, name=p.name, method=p.method, rate=float(p.rate), rate_period=p.rate_period, frequency=p.frequency,
                min_term=p.min_term, max_term=p.max_term, min_amount=f(p.min_amount),
                max_amount=f(p.max_amount) if p.max_amount is not None else None, fee_pct=float(p.fee_pct), is_active=p.is_active)


@router.get("/products")
def list_products(ctx: Ctx = Depends(get_ctx)):
    return [product_out(p) for p in ctx.db.scalars(select(LoanProduct).where(LoanProduct.organization_id == ctx.org.id).order_by(LoanProduct.name))]


def _check_product(body: ProductIn):
    if body.max_term and body.min_term > body.max_term:
        raise HTTPException(422, "Minimum instalments is above the maximum.")
    if body.max_amount and body.min_amount > body.max_amount:
        raise HTTPException(422, "Minimum amount is above the maximum.")
    if body.method == "reducing" and body.rate_period == "term":
        raise HTTPException(422, "Reducing-balance interest needs a monthly or yearly rate.")


@router.post("/products", status_code=201)
def create_product(body: ProductIn, ctx: Ctx = Depends(require("product.write"))):
    _check_product(body)
    p = LoanProduct(organization_id=ctx.org.id, **body.model_dump())
    ctx.db.add(p)
    ctx.db.flush()
    audit(ctx.db, ctx.org.id, ctx.user.id, "product.created", "product", p.id, name=p.name)
    ctx.db.commit()
    return product_out(p)


def _product(ctx: Ctx, pid: str) -> LoanProduct:
    p = ctx.db.get(LoanProduct, pid)
    if not p or p.organization_id != ctx.org.id:
        raise HTTPException(404, "Loan product not found.")
    return p


@router.put("/products/{pid}")
def update_product(pid: str, body: ProductIn, ctx: Ctx = Depends(require("product.write"))):
    _check_product(body)
    p = _product(ctx, pid)
    for k, v in body.model_dump().items():
        setattr(p, k, v)
    audit(ctx.db, ctx.org.id, ctx.user.id, "product.updated", "product", p.id)
    ctx.db.commit()
    return product_out(p)


# ---------- borrowers
def borrower_out(b: Borrower, pf: Portfolio | None = None):
    out = dict(id=b.id, name=b.name, phone=b.phone, id_number=b.id_number, employer=b.employer, address=b.address,
               next_of_kin=b.next_of_kin, notes=b.notes, consent=b.consent_at is not None, is_sample=b.is_sample)
    if pf:
        act = [v for v in pf.active if v.loan.borrower_id == b.id]
        r = pf.risk(b.id)
        out.update(active_loans=len(act), balance=f(sum(v.state.outstanding for v in act)),
                   days_late=max([v.state.days_past_due for v in act] or [0]),
                   risk=dict(band=r.band, score=r.score, factors=[dict(text=x.text, weight=x.weight) for x in r.factors]))
    return out


@router.get("/borrowers")
def list_borrowers(q: str | None = None, ctx: Ctx = Depends(get_ctx)):
    stmt = select(Borrower).where(Borrower.organization_id == ctx.org.id)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Borrower.name).like(like), func.lower(func.coalesce(Borrower.phone, "")).like(like), func.lower(func.coalesce(Borrower.id_number, "")).like(like)))
    pf = Portfolio(ctx.db, ctx.org)
    return [borrower_out(b, pf) for b in ctx.db.scalars(stmt.order_by(Borrower.name))]


def _borrower(ctx: Ctx, bid: str) -> Borrower:
    b = ctx.db.get(Borrower, bid)
    if not b or b.organization_id != ctx.org.id:
        raise HTTPException(404, "Borrower not found.")
    return b


@router.post("/borrowers", status_code=201)
def create_borrower(body: BorrowerIn, ctx: Ctx = Depends(require("borrower.write"))):
    data = body.model_dump(exclude={"consent"})
    b = Borrower(organization_id=ctx.org.id, created_by=ctx.user.id, consent_at=datetime.now(timezone.utc) if body.consent else None, **data)
    ctx.db.add(b)
    ctx.db.flush()
    audit(ctx.db, ctx.org.id, ctx.user.id, "borrower.created", "borrower", b.id)
    ctx.db.commit()
    return borrower_out(b)


@router.get("/borrowers/{bid}")
def get_borrower(bid: str, ctx: Ctx = Depends(get_ctx)):
    b = _borrower(ctx, bid)
    pf = Portfolio(ctx.db, ctx.org)
    from .loans import loan_row
    out = borrower_out(b, pf)
    vs = [v for v in pf.views if v.loan.borrower_id == b.id]
    out["loans"] = [loan_row(v) for v in sorted(vs, key=lambda v: v.loan.created_at, reverse=True)]
    out["total_repaid"] = f(sum(v.state.paid for v in vs if v.loan.status in ("active", "closed", "written_off")))
    return out


@router.put("/borrowers/{bid}")
def update_borrower(bid: str, body: BorrowerIn, ctx: Ctx = Depends(require("borrower.write"))):
    b = _borrower(ctx, bid)
    for k, v in body.model_dump(exclude={"consent"}).items():
        setattr(b, k, v)
    if body.consent and not b.consent_at:
        b.consent_at = datetime.now(timezone.utc)
    audit(ctx.db, ctx.org.id, ctx.user.id, "borrower.updated", "borrower", b.id)
    ctx.db.commit()
    return borrower_out(b)


@router.delete("/borrowers/{bid}", status_code=204)
def delete_borrower(bid: str, ctx: Ctx = Depends(require("borrower.delete"))):
    b = _borrower(ctx, bid)
    if ctx.db.scalar(select(Loan.id).where(Loan.borrower_id == b.id)):
        raise HTTPException(400, "This borrower has loans, so they can't be deleted.")
    audit(ctx.db, ctx.org.id, ctx.user.id, "borrower.deleted", "borrower", b.id, name=b.name)
    ctx.db.delete(b)
    ctx.db.commit()
