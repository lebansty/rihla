---
name: demo-ops
description: Rihla test data and simulated-money timings — local/CI seeding (`npm run seed`), test accounts, the e2e script, simulated lender timings, R2 storage checks. Use when seeding a local DB, reproducing a flow with test accounts, or explaining why there is no demo on the live site.
---

# Test data and operations

## There is no demo mode any more (since 2026-12-22)
- No DEMO_MODE, no one-tap demo logins, no "Reset demo", no /investor page, no trip simulator, no demo banner.
- The live DB holds only real sign-ups (the demo data was deleted by hand on 2026-12-22). The container never seeds.
- Login codes on the server come by SMS (Twilio Verify). `TEST_OTP_CODE` exists ONLY for local dev, CI and unit tests.
- Payments are still simulated: the finance partner approves Pay Later after `DRAWDOWN_AUTO_APPROVE_MS` and payouts
  complete after `PAYOUT_AUTO_COMPLETE_MS` whenever the adapter is simulated (`adapter.simulated`).

## Local / CI test data
- `npm run seed` wipes all activity and the `usr_demo_` / `org_demo_` / `drv_demo_` fixture accounts, keeps other
  sign-ups, and re-creates fixtures (`src/modules/admin/seed.ts`). It refuses when `NODE_ENV=production`.
- Fixture phones (`admin/demoAccounts.ts`): Agency +919000000001, Driver +919000000002, Admin +919000000099,
  Lender +919000000098. Log in with `TEST_OTP_CODE` (123456 in `.env.example` / CI), with `SMS_PROVIDER=console`.
- Clear the local DB completely: `npx prisma migrate reset --force --skip-seed`.

## The e2e script (`e2e/demo.spec.ts`)
Logs in by phone + test code through `/api/auth/otp` + `/api/auth/login`. Run after `npm run seed`, against a
server started with `SMS_PROVIDER=console TEST_OTP_CODE=123456`. Flow: agency posts Pay Later load → driver accepts →
loan approved → pickup OTP + photo → GPS tracking ETA → POD + delivery OTP → agency confirms → partner disburses,
Rihla pays the driver → agency repays → admin approves a pending driver, fleet map, ledger.

## Storage
- Production and local both use Cloudflare R2 (bucket `rihla`) via the `R2_*` env names. Files are private;
  the app serves 5-minute presigned GET URLs. Local fallback: `.uploads/` when no S3/R2 vars are set.

## Maps
OSRM/Nominatim public servers via `/api/geo/*` (1 req/s, cached; straight-line × 1.3 fallback if OSRM fails).
