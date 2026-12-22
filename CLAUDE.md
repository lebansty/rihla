# Rihla — working notes for Claude

Rihla is a trucking marketplace web app + Flutter app (agencies post loads, drivers carry them) with
driver bidding and **simulated** payments: Rihla collects the freight ("Rihla Pay Later" where "Demo Finance Partner"
disburses to Rihla after delivery, or "Pay Rihla now"). Every approved agency gets default Pay Later credit
(`credit/defaults.ts`: INR 10 lakh / AED 50k / SAR 50k). Tabby is switched off for new loads (code kept for old ones) and pays the driver 100%,
no commission. Every money screen says "Simulated — no real money". Live at https://demo.rihlatrans.tech (public, no site password; no demo mode, no demo data, no demo logins — the
live DB holds only real sign-ups; the finance partner and payouts stay simulated and complete automatically).

## Stack
Next.js 15.5 App Router (React 19, TS strict) · Tailwind v4 · Prisma 6 + Postgres 16 · zod v4 · jose JWT
cookie · Leaflet/OSM, OSRM + Nominatim via our own `/api/geo/*` proxy · SSE for live tracking · S3-compatible
storage (Cloudflare R2 in use) with a local-disk fallback · Vitest + Playwright · Docker + Caddy on a VPS.

## Commands
```
npm run dev                 # http://localhost:3000 (dev)
npm run typecheck           # tsc --noEmit
npx eslint src prisma e2e   # lint (what CI runs)
npm test                    # vitest — needs a SEEDED db; set DISABLE_WORKER=true
npm run build               # prisma generate + next build
npm run seed                # wipe + reseed TEST data (local/CI only; refuses when NODE_ENV=production)
npm run e2e                 # Playwright demo script (starts dev server unless E2E_BASE_URL is set)
npx prisma migrate dev --name <x>   # new migration;  npx prisma migrate deploy  to apply
```
Local DB: `postgresql://rihla:rihla@localhost:5432/rihla` (Windows, system Postgres 16). Before calling work
done run: typecheck → lint → seed → test → build (and e2e when a user flow changed). See `/verify`.

## Architecture (where things go)
- `src/modules/<name>/service.ts` — all business logic and all Prisma access. Modules: identity, fleet,
  marketplace, trips, tracking, credit, payments, ledger, documents, notifications, admin, reviews.
  Pure logic lives beside it and is unit-tested (`trips/stateMachine.ts`, `credit/drawdownMachine.ts`,
  `credit/fees.ts`, `credit/math.ts`, `ledger/balance.ts`).
- `src/app/**` pages and `src/app/api/**/route.ts` are thin: auth → parse → call a service → respond.
  **ESLint forbids importing `@/lib/db` or the lender adapter from `src/app` and `src/components`.**
- `src/lib/` — `http.ts` (`route()`, `parseJson`, `ok`, `AppError` helpers), `auth/actor.ts`
  (`requireActor`, `requirePageActor`, `assertVerified`), `money.ts`, `config.ts` (zod-validated env),
  `audit.ts` (`writeAudit`), `storage/`, `geo/`, `i18n/`.
- `src/server/worker.ts` — in-process 1 s ticker started from `instrumentation.ts`: auto-approves drawdowns,
  dispatches/completes payouts, auto-confirms deliveries (24 h), moves loans DUE/OVERDUE. All work is driven by
  DB rows, so restarts are safe. `DISABLE_WORKER=true` turns it off (tests).
- `src/modules/payments/` — `lender/` (finance partner, simulated), `rail/` (Rihla → driver payouts:
  `simulated` or `razorpayx_test`), `tabby/` (`mock` or `sandbox`), `collections.ts` (money into Rihla).

## Mobile app (Flutter, `mobile/`)
In progress — **read `docs/MOBILE-APP.md` first** (decisions, design, every API contract, status). The app logs in with
`X-Rihla-Client: mobile` and sends its session as `X-Rihla-Token`.
Screen data comes from `src/modules/mobile/views.ts` (never send `pickupOtp`/`deliveryOtp` to a driver). OTP codes: with
`SMS_PROVIDER=twilio_verify` + `TWILIO_*`, every real number gets a real SMS via Twilio Verify (Twilio makes and checks the
code; `src/modules/identity/sms.ts`). Without Twilio: email when the account has one and `SMTP_*` is set, else the
console provider, where `TEST_OTP_CODE` (local `.env`, CI, `test/setup.ts`; NEVER on the server) fixes the code for
tests. Tests force `SMS_PROVIDER=console` + `TEST_OTP_CODE=123456`; e2e logs in by phone with that code.

## Rules that matter
- **Auth on the server, always.** `middleware.ts` only routes by role; every route handler calls
  `requireActor([...roles])` and the service checks ownership (orgId / driverId) and `assertVerified` for
  mutations. Pages use `requirePageActor`.
- **State changes go through the machines** (`transitionTrip`, `moveDrawdown`) inside one `db.$transaction`,
  which write a `TripEvent` and an `AuditLog` row. Use optimistic `updateMany where status = old` (409 STALE).
- **Money:** integers in minor units (`toMinor`/`formatMoney`), never floats. Every money movement posts a
  balanced double-entry `postTransaction` (append-only ledger). Payouts are idempotent on
  `trip:{id}:full` via `INSERT … ON CONFLICT DO NOTHING` — never catch a unique violation inside a Postgres
  transaction (it aborts the tx). See `/money-flow`.
- **Business rule:** money always goes through Rihla. The driver is paid **100% of the agreed price
  (`Trip.priceMinor`), no commission, in one payout by Rihla after delivery is confirmed** (agency confirms,
  24 h auto-confirm, admin verifies POD, or admin resolves a dispute). No advance at pickup. A payout is only
  created once Rihla has RECEIVED the money (Collection).
- **Vehicles:** 37 types in `fleet/vehicleTypes.ts` (must match the Prisma `VehicleType` enum). Drivers pick type
  + vehicle number at registration and change them only via a request with a new RC + admin approval. Drivers only
  see and take loads their vehicle can carry (`vehicleFit`: same kind, same or smaller size, weight ≤ capacity).
- **Do not add `loading.tsx`** under agency/driver/admin/lender — it hangs `router.refresh()` in production.
  Navigation feedback comes from the NavPending bar in `components/shell.tsx`.
- Errors to users are plain sentences via `AppError` (`badRequest`, `forbidden`, `notFound`, `conflict`).
- Driver screens are mobile-first (360 px, buttons ≥ 48 px). UI strings go through `i18n/dict.ts`
  (`getT()` on the server, `useT()` on the client); `en` is complete, `ar` covers the shell (RTL).
- Status colours/labels live in `components/status.tsx` — add new statuses there.
- Loads carry optional cargo size (`lengthM/widthM/heightM/pieces`) and `deliveryOtpRequired` (agency's choice; when
  false VERIFY_DELIVERY needs only the POD photo). Agencies keep `ClearingAgent` contacts (sign-up + profile); only the
  assigned driver sees them (`getTripForActor` strips them for others). `Review`: one per side per trip after delivery
  (`reviews/rules.ts`, `reviews/service.ts`).

## Secrets and safety
- `.env` is never committed (gitignored); `.env.example` is committed — **never put real keys in it**.
- Never print secret values (R2 keys, SESSION_SECRET, POSTGRES_PASSWORD). Show names and lengths only.
- The local Postgres superuser password must never be written to any file.
- Config accepts `R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET_NAME` as aliases for
  `S3_*` and derives the R2 endpoint.

## Deploy (CI/CD)
Push to `main` → GitHub Actions `.github/workflows/ci-cd.yml`: test (typecheck, lint, seed, unit, build, seed,
Playwright) → build image `ghcr.io/lebansty/rihla:latest` + `:<sha>` (with GIT_SHA baked in) → deploy job waits
until `https://demo.rihlatrans.tech/api/health` reports the new sha. **The VPS deploys itself** (pull-based):
`/opt/rihla/autodeploy.sh` runs every minute via `rihla-autodeploy.timer`, pulls APP_IMAGE and restarts the app if it
changed. GitHub cannot SSH to the VPS (Hostinger drops it), so don't add SSH steps back. Failed tests = no new
image = nothing deployed. The container runs only `prisma migrate deploy` on start (it never seeds). See `/deploy`.

## Environment quirks
Windows 11 dev box: Bash tool is Git Bash; PowerShell also available. Node 26 LTS everywhere (local, CI, Docker `node:26-alpine`).
No `gh` CLI — check CI via the user (Actions tab) or by SSH-ing to the server.
