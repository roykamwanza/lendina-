"""Request context: who is calling, for which lending business, with which role.

The organisation always comes from the signed token and is re-checked against the membership
table on every request, so one lender can never read or change another lender's records.
"""
from dataclasses import dataclass
from typing import Callable

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from .models import Membership, Organization, User
from .security import decode_token

bearer = HTTPBearer(auto_error=False)

# What each role may do. Admins may do everything.
PERMISSIONS = {
    "officer": {"borrower.write", "loan.apply", "reminder.send"},
    "cashier": {"loan.disburse", "payment.record", "reminder.send"},
}


@dataclass
class Ctx:
    db: Session
    user: User
    org: Organization
    role: str

    def can(self, perm: str) -> bool:
        return self.role == "admin" or perm in PERMISSIONS.get(self.role, set())

    def require(self, perm: str) -> None:
        if not self.can(perm):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role doesn't allow this.")


def get_ctx(creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> Ctx:
    if not creds:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in required.")
    try:
        claims = decode_token(creds.credentials)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session has expired. Sign in again.")
    m = db.scalar(select(Membership).where(Membership.user_id == claims["sub"], Membership.organization_id == claims["org"]))
    if not m or not m.user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "You no longer have access to this account.")
    org = db.get(Organization, m.organization_id)
    return Ctx(db=db, user=m.user, org=org, role=m.role)


def require(perm: str) -> Callable[[Ctx], Ctx]:
    def dep(ctx: Ctx = Depends(get_ctx)) -> Ctx:
        ctx.require(perm)
        return ctx
    return dep
