# Lendina

**Lending with care.** Loan management for lending businesses: borrowers, loan products, applications, approvals, pay-outs, repayments, arrears, reminders and reports.

Lendina is named after Edina.

![Lendina dashboard](docs/screenshots/dashboard.png)

## What's in this repository

```
apps/api      FastAPI + PostgreSQL backend (the loan engine, accounts, roles, reports)
apps/web      Next.js website (what lenders and their staff use)
prototype/    The original single-page prototype that ran inside Claude
docs/         Deployment guide, AI plan, screenshots
```

## Features (release 1: core lending)

- **Many lenders, one system.** Each lending business signs up and sees only its own data.
- **Staff and roles.** Admin (everything), Loan officer (borrowers, applications, reminders), Cashier (pay-outs, payments, reminders).
- **Loan products.** Flat or reducing-balance interest; rate per month, per year or per loan; weekly, fortnightly or monthly repayments; amount and term limits; upfront fee.
- **Loan lifecycle.** Application → approval or rejection → pay-out → repayments → closed or written off. Full repayment schedule, live quote while applying.
- **Payments.** Applied to the oldest instalment first; late penalties after a grace period; payment reversal with an audit trail.
- **Arrears.** Days late, PAR30, portfolio buckets, early warnings, and an explainable risk score for every borrower.
- **Reminders.** Ready-to-send WhatsApp/SMS text built from your templates, with a history of who was reminded and when.
- **Dashboard and reports.** Disbursed, collected, interest earned, outstanding, overdue and capital available, by period with comparison; performance chart; CSV export.
- **Money done properly.** Every amount is stored as an exact decimal, never a floating-point number.

AI features (Ask Lendina, AI briefings, collections help) come in release 2. See [docs/ai-architecture.md](docs/ai-architecture.md).

## Run it on your computer

### Option A: Docker (easiest)

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), then in this folder:

```bash
docker compose up --build
```

Open http://localhost:3000. To load the sample lender (Kafue Credit), run once in another terminal:

```bash
docker compose exec api python -m app.seed
```

Sign in with `demo@lendina.app` / `lendina-demo` (also `officer@lendina.app` and `cashier@lendina.app`, same password).

### Option B: without Docker

You need Python 3.12, Node.js 20+ and PostgreSQL 16.

```bash
# 1. The API
cd apps/api
python -m venv .venv
.venv\Scripts\activate            # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements-dev.txt
copy .env.example .env            # macOS/Linux: cp .env.example .env  — then set DATABASE_URL
alembic upgrade head
python -m app.seed                # optional sample data
uvicorn app.main:app --reload     # http://localhost:8000/docs

# 2. The website (new terminal)
cd apps/web
npm install
copy .env.example .env.local      # macOS/Linux: cp .env.example .env.local
npm run dev                       # http://localhost:3000
```

### Tests

```bash
cd apps/api
pytest                            # needs a database named lendina_test (see TEST_DATABASE_URL in tests)
```

## Put it online

Database on **Supabase**, API on **Render** (or Railway), website on **Vercel**. Step by step: [docs/deployment.md](docs/deployment.md).

## Tech

Next.js 15 (App Router, server actions) · React 19 · TypeScript · FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL · bcrypt + JWT (stored in an httpOnly cookie).
