# Rihla — investor demo

Rihla is a trucking marketplace. Agencies post loads, and verified drivers accept, pick up, carry and deliver them, with live GPS tracking. Drivers can accept the posted price or bid their own, and the agency picks a bid. Money always goes through Rihla: the agency pays Rihla when posting, pays with **Tabby** (pay in 4, AED/SAR loads), or uses **Rihla Pay Later**, where a (simulated) finance partner, *Demo Finance Partner*, pays the freight to Rihla once delivery is confirmed and the agency repays the partner after 30, 45 or 60 days for a flat fee. Rihla then pays the driver 100% of the agreed price in one payout, with no commission. Nothing is paid at pickup.

> **Everything financial is simulated.** No real money moves. Every money screen says so. (In real operation, holding customer money needs a payment licence or a licensed escrow partner.)

Stack:
- Next.js 15 (App Router, TypeScript strict), Tailwind v4 and shadcn-style UI
- Postgres and Prisma
- Leaflet with OpenStreetMap, OSRM and Nominatim
- Server-Sent Events for live tracking
- S3 / Cloudflare R2, or local disk
- Vitest and Playwright
- Installable as a PWA

---

## 1. Run it locally

Requirements: **Node 26+** (LTS) and **PostgreSQL 14+**. Docker is optional.

```bash
npm install
cp .env.example .env            # then edit DATABASE_URL if needed
npx prisma migrate deploy       # create the schema
npm run seed                    # demo data (~40 trips over 8 weeks)
npm run dev                     # http://localhost:3000
```

**Windows notes.**
- Install PostgreSQL from postgresql.org or with `winget install PostgreSQL.PostgreSQL.16`.
- Create the database and user in `psql -U postgres`:
  ```sql
  CREATE ROLE rihla LOGIN PASSWORD 'rihla' CREATEDB;
  CREATE DATABASE rihla OWNER rihla;
  ```
- npm 11 blocks dependency install scripts. If Prisma complains that its engines are missing, run:
  ```bash
  npm install-scripts approve @prisma/client @prisma/engines esbuild prisma
  npm rebuild
  ```

**Postgres via Docker instead:** `docker compose up -d db`, then use `DATABASE_URL=postgresql://rihla:rihla@localhost:5432/rihla` once you have exposed port 5432.

### Demo logins

Open `/login` and use the one-tap buttons. Or enter a phone number; in demo mode the OTP is always **123456**.

| Role   | Phone           | Who                                   |
|--------|-----------------|---------------------------------------|
| Agency | +91 90000 00001 | Priya, Saffron Lane Traders (verified) |
| Driver | +91 90000 00002 | Arjun Rao, 32 ft multi-axle (verified) |
| Admin  | +91 90000 00099 | Rihla operations                      |
| Lender | +91 90000 00098 | Demo Finance Partner desk             |

The seed also creates:
- 2 more verified agencies, one of them in Dubai;
- 1 agency and 1 driver (Vikram Joshi) pending verification;
- 5 more verified drivers.

### Useful scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build && npm start` | Development / production server |
| `npm run seed` | Re-seed the demo data (same as **Admin → Reset demo**): deletes all activity and the demo accounts, keeps real sign-ups |
| `npm test` | Unit tests: state machines, credit maths, fees, ledger balance, payout idempotency (uses the DB), RazorpayX adapter (mocked HTTP) |
| `npm run e2e` | Playwright: runs the whole demo script below, plus authorization checks. Starts `npm run dev` if nothing is listening; set `E2E_BASE_URL` to test a running server. **It resets the demo data.** |
| `npm run typecheck`, `npm run lint` | Strict TS and ESLint (no `any`; module boundaries enforced) |

The first time you run the e2e, install the browser with `npx playwright install chromium`.

---

## 2. The 5-minute demo script

Use two browsers or windows: agency on a laptop, driver on a phone (or a 360 px responsive view).

1. **`/investor`**: the public dashboard (demo mode) shows trips, GMV, Pay Later volume, credit outstanding, on-time repayment, delivery-to-payout time, active trucks, and weekly trips (Pay Later vs direct).
2. **Agency: Post a load.**
   - Tap the *Mumbai → Pune* lane. The OSRM route is drawn.
   - Enter 9 t, *32 ft multi axle*, price 28,000, then choose **Rihla Pay Later → 30 days**.
   - Review the key-facts card (amount, fee 1.5% = ₹420, total, due-date rule, late fee). Send the OTP, enter **123456**, and post.
3. **Driver: Loads → Accept.** Drivers only see loads their vehicle can carry: the same kind of vehicle at the same or a smaller size (a 5 ton open body also sees 1 and 3 ton open-body loads), and never a load heavier than their vehicle's capacity. The driver can also **Place bid** at their own price.
4. **Agency: Load detail** shows the driver.
   - Demo Finance Partner approves the loan in about 2 s. Or switch to the Lender console and press **Approve** — set `DRAWDOWN_AUTO_APPROVE_MS` high if you want to do it by hand.
   - The agency home shows *Available credit* lower by ₹28,000.
5. **Driver: Arrived at pickup** → type the pickup code that the agency sees on screen → take a photo.
   - Nothing is paid yet: *Earnings* shows the trip's ₹28,000 as *Pending*.
6. **Driver: Start trip → Simulate trip.** The server replays the 2-hour route in about 60 s. The agency's map moves live over SSE, and the ETA and "last update" change.
7. **Driver: Arrived at drop** → POD photo → delivery code (shown to the agency).
   - **Agency: Confirm delivery.** Demo Finance Partner disburses ₹28,000 to Rihla (`DFP-DSB-…`) and Rihla pays the driver the full ₹28,000 (100%) with a reference like `RIH-UTR-482913`, on the trip screen and under *Earnings*. The loan's due date is set to delivery date + 30 days.
8. **Agency: Pay Later** shows the amount, fee and due date. **Repay now (simulated)** → *Repaid*, and available credit is restored.
9. **Admin:**
   - **Verification**: open Vikram Joshi's documents (zoom/rotate), then approve.
   - **Live map**: every active truck.
   - **Trips**: the timeline, ledger entries and audit log for any trip.
   - **Payments**: loans, payouts and repayments.
   - **Reset demo** before the next run.

---

## 3. Configuration

Every variable is documented in [`.env.example`](.env.example). The important ones:

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | — | Postgres connection string |
| `SESSION_SECRET` | dev value | **Set a long random value in production** (also signs local file URLs) |
| `DEMO_MODE` | `true` | OTP 123456, demo logins, public `/investor`, auto-approve/auto-pay, Reset demo |
| `OSRM_BASE_URL`, `NOMINATIM_BASE_URL`, `GEO_USER_AGENT` | public OSM servers | Called only from the server, max 1 req/s, cached. If OSRM fails, a straight line × 1.3 is used |
| `S3_*` | empty | Empty → local disk (`LOCAL_UPLOAD_DIR`); filled → S3/R2 with presigned URLs |
| `PAYOUT_RAIL` | `simulated` | Rihla → driver payouts. `razorpayx_test` sends real **test-mode** payouts (see §5) |
| `TABBY_MODE` | `mock` in demo mode | `off`, `mock` (built-in mock checkout) or `sandbox` (needs `TABBY_SECRET_KEY` `sk_test_…`, `TABBY_MERCHANT_CODE`, `TABBY_WEBHOOK_SECRET`) |
| `FEE_BPS_30/45/60` | 150/225/300 | Pay Later fees (basis points) |
| `DRAWDOWN_AUTO_APPROVE_MS`, `PAYOUT_AUTO_COMPLETE_MS`, `SIMULATION_SECONDS` | 2000, 3000, 60 | Demo pacing |

---

## 4. Deploy on a VPS (Docker Compose + Caddy)

Works on x86-64 and ARM64 (Ampere, Graviton or Hetzner CAX), with 2 GB RAM or more.

```bash
# on the VPS (Ubuntu 22.04+)
sudo apt install -y docker.io docker-compose-v2 caddy
git clone <your repo> rihla && cd rihla
cp .env.example .env
#   set SESSION_SECRET, POSTGRES_PASSWORD, APP_URL=https://demo.example.com
docker compose up -d --build        # app on 127.0.0.1:3000, Postgres in a volume
docker compose logs -f app          # first boot runs migrations and seeds demo data
```

- The app container runs `prisma migrate deploy`, then seeds **only if the database is empty**, then starts Next.js.
- Uploaded files go in the `uploads` volume unless S3/R2 is configured.
- The background worker (auto-approve, payouts, auto-confirm, due dates) runs inside the app process. Run **one** app replica, or set `DISABLE_WORKER=true` on the extra ones.

**HTTPS with Caddy:** point your domain's DNS at the VPS, then

```bash
sudo cp Caddyfile.example /etc/caddy/Caddyfile   # edit the domain
sudo systemctl reload caddy
```

`flush_interval -1` in the Caddyfile is required so live tracking (SSE) is not buffered. HTTPS is also required for the PWA install prompt and for phone GPS.

Re-seed at any time with **Admin → Reset demo**, or `docker compose exec app npm run seed`.

### Switching file storage to Cloudflare R2

1. In Cloudflare, go to **R2 → Create bucket** (for example `rihla-demo`), then **Manage R2 API tokens → Create token** with *Object Read & Write* on that bucket.
2. Set in `.env`:
   ```
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_BUCKET=rihla-demo
   S3_ACCESS_KEY_ID=...
   S3_SECRET_ACCESS_KEY=...
   ```
3. `docker compose up -d` (or restart the dev server), then **Reset demo** so the sample documents are written to R2.

Notes:
- The bucket stays private. Files are only ever served through 5-minute presigned GET URLs, issued after the server checks that the viewer owns the file or is an admin.
- Uploads are validated on the server (magic bytes: JPG/PNG/PDF; max 5 MB) before they are written.
- AWS S3 works the same way: leave `S3_ENDPOINT` empty and set a real region.

---

## 5. RazorpayX test mode (optional)

1. Create a RazorpayX account and switch the dashboard to **Test mode**. Copy the API key id/secret (`rzp_test_…`) and the test **account number**.
2. Set `PAYOUT_RAIL=razorpayx_test` and the three `RAZORPAYX_*` variables, then restart.

What changes:
- **Payouts.** Rihla's single full payout to the driver becomes a real *test* payout. The adapter creates a contact, a fund account (VPA `success@razorpay`, which always succeeds in test mode) and a payout, with the `X-Payout-Idempotency` header set to Rihla's key `trip:{id}:{stage}`. The worker polls the payout status, and the UTR from Razorpay replaces the simulated reference.
- **Loans.** Drawdown approval and repayment stay simulated: RazorpayX has no lending API.
- **Safety.**
  - Live keys (`rzp_live_…`) are refused.
  - Non-INR payouts (GCC trips) fail cleanly with a clear message.

The adapter is covered by unit tests with mocked HTTP. **It has not been run against the real RazorpayX sandbox** (see Known limitations).

---

## 6. Architecture

```
src/app/            pages (agency/, driver/, admin/, lender/, investor/, login, register) and api/ route handlers
src/modules/<m>/    service.ts = the module's public API; schemas.ts = zod; pure logic + *.test.ts
   identity  fleet  marketplace  trips  tracking  credit  payments(+lender adapters)  ledger  documents  notifications  admin
src/lib/            config (env via zod), money (integer minor units), auth (jose JWT cookie), storage, geo, i18n, http
src/server/worker   in-process job loop (1 s tick), started from instrumentation.ts
prisma/             schema, migrations, seed
e2e/                Playwright demo script
```

**Rules that matter:**
- **Authorization on the server, everywhere.** Middleware only redirects. Every route handler and page calls `requireActor` / `requirePageActor` and checks that the user owns the resource. Cross-tenant access returns 403 (covered by the e2e).
- **Module boundaries.** Pages and components may not import Prisma or the lender adapters directly; ESLint `no-restricted-imports` enforces this. Modules talk to each other through `service.ts`.
- **State machines.** `trips/stateMachine.ts` and `credit/drawdownMachine.ts` are pure transition tables, and every change goes through them. Each transition writes a `TripEvent` and an `AuditLog` row with before/after values, using a guarded `updateMany`, so two concurrent writers can't both win.
- **Money.**
  - Amounts are integer minor units with a currency and `countryCode` on every business record; all timestamps are UTC.
  - Fees come from config.
  - A double-entry memo ledger (`ledger_entries`) records drawdown, driver payout, fee and repayment. Every transaction is checked to balance.
- **Idempotent payouts.** `PayoutInstruction.idempotencyKey` is unique (`trip:{tripId}:full`). Dispatch claims a row atomically (PENDING → PROCESSING), so retries and double clicks never pay twice.
- **Driver paid only after delivery.** The single 100% payout is created only when delivery is confirmed: by the agency, by auto-confirm after `CONFIRM_WINDOW_HOURS`, or by admin (POD check or dispute resolution). Nothing is paid at pickup.
- **LenderAdapter** interface (`payments/lender/types.ts`), with `SimulatedLenderAdapter` (Demo Finance Partner) and `RazorpayXTestAdapter`.
- **Tracking.**
  - The driver's phone sends batched GPS pings: every 15 s or 100 m, queued offline in localStorage and retried.
  - The agency's map uses SSE (`/api/trips/:id/stream`) and falls back to 5 s polling.
  - ETA = remaining OSRM distance along the route ÷ recent average speed.
  - *Simulate trip* is done on the server, by writing future-timestamped pings, so it keeps going even if the phone locks.

---

## 7. Known limitations

- **Simulated finance only.** There is no real lender; KYC/credit checks are manual admin decisions.
- **RazorpayX adapter not verified against the sandbox.** It has mocked unit tests only, because no test keys were available during the build.
- **SMS is console-only** (`ConsoleSmsProvider` prints OTPs to the server log). Plug a real `SmsProvider` in `modules/identity/sms.ts`.
- **Uploads pass through the server** (to validate type and size) instead of going straight to S3 with a presigned PUT. Downloads do use presigned/signed URLs.
- **Arabic (RTL) is partial.** The shell, navigation and key labels are translated; some secondary text is English only.
- **Single-instance worker.** Background jobs run in the app process (run one replica, or `DISABLE_WORKER=true` on the others).
- **No loading screens in the role areas.** Live screens re-render every few seconds with `router.refresh()`. In production builds of Next 15.5, a `loading.tsx` Suspense boundary around such a page could leave the refresh pending forever, so live status stopped updating. The role areas therefore have no `loading.tsx`; a thin bar at the top shows that navigation is in progress instead.
- The public OSRM/Nominatim servers are for light demo use only. Self-host them for anything more.
