from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .routers import auth, core, insights, loans

settings = get_settings()
if settings.environment == "production" and (len(settings.jwt_secret) < 32 or settings.jwt_secret.startswith("change-me")):
    raise RuntimeError("Set JWT_SECRET to a random value of at least 32 characters in production.")

app = FastAPI(title="Lendina API", version="1.0.0", description="Loan management for lending businesses.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, core.router, loans.router, insights.router):
    app.include_router(r)


@app.get("/health", tags=["meta"])
def health():
    return {"ok": True}
