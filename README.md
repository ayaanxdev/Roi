# ValueAnchor

Value-based ROI calculator and 3-tier automation proposal builder for independent consultants and agencies. Quantify a client's annual cost of inaction, anchor pricing with private Floor/5× Ceiling guardrails, and send a shareable proposal link where clients can review ROI, toggle scenarios, and accept a tier.

## Architecture

- **`frontend/`** — React 19, TypeScript, Vite 8 (Rolldown), Tailwind CSS v4, Supabase Auth JS, optional PostHog (`respect_dnt: true`, session recording disabled). Deployed on **Vercel**.
- **`backend/`** — FastAPI, Pydantic v2, Decimal `ROUND_HALF_UP` pricing engine, SlowAPI proxy-aware rate limiting, Resend transactional email (HTML + plain text), optional PostHog server events. Deployed on **Render**.
- **`supabase/migrations/`** — Postgres schema with strict Row-Level Security (RLS) on `profiles`, `proposals`, and `proposal_tiers`, `auth.users` signup trigger, and atomic `increment_proposal_view` RPC. All public proposal reads/accepts route through FastAPI using the service role key so private fields (`floor_price`, `ceiling_5x`, `gut_estimate_hours`, `target_hourly_rate`, `client_email`, `owner_id`) never leak to clients.

## Database Migrations (Run in Order)

Apply both migrations in the Supabase SQL Editor (or Supabase CLI):

1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_v2_hardening.sql`

## Required Environment Variables

### Backend (`backend/.env.example`)
| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (server-side only; never expose to frontend) |
| `RESEND_API_KEY` | Resend API key (optional in local dev; no-ops when empty) |
| `RESEND_FROM_EMAIL` | Verified sender address for proposal & acceptance emails |
| `POSTHOG_API_KEY` | Server-side PostHog key (optional in local dev) |
| `POSTHOG_HOST` | PostHog host (default `https://us.i.posthog.com`) |
| `ALLOWED_ORIGINS` | Comma-separated explicit CORS origins (wildcards stripped) |
| `APP_BASE_URL` | Public frontend URL used in email links |

### Frontend (`frontend/.env.example`)
| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | FastAPI backend base URL |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase public anon key |
| `VITE_POSTHOG_KEY` | PostHog project key (optional; tree-shaken when unset) |
| `VITE_POSTHOG_HOST` | PostHog host (default `https://us.i.posthog.com`) |

## Local Setup

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Run checks:
```bash
ruff check .
python -m pytest tests -v
```

### Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Run checks:
```bash
npm run lint
npx tsc -b
npm run build
```

## Deployment

### Backend (Render)
Use `backend/render.yaml`:
- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips='*'`
- Health check path: `/api/health`
- Configure all `sync: false` secrets in the Render dashboard.

### Frontend (Vercel)
Deploy `frontend/` with `frontend/vercel.json` (includes SPA rewrite and security headers, plus `X-Robots-Tag: noindex, nofollow` on `/p/*`). Set all `VITE_*` variables in Vercel project settings and add your Vercel domain to:
- Backend `ALLOWED_ORIGINS` and `APP_BASE_URL`
- Supabase Auth **Redirect URLs** (`https://<your-domain>/auth/callback`)

## CI

`.github/workflows/ci.yml` runs on pushes and pull requests to `main` with three jobs:
1. `backend` — `ruff check backend/` and `python -m pytest tests`
2. `frontend` — `npm ci`, `npm run lint`, `npx tsc -b`, and `npm run build`
3. `secrets` — `trufflesecurity/trufflehog@main` verified secret scan
