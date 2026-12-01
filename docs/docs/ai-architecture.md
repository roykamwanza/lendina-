# Lendina AI: feasibility and architecture plan

All eight proposed AI features are doable with the planned stack (Next.js, FastAPI, PostgreSQL, OpenAI). Only four belong in the first AI release: the assistant, the loan calculator, the daily summary and rules-based early warnings. One rule makes them safe: **code computes every number; the AI only chooses which function to call and explains the result.**

## Verdict

| # | Feature | Verdict | When | Needs first |
| --- | --- | --- | --- | --- |
| 1 | Business assistant | Doable. Built on fixed query functions, not AI-written SQL | Phase 1 | Metrics service with tested queries |
| 5 | Loan assistant and calculator | Easiest win. AI calls the schedule engine | Phase 1 | Loan engine as a backend function |
| 8 | Daily business summary | Doable. Mostly plain code; AI writes the sentences | Phase 1 (dashboard, email), Phase 2 (WhatsApp) | Scheduler; WhatsApp template approval |
| 6 | Early warnings | Rules first, machine learning later | Rules Phase 1–2, ML Phase 4 | ML needs hundreds of finished loans per lender |
| 3 | Borrower risk analysis | Points-based scorecard with reasons; AI explains | Phase 2 | Repayment history per instalment |
| 2 | Financial insights | Doable for lending figures; profit needs expenses | Phase 2 | Expenses table and screen |
| 7 | Reports (PDF, Excel) | Fixed templates the AI can pick and fill | Phase 2 | Templates, file storage |
| 4 | Document processing (NRC) | Vision model, most sensitive data | Phase 3 | Secure storage, consent, data-protection review |

**Avoid in version one:** AI-written SQL, machine-learning predictions without history, AI that changes records, and a separate OCR engine.

## System architecture

One Next.js app, one FastAPI backend split into modules, one PostgreSQL database, one background worker (RQ or Celery with Redis), and an S3-compatible bucket for documents and report files.

Backend modules: auth and roles, loan engine, core lending, metrics, AI assistant, insights and risk, reports, documents, expenses, messaging, summaries and jobs, audit.

## How the AI reaches the database securely

1. **Tool calling, not SQL.** Each metric and calculator function is an OpenAI tool; FastAPI runs it.
2. **Identity from the session.** `tenant_id` and `user_id` come from the login token, never from the model.
3. **Role filters the tool list.** A cashier is only offered cashier tools.
4. **Row-level security** on `tenant_id` as a second wall.
5. **Send the minimum.** Aggregates and short lists; no NRC numbers unless a feature needs them.
6. **Figures shown from tool results**, not from the model's text.
7. **Actions need a human click.** Write tools only create a pending action until confirmed.
8. **Stored text is data**, never instructions.
9. **Log everything** to audit and usage tables.

Zambia's Data Protection Act (2021) applies to borrower data sent to an AI provider; confirm consent wording and data transfer with a lawyer.

## Key API endpoints

| Module | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `GET /me`, `GET/POST /staff` |
| Loan engine | `POST /calc/quote`, `POST /calc/schedule` |
| Core lending | `/borrowers`, `/products`, `/loans`, `POST /loans/{id}/approve`, `POST /loans/{id}/disburse`, `POST /loans/{id}/payments` |
| Metrics | `GET /metrics/{name}?from=&to=` |
| AI | `POST /ai/chat` (streamed), `GET /ai/conversations`, `POST /ai/actions/{id}/confirm` |
| Insights and risk | `GET /insights/monthly`, `GET /borrowers/{id}/risk`, `GET /alerts` |
| Reports | `POST /reports`, `GET /reports/{id}`, `GET /reports/{id}/file` |
| Documents | `POST /documents`, `POST /documents/{id}/extract`, `POST /documents/{id}/confirm` |
| Expenses | `/expenses`, `/expense-categories` |
| Audit | `GET /audit` |

## New tables

`tenants`, `memberships`, `loan_installments`, `payment_allocations`, `penalties`, `expenses`, `expense_categories`, `documents`, `risk_assessments`, `alerts`, `daily_summaries`, `reports`, `ai_conversations`, `ai_messages`, `ai_pending_actions`, `ai_usage`, `audit_log`. Every table carries `tenant_id`; money is `NUMERIC(14,2)`; NRC numbers are encrypted.

## Managing OpenAI costs

Answer with code when possible; use a small model by default; send summaries, not tables; compute summaries once and store them; batch nightly work; keep the system prompt stable for prompt caching; set a monthly AI budget per lender and price it into plans.

## Implementation plan

| Phase | Scope | Rough duration (1–2 developers) | Gate |
| --- | --- | --- | --- |
| 0 Foundations | Port to Next.js/FastAPI/PostgreSQL with tenants and roles; tested loan engine; fixed schedules, allocations, audit log | 6–8 weeks | Engine tests pass; one pilot lender runs daily |
| 1 AI MVP | Metrics service; read-only assistant and calculator; daily summary by dashboard and email; cost tracking | 4–6 weeks | Pilots use it weekly; answers match the dashboard |
| 2 Insights and collections | Expenses and monthly insights; risk scorecard; early warnings; PDF/Excel reports; WhatsApp; mobile money | 6–8 weeks | Lenders act on alerts and use reports |
| 3 Documents and actions | NRC extraction with review; assistant actions behind Confirm | 4–6 weeks | Data-protection review signed off |
| 4 Prediction | After about 12 months of data, test a risk model against the rules | — | Switch only if it predicts better |
