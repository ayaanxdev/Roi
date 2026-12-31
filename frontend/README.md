# ValueAnchor Frontend

React 19 + TypeScript + Vite + Tailwind CSS v4 frontend for **ValueAnchor** (ROI Calculator, 3-Tier Proposal Builder, Dashboard, and Client Proposal View).

## Routes

- `/` — Public ROI Calculator with vertical presets, currency scaling (`USD | INR | EUR`), scenario assumptions, and shareable URL state.
- `/auth/callback` — Supabase Auth redirect handler (magic link, password sign-up, password reset).
- `/dashboard` — Authenticated pipeline summary, status filtering, SWR-cached proposal table/cards, copy link, and duplicate actions.
- `/builder/new` & `/builder/:id` — 3-part commercial proposal editor ("Map It / Build It / Run It") with internal-only Floor/Ceiling guardrails, autosave, and accepted-proposal lock.
- `/p/:slug` — Shareable client-facing proposal view with interactive scenario toggle, net Year-1 value, payback period, print/PDF styling, and atomic tier acceptance. Supports `?preview=1` for owners.
- `/privacy` & `/terms` — Static legal pages.

## Local Development

```bash
cp .env.example .env
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite dev server (`http://localhost:5173`).
- `npm run lint` — Run Oxlint checks.
- `npx tsc -b` — Strict TypeScript project build check.
- `npm run build` — Type-check and build production bundle with code-split vendor chunks.
