# Putting Lendina online

Three free-to-start services, one for each part:

| Part | Service | What it runs |
|---|---|---|
| Database | **Supabase** | PostgreSQL |
| API | **Render** (or Railway) | `apps/api` — FastAPI, from its Dockerfile |
| Website | **Vercel** | `apps/web` — Next.js |

Vercel can't run a long-lived Python server, which is why the API goes to Render. Do the steps in this order, because each one needs an address from the one before.

---

## 1. Database on Supabase

1. Go to [supabase.com](https://supabase.com) → **New project**. Name it `lendina`, choose a strong database password (save it), and pick the region closest to you (for Zambia: **Frankfurt** or **Cape Town** if offered).
2. When it's ready, click **Connect** (top of the project page) → **Session pooler** and copy the connection string. It looks like:
   ```
   postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
   ```
   Replace `[YOUR-PASSWORD]` with your database password. This is your **DATABASE_URL**. Keep it secret.

You don't need to create any tables: the API creates them itself on first start.

## 2. API on Render

1. Go to [render.com](https://render.com), sign in with GitHub, and allow access to the `lendina-` repository.
2. **New → Blueprint** → choose the repository. Render reads `render.yaml` and proposes a service called `lendina-api`.
3. It asks for two values:
   - **DATABASE_URL** — the Supabase string from step 1.
   - **CORS_ORIGINS** — put `https://localhost` for now; you'll change it after step 3.
   
   `JWT_SECRET` is generated for you.
4. Click **Apply**. The first build takes a few minutes. When it's live, open `https://lendina-api-xxxx.onrender.com/health` — you should see `{"ok":true}`. Copy this address (without `/health`): it is your **API_URL**.

> The free Render plan sleeps after 15 minutes without visits, so the first sign-in after a pause can take ~1 minute. `render.yaml` uses the paid **Starter** plan to avoid that; change `plan: starter` to `plan: free` if you'd rather test for free first.

**Railway instead of Render:** New Project → Deploy from GitHub repo → set **Root Directory** to `apps/api` (it finds the Dockerfile) → add the variables `DATABASE_URL`, `JWT_SECRET` (a random string of 40+ characters), `CORS_ORIGINS`, `ENVIRONMENT=production` → Settings → Networking → **Generate Domain**.

## 3. Website on Vercel

1. Go to [vercel.com](https://vercel.com), sign in with GitHub → **Add New → Project** → import `lendina-`.
2. Set **Root Directory** to `apps/web`. Vercel detects Next.js.
3. Under **Environment Variables** add `API_URL` = the Render address from step 2 (e.g. `https://lendina-api-xxxx.onrender.com`, no trailing slash).
4. **Deploy.** You'll get an address like `https://lendina.vercel.app`.

## 4. Connect them

Back in Render → `lendina-api` → **Environment**, set `CORS_ORIGINS` to your Vercel address (e.g. `https://lendina.vercel.app`) and save. Render restarts the API.

Open your Vercel address → **Create an account** → you're the admin of your lending business. Add staff from **Settings → Staff**.

## 5. Optional

- **Sample data** to show people: in Render → `lendina-api` → **Shell**, run `python -m app.seed`. It creates "Kafue Credit (sample)" with logins `demo@lendina.app` / `lendina-demo`. Don't do this on the database your real customers use if you don't want a demo account there.
- **Your own domain** (e.g. `app.lendina.co.zm`): Vercel → Project → Settings → Domains. Then add it to `CORS_ORIGINS` too (comma-separated).
- **Backups**: Supabase backs up daily on paid plans. On the free plan, download a backup from Database → Backups now and then.

## Updating

Push to the `main` branch on GitHub. Vercel and Render both redeploy automatically, and the API applies any new database changes (`alembic upgrade head`) before it starts. GitHub Actions runs the tests on every push (`.github/workflows/ci.yml`).

## Settings reference

**API (`apps/api`)**

| Variable | Example | Notes |
|---|---|---|
| `DATABASE_URL` | `postgresql://…supabase.com:5432/postgres` | Required |
| `JWT_SECRET` | 40+ random characters | Required; the API refuses to start in production with a short or default one |
| `CORS_ORIGINS` | `https://lendina.vercel.app` | The website address(es), comma-separated |
| `ENVIRONMENT` | `production` | |
| `JWT_EXPIRE_HOURS` | `12` | How long a sign-in lasts |

**Website (`apps/web`)**

| Variable | Example | Notes |
|---|---|---|
| `API_URL` | `https://lendina-api-xxxx.onrender.com` | Used only on the server; browsers never see it |
