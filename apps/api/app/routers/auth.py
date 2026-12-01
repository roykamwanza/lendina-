from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import Ctx, get_ctx
from ..models import Membership, Organization, User
from ..schemas import LoginIn, PasswordIn, SignupIn
from ..security import create_token, hash_password, verify_password
from ..services import audit

router = APIRouter(prefix="/auth", tags=["auth"])


def session_payload(user: User, org: Organization, role: str) -> dict:
    return {
        "token": create_token(user.id, org.id),
        "user": {"id": user.id, "name": user.name, "email": user.email, "must_change_password": user.must_change_password},
        "organization": {"id": org.id, "name": org.name, "currency": org.currency},
        "role": role,
    }


@router.post("/signup", status_code=201)
def signup(body: SignupIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists. Sign in instead.")
    org = Organization(name=body.organization_name.strip(), currency=body.currency.upper(), country_code=body.country_code)
    user = User(email=email, name=body.name.strip(), password_hash=hash_password(body.password))
    db.add_all([org, user])
    db.flush()
    db.add(Membership(organization_id=org.id, user_id=user.id, role="admin"))
    audit(db, org.id, user.id, "organization.created", "organization", org.id)
    db.commit()
    return session_payload(user, org, "admin")


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(func.lower(User.email) == body.email.lower()))
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is incorrect.")
    m = db.scalar(select(Membership).where(Membership.user_id == user.id).order_by(Membership.created_at))
    if not m:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account isn't part of any lending business.")
    return session_payload(user, db.get(Organization, m.organization_id), m.role)


@router.get("/me")
def me(ctx: Ctx = Depends(get_ctx)):
    return {
        "user": {"id": ctx.user.id, "name": ctx.user.name, "email": ctx.user.email, "must_change_password": ctx.user.must_change_password},
        "organization": {"id": ctx.org.id, "name": ctx.org.name, "currency": ctx.org.currency},
        "role": ctx.role,
    }


@router.post("/password")
def change_password(body: PasswordIn, ctx: Ctx = Depends(get_ctx)):
    if not verify_password(body.current_password, ctx.user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is incorrect.")
    ctx.user.password_hash = hash_password(body.new_password)
    ctx.user.must_change_password = False
    audit(ctx.db, ctx.org.id, ctx.user.id, "user.password_changed", "user", ctx.user.id)
    ctx.db.commit()
    return {"ok": True}
