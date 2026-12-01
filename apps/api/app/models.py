"""Database tables. Every business table carries organization_id (one lending business = one organization)."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    JSON, Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint, Index,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

Money = Numeric(14, 2)


def uid() -> str:
    return str(uuid.uuid4())


def now() -> datetime:
    return datetime.now(timezone.utc)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Organization(Base, TimestampMixin):
    __tablename__ = "organizations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(200))
    currency: Mapped[str] = mapped_column(String(3), default="ZMW")
    country_code: Mapped[str] = mapped_column(String(6), default="260")
    penalty_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("5"))
    grace_days: Mapped[int] = mapped_column(Integer, default=3)
    lending_capital: Mapped[Decimal] = mapped_column(Money, default=Decimal("0"))
    reminder_due_template: Mapped[str] = mapped_column(Text, default="Hello {name}, this is {org}. A repayment of {amount} on loan {loan} is due on {due}. Thank you.")
    reminder_late_template: Mapped[str] = mapped_column(Text, default="Hello {name}, your repayment of {amount} on loan {loan} was due on {due} and is now {days} days late. Please pay as soon as possible to avoid further penalties. Balance: {balance}. {org}")


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    password_hash: Mapped[str] = mapped_column(String(200))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)


class Membership(Base, TimestampMixin):
    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("organization_id", "user_id"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(20))  # admin | officer | cashier
    user: Mapped[User] = relationship(lazy="joined")


class Borrower(Base, TimestampMixin):
    __tablename__ = "borrowers"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[Optional[str]] = mapped_column(String(40))
    id_number: Mapped[Optional[str]] = mapped_column(String(60))
    employer: Mapped[Optional[str]] = mapped_column(String(200))
    address: Mapped[Optional[str]] = mapped_column(String(300))
    next_of_kin: Mapped[Optional[str]] = mapped_column(String(300))
    notes: Mapped[Optional[str]] = mapped_column(Text)
    consent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False)


class LoanProduct(Base, TimestampMixin):
    __tablename__ = "loan_products"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    method: Mapped[str] = mapped_column(String(10))  # flat | reducing
    rate: Mapped[Decimal] = mapped_column(Numeric(8, 4))
    rate_period: Mapped[str] = mapped_column(String(10))  # month | year | term
    frequency: Mapped[str] = mapped_column(String(12))  # weekly | fortnightly | monthly
    min_term: Mapped[int] = mapped_column(Integer, default=1)
    max_term: Mapped[Optional[int]] = mapped_column(Integer)
    min_amount: Mapped[Decimal] = mapped_column(Money, default=Decimal("0"))
    max_amount: Mapped[Optional[Decimal]] = mapped_column(Money)
    fee_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Loan(Base, TimestampMixin):
    __tablename__ = "loans"
    __table_args__ = (UniqueConstraint("organization_id", "reference"), Index("ix_loans_org_status", "organization_id", "status"))
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    reference: Mapped[str] = mapped_column(String(40))
    borrower_id: Mapped[str] = mapped_column(ForeignKey("borrowers.id"), index=True)
    product_id: Mapped[Optional[str]] = mapped_column(ForeignKey("loan_products.id"))
    # Terms are copied from the product when the application is made, so later product edits never change a loan.
    product_name: Mapped[str] = mapped_column(String(120))
    method: Mapped[str] = mapped_column(String(10))
    rate: Mapped[Decimal] = mapped_column(Numeric(8, 4))
    rate_period: Mapped[str] = mapped_column(String(10))
    frequency: Mapped[str] = mapped_column(String(12))
    fee_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    principal: Mapped[Decimal] = mapped_column(Money)
    term: Mapped[int] = mapped_column(Integer)
    purpose: Mapped[Optional[str]] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending|approved|active|closed|rejected|written_off
    applied_on: Mapped[date] = mapped_column(Date)
    applied_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    approved_on: Mapped[Optional[date]] = mapped_column(Date)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    rejected_on: Mapped[Optional[date]] = mapped_column(Date)
    disbursed_on: Mapped[Optional[date]] = mapped_column(Date)
    disbursed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    disburse_method: Mapped[Optional[str]] = mapped_column(String(40))
    disburse_reference: Mapped[Optional[str]] = mapped_column(String(120))
    closed_on: Mapped[Optional[date]] = mapped_column(Date)
    written_off_on: Mapped[Optional[date]] = mapped_column(Date)
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False)

    borrower: Mapped[Borrower] = relationship(lazy="joined")
    instalments: Mapped[list["LoanInstalment"]] = relationship(order_by="LoanInstalment.number", cascade="all, delete-orphan", lazy="selectin")
    payments: Mapped[list["Payment"]] = relationship(order_by="Payment.paid_on", lazy="selectin", primaryjoin="and_(Loan.id==Payment.loan_id, Payment.reversed_at.is_(None))", viewonly=True)


class LoanInstalment(Base):
    """The fixed repayment schedule, written when the loan is paid out."""
    __tablename__ = "loan_instalments"
    __table_args__ = (UniqueConstraint("loan_id", "number"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    loan_id: Mapped[str] = mapped_column(ForeignKey("loans.id", ondelete="CASCADE"), index=True)
    number: Mapped[int] = mapped_column(Integer)
    due_on: Mapped[date] = mapped_column(Date, index=True)
    principal_due: Mapped[Decimal] = mapped_column(Money)
    interest_due: Mapped[Decimal] = mapped_column(Money)


class Payment(Base, TimestampMixin):
    __tablename__ = "payments"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    loan_id: Mapped[str] = mapped_column(ForeignKey("loans.id", ondelete="CASCADE"), index=True)
    amount: Mapped[Decimal] = mapped_column(Money)
    paid_on: Mapped[date] = mapped_column(Date, index=True)
    method: Mapped[Optional[str]] = mapped_column(String(40))
    reference: Mapped[Optional[str]] = mapped_column(String(120))
    recorded_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    seq: Mapped[int] = mapped_column(Integer, default=0)
    reversed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    reversed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False)


class PaymentAllocation(Base):
    """How each payment was split. Rewritten for a loan whenever its payments change."""
    __tablename__ = "payment_allocations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    loan_id: Mapped[str] = mapped_column(ForeignKey("loans.id", ondelete="CASCADE"), index=True)
    payment_id: Mapped[str] = mapped_column(ForeignKey("payments.id", ondelete="CASCADE"), unique=True)
    paid_on: Mapped[date] = mapped_column(Date, index=True)
    principal: Mapped[Decimal] = mapped_column(Money)
    interest: Mapped[Decimal] = mapped_column(Money)
    penalty: Mapped[Decimal] = mapped_column(Money)


class Reminder(Base, TimestampMixin):
    __tablename__ = "reminders"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    loan_id: Mapped[str] = mapped_column(ForeignKey("loans.id", ondelete="CASCADE"), index=True)
    borrower_id: Mapped[str] = mapped_column(ForeignKey("borrowers.id"))
    channel: Mapped[str] = mapped_column(String(30))
    body: Mapped[str] = mapped_column(Text)
    sent_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))


class AuditLog(Base, TimestampMixin):
    __tablename__ = "audit_log"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[Optional[str]] = mapped_column(String(36))
    details: Mapped[Optional[dict]] = mapped_column(JSON)
