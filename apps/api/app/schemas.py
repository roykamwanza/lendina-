from datetime import date
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator

Role = Literal["admin", "officer", "cashier"]


class SignupIn(BaseModel):
    organization_name: str = Field(min_length=2, max_length=200)
    name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    currency: str = Field(default="ZMW", min_length=3, max_length=3)
    country_code: str = Field(default="260", max_length=6)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class PasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class SettingsIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    currency: str = Field(min_length=3, max_length=3)
    country_code: str = Field(max_length=6)
    penalty_pct: Decimal = Field(ge=0, le=100)
    grace_days: int = Field(ge=0, le=365)
    lending_capital: Decimal = Field(ge=0)
    reminder_due_template: str = Field(max_length=1000)
    reminder_late_template: str = Field(max_length=1000)

    @field_validator("currency")
    @classmethod
    def upper(cls, v: str) -> str:
        if not v.isalpha():
            raise ValueError("Use a three-letter currency code")
        return v.upper()


class StaffIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    role: Role
    temporary_password: str = Field(min_length=8, max_length=128)


class StaffUpdate(BaseModel):
    role: Role


class ProductIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    method: Literal["flat", "reducing"]
    rate: Decimal = Field(ge=0, le=1000)
    rate_period: Literal["month", "year", "term"]
    frequency: Literal["weekly", "fortnightly", "monthly"]
    min_term: int = Field(default=1, ge=1, le=600)
    max_term: Optional[int] = Field(default=None, ge=1, le=600)
    min_amount: Decimal = Field(default=Decimal("0"), ge=0)
    max_amount: Optional[Decimal] = Field(default=None, gt=0)
    fee_pct: Decimal = Field(default=Decimal("0"), ge=0, le=100)
    is_active: bool = True


class BorrowerIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    phone: Optional[str] = Field(default=None, max_length=40)
    id_number: Optional[str] = Field(default=None, max_length=60)
    employer: Optional[str] = Field(default=None, max_length=200)
    address: Optional[str] = Field(default=None, max_length=300)
    next_of_kin: Optional[str] = Field(default=None, max_length=300)
    notes: Optional[str] = Field(default=None, max_length=4000)
    consent: bool = False


class LoanIn(BaseModel):
    borrower_id: str
    product_id: str
    principal: Decimal = Field(gt=0)
    term: int = Field(ge=1, le=600)
    purpose: Optional[str] = Field(default=None, max_length=300)


class QuoteIn(BaseModel):
    product_id: str
    principal: Decimal = Field(gt=0)
    term: int = Field(ge=1, le=600)
    start: Optional[date] = None


class DisburseIn(BaseModel):
    disbursed_on: date
    method: str = Field(default="Cash", max_length=40)
    reference: Optional[str] = Field(default=None, max_length=120)


class PaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    paid_on: date
    method: str = Field(default="Cash", max_length=40)
    reference: Optional[str] = Field(default=None, max_length=120)


class ReminderIn(BaseModel):
    channel: Literal["WhatsApp", "SMS", "SMS (bulk)", "Call", "Email"]
    body: str = Field(min_length=1, max_length=2000)
