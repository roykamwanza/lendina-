# Lendina

**Lending with care.** A loan management system for lending businesses: borrowers, loan products, applications, approvals, pay-outs, repayments, arrears, reports and an AI assistant, in one app.

Lendina is named after Edina.

![Lendina dashboard](../docs/screenshots/dashboard.png)

## Status

This folder holds the **original prototype**. The production app now lives in [`apps/`](../apps) (see the [main README](../README.md)). The prototype runs as a single page (`index.html`) inside Claude, which supplies the shared database, sign-in and the AI. The production version is planned on Next.js, FastAPI and PostgreSQL. See [docs/ai-architecture.md](../docs/ai-architecture.md).

## Features

**Lending operations**
- Borrowers with ID, employer, next of kin and notes
- Loan products: flat or reducing-balance interest, rate per month, per year or per loan, weekly, fortnightly or monthly repayments, term and amount limits, upfront fee
- Applications → approval → pay-out → repayments → closed or written off
- Repayment schedules, payment allocation, late penalties after a grace period
- Loan statements, payment reversals, quick search (Ctrl/⌘ K)

**Dashboard**
- Today's briefing (AI-written) with due today, expected this week, overdue, approvals and at-risk chips
- Financial summary: disbursed, collected, interest earned, principal outstanding, overdue, available to lend, with a period filter and comparison to the previous period
- Performance chart with Disbursements / Repayments / Interest income views, 3M / 6M / 12M / YTD ranges and hover detail
- Needs your attention: overdue, approvals, upcoming and follow-up, each row opening its record
- Portfolio health by days late (PAR30)

**Arrears and reminders**
- Late loans by days late, early warnings for borrowers likely to miss their next payment
- Reminder templates; send through WhatsApp or copy for SMS; every reminder is logged

**Reports**
- Any period, including custom dates: income, cash flow, monthly breakdown, product performance, collections by method, largest balances, overdue report
- Download as CSV (opens in Excel) and "Explain with AI"

**AI (Claude)**
- *Ask Lendina* chat that answers from the lender's records through fixed lookup tools, and never does its own arithmetic
- Loan quotes and schedules calculated by Lendina's own engine
- Borrower risk score (Low / Medium / High / New) from repayment history, with reasons; it supports the lender's decision, never makes it
- Business insights and report explanations

**Roles**
- Admin (owner and editors), loan officer, cashier

## Project structure

```
index.html               The whole app: HTML, CSS and JavaScript in one file
dev/mock-runtime.js      Stand-in for Claude's runtime, for local preview
dev/seed.json            Sample lender data (Kafue Credit, fictional)
scripts/build-preview.mjs  Builds preview.html for local use
../docs/ai-architecture.md  Plan for the production AI platform
../docs/screenshots/     Screenshots of the current design
```

## Run it locally

```bash
node scripts/build-preview.mjs   # writes preview.html
npx serve .                       # or: python3 -m http.server
```

Open `http://localhost:3000/preview.html` (or port 8000 for Python). The preview uses an in-memory database seeded with the sample data and saved in your browser. Run `lendinaResetPreview()` in the browser console to start over. The AI features are hidden in the preview because they need Claude.

## How the numbers are calculated

- **Flat interest:** interest = principal × rate × periods, spread evenly across instalments.
- **Reducing balance:** standard amortised instalment; interest charged on the balance still owed.
- **Payments** are applied to instalments in date order; anything beyond the schedule pays penalties.
- **Penalty:** the set percentage of an instalment paid, or still unpaid, more than the grace period after its due date.
- **Interest earned:** each payment is split between principal and interest in the same proportion as the instalment it pays.
- **Available to lend:** lending capital − cash paid out (principal less fees) + repayments collected. Expenses are not yet recorded.

## Design

Deep Navy `#14263D` for the sidebar, buttons, headings and key elements; White `#FFFFFF` for the background and cards; red only for late and overdue amounts. Type is Inter Tight for headings and figures, and Inter for text.

## Roadmap

See [docs/ai-architecture.md](../docs/ai-architecture.md): rebuild on Next.js, FastAPI and PostgreSQL with multi-lender support, then a read-only AI release, then insights, collections and documents.
