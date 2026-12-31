# AGENTS.md — The Spy Agency (thespyagency.com)

Guidance for AI coding agents. Read this file fully before doing any work in
this repository. The reader is assumed to know nothing about the project.

## Project overview

Co-branded real-estate marketing platform for Canadian (BC/MLS®) realtors,
built by a small team and deployed at **thespyagency.com**.

- **Framework:** Next.js 16 (App Router), React 19, TypeScript (strict),
  Tailwind CSS 4 (mobile-first).
- **Backend:** Supabase (free tier, project ref `cfovmrexruvowpfbbega`) —
  Auth, Postgres, Storage. Edge functions exist in `supabase/functions/`
  but are **NOT deployed**.
- **Hosting:** Vercel. Pushing to `main` auto-deploys to production.
- **Listing data:** the **Bridge** MLS feed (see `src/lib/bridge/`).
- **Render output:** composed with satori → resvg → sharp
  (`src/lib/render/`); render fonts are OFL WOFFs in `public/fonts/render/`.
- **Transactional email:** Resend only (`src/lib/email/lead-notification.ts`,
  `leads@thespyagency.com`).

## Project Rules & Architecture (`TheSpyAgency`)

### Tech Stack & Environment
- **Framework:** Next.js 16 (App Router), TypeScript, Tailwind CSS (Mobile-First).
- **Backend & Hosting:** Supabase (Auth, Postgres, Storage) hosted on Vercel.
- **Transactional Email:** Resend only (`src/lib/email/lead-notification.ts`). Do not add SMTP or Nodemailer dependencies.

### Next.js 16 Guardrail
- Next.js 16 includes breaking changes relative to older training data. Before modifying routing, server/client boundaries, caching, or framework APIs, inspect `node_modules/next/dist/docs/` to verify current conventions.

### Modern Web Standards & UI
- Always consult the `modern-web-guidance` skill before building or refactoring UI, modals, dropdowns, animations, or responsive layouts.
- **Browser Target:** Baseline 2024 / Widely Available. Prefer native HTML/CSS (`<dialog>`, `popover`, CSS Container Queries, `dvh`, native `IntersectionObserver`) over third-party JS UI packages.
- Do not replace page-level `min-h-screen` wrappers unless fixing a specific inner mobile viewport height bug.

### Mobile App Readiness (iOS & Android)
- Keep all Supabase database mutations (`.insert()`, `.update()`, `.delete()`), validation rules, and data transformations inside `src/lib/data/`—never directly inside React UI components—so the data layer can be shared with future iOS and Android apps.
- Keep auth-session subscriptions client-side in `navbar`.

## Next.js 16 warning

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may
all differ from your training data. Read the relevant guide in
`node_modules/next/dist/docs/` before writing any code. Heed deprecation
notices.
<!-- END:nextjs-agent-rules -->

## Before any significant work

Read `HANDOFF-2026-12-05.md` first, then `HANDOFF-2026-11-23.md` — they are
the source of truth for state, open items, and standing decisions. For
`/studio` work also read `DESIGN-special-ops.md` (+ `-addendum`).

## Repo verification (wrong-folder edits are the #1 failure mode here)

- Canonical working copy: this directory only. Verify before editing:
  `git remote -v` must show `SaziaMakkar19/TheSpyAgency.git`, and
  `git status -sb` must show `## main...origin/main`.
- Sibling project `...\thespyagency-com\squamishrealestate2` (Squamish MLS
  site) is a **separate repo** — never edit it from this session.
- Archived `...\Documents\_OLD-squamishrealestate2-do-not-edit` — ignore.

## Build, test, and verification commands

| Task | Command |
|---|---|
| Build (Node is NOT on PATH in agent shells) | `cmd //c "set PATH=C:\Program Files\nodejs;%PATH% && npx next build"` |
| Dev server | `npm run dev` → http://localhost:3000 (restart after `.env.local` changes) |
| Lint | `npm run lint` |

- **There is no automated test suite** (no test framework, no test files).
  Verification is: `npm run lint` + production build must pass, plus manual
  checks (visual render test below, browser eyeball of changed UI).
- Visual render test: `curl "http://localhost:3000/api/render/locked?mls=R3184362&raw=1" -o test.webp"` (`raw=1` streams WebP; delete the file after).
- Never run `dev` and `build` at the same time (transient Turbopack failures).
- Turbopack cache corruption (`next/font/google queries have exactly one entry`): `rm -rf node_modules/.cache .next` — clearing `.next` alone is not enough.

## Code organization

- `src/app/` — App Router routes. Pages: `/` (home), `/intel` (+ `[id]`
  dossier), `/studio` (Special Ops / AI Lab), `/campaigns` (Co-Ops),
  `/leads`, `/profile` (Head Quarters), `/analytics` (Performance),
  `/login`, `/l/[token]` (public landing pages), plus `api/` route
  handlers and `auth/callback`.
- `src/components/` — UI components, one folder each (`navbar`, `intel`,
  `studio`, `landing`, `campaigns`, `leads`, `analytics`, `auth`,
  `layout/`, ...). Co-located `*.style.ts` files export Tailwind
  class-string maps.
- `src/lib/` — all business logic, organized by domain:
  - `supabase/{client,server,admin}.ts` — the three Supabase clients
    (`@supabase/ssr`); use `admin` (service role) only server-side.
  - `data/` — data-access layer (posts, campaigns, analytics, publish).
  - `render/` — the two-layer render engine (see architecture map).
  - `bridge/` — Bridge MLS API client. `email/`, `landing/`, `ai/`,
    `generation/`, `market-brief/`, `social/`, `auth/`, `utils/`.
- `src/hooks/`, `src/data/` — shared hooks and static data.
- `supabase/` — `schema.sql` (schema source of truth; handoff §5 covers
  tables not in it), `functions/` (undeployed edge functions), migration
  SQL files.
- Path alias `@/*` → `./src/*`. `tsconfig` is `strict`, `noEmit`;
  ESLint 9 flat config (`eslint.config.mjs`) wrapping
  `eslint-config-next` (core-web-vitals + typescript).

## Architecture map

- **Two-layer render engine (canonical campaign path):** locked compliance
  layer (`src/lib/render/locked-layer.tsx` — header w/ address+price,
  particulars, MLS® credit strip) composed with an editable participant layer
  (`participant-layer.tsx`, overlay: hook/headline/CTA + agent card via
  `src/lib/render/participant.ts`). Templates in `src/lib/render/templates/`
  reserve a `creditBarHeight` strip. Flatten via the lossless-PNG intermediate
  (single lossy encode). AI whole-image renders (Ideogram/OpenAI) are the
  "AI Remix Lab" only — not the campaign path.
- **Endpoints:** route handlers are plain Web API (`export async function GET` /
  `Request`/`Response`). Render: `/api/render/locked|copy|compose|listing|ai-generate|suggest-prompt`.
- **Landing pages:** `src/lib/landing/links.ts` → `/api/landing/links`;
  public page `src/app/l/[token]/page.tsx` (`force-dynamic`, `noindex`,
  `notFound()` on bad token); booking form → `/api/landing/lead` →
  `showing_requests` rows; leads inbox at `/leads` (RLS-gated).
- **Supabase:** `@supabase/ssr`; clients in `src/lib/supabase/{client,server,admin}.ts`.
  Schema source of truth: `supabase/schema.sql` (+ handoff §5 for tables not in it).
  Edge functions (`generation-handler`, `publish-dispatcher`, `stripe-webhook`,
  `analytics-collector`) exist but are **NOT deployed** — blocked on the Postiz
  decision; do not deploy without user direction.
- **Bridge data quirks (encoded in code, don't "fix"):** terminated/expired
  listings null all `ListAgent*` fields → brokerage-only credit fallback;
  some `ListAgentKey`s resolve to 0 `Member` rows → same fallback; unit-civic
  hyphens don't survive the feed — no auto-hyphenation (would corrupt
  "19219 66 Avenue" style addresses).
- **Next.js config (`next.config.ts`):** `serverExternalPackages:
  ['@resvg/resvg-js','sharp','satori']` — don't remove. A
  `Permissions-Policy: geolocation=(self)` header is set for the hero map.

## Standing decisions (bind until the user changes them)

- **No-slop policy:** every number/word on render output and AI copy comes from
  Bridge; unknowns are omitted, never invented.
- **Canadian compliance:** never add the Equal Housing mark (US-only).
  Credits = listing agent + brokerage + MLS® badge ("Verified Active · date"
  only when `MlsStatus='Active'`; real status otherwise).
- **Postiz: DEFERRED** — no LAN/tunnel work; revisit only when cloud-hosted.
  `postiz/` is parked config. Landing links are pasted into social posts manually.
- **Email: transactional lead notification only** via Resend
  (`leads@thespyagency.com`); no marketing mail; `SMTP_USER` stays absent.
- **Spy-theme naming:** Intel, Special Ops, Co-Ops, Head Quarters, Performance.
  Never "EstatoGram". The feature is spelled **REmix** in all user-facing copy
  (code identifiers stay camelCase).
- Deferred until asked: dashboard consolidation, Postiz return (cloud only),
  Stripe checkout (Phase 3), edge-function deployment.

## Git and deployment

- `main` auto-deploys to Vercel production. Build must pass before every
  commit; no direct pushes of untested work, no `--force`, no amends of
  pushed commits. Small commits, one concern each, style
  `feat(scope): ... (Session N)`.
- Two GitHub accounts use per-repo credentials (`credential.useHttpPath`);
  if push fails with Permission denied, the wrong account answered — the
  user clears the entry in Windows Credential Manager.
- Kill stuck processes by PID only: `taskkill /PID <n> /F` — **NEVER**
  `taskkill /IM node.exe` (kills agent runtimes on this machine).

## Env & secrets (security)

`.env.local` is sacred — live Supabase service-role, Bridge, OpenAI, Google AI,
Resend, and Mapbox keys. Never print its values, never commit it, never "clean
it up". `NEXT_PUBLIC_*` is browser-safe only; service role and all vendor keys
stay server-only. Server-only keys must never get a `NEXT_PUBLIC_` prefix.

## Code conventions

- Styles: co-located `*.style.ts` files exporting Tailwind class-string maps
  (see `src/components/navbar/navbar.style.ts`); merge with `cn` from
  `src/lib/utils/cn.ts`. Reuse `lum-*`/`glass-*` theme classes and the layout
  primitives in `src/components/layout/`; no new npm dependencies without
  asking.
- Fonts for rendering: OFL WOFFs committed in `public/fonts/render/`
  (Plus Jakarta Sans, Inter).
- Keep Supabase mutations and data transformations in `src/lib/data/`
  (see "Mobile App Readiness" above); UI components call that layer.
- If anything is ambiguous or touches auth/RLS/DNS/env — stop and ask the user.
