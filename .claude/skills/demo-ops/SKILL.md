---
name: demo-ops
description: Run and reset the Rihla investor demo locally or in production — demo accounts, OTP, seeding/reset, the 9-step demo script, simulated lender timings, R2 storage checks. Use when preparing a demo, reproducing a user-reported demo issue, or reseeding data.
---

# Demo operations

## Demo mode (`DEMO_MODE=true`)
- The OTP is always `123456`; one-tap demo logins appear on `/login`; `/investor` is public (still behind the
  site password in production); the admin "Reset demo" button is enabled.
- Demo users (`src/modules/admin/demoAccounts.ts`): Agency +919000000001 (Saffron Lane Traders), Driver
  +919000000002 (Arjun Rao), Admin +919000000099, Lender +919000000098 (Demo Finance Partner desk).
- Timings (env): `DRAWDOWN_AUTO_APPROVE_MS=2000`, `PAYOUT_AUTO_COMPLETE_MS=3000`, `SIMULATION_SECONDS=60`,
  `CONFIRM_WINDOW_HOURS=24`.

## Data
- `npm run seed` / Reset demo deletes ALL activity (loads, trips, bids, payments, ledger, audit, OTPs) and the demo
  accounts (ids `usr_demo_` / `org_demo_` / `drv_demo_`), but KEEPS real sign-ups with their documents, credit limits
  and vehicle requests (`wipeDemoData` in seed.ts). It then re-creates: 3 verified agencies + 1 pending, 7 verified drivers + 1 pending, credit
  lines, ~40 trips over 8 weeks (India corridors + Dubai–Abu Dhabi, hard-coded polylines, no network needed),
  and SAMPLE-stamped placeholder documents uploaded to storage. Code: `src/modules/admin/seed.ts`.
- Production seeds only when the DB is empty (`seed:if-empty` on container start). To reset live data, ask the
  user to press admin → Reset demo, or run
  `ssh -i ~/.ssh/rihla_deploy_ci deploy@191.215.57.23 'docker exec rihla-app-1 npm run seed'` (confirm first:
  it deletes all live data).

## The demo script (`e2e/demo.spec.ts`)
1. Investor dashboard. 2. The agency posts Mumbai→Pune ₹28,000 with Pay Later 30 days (key facts + OTP).
3. The driver accepts → credit drops, the loan is approved. 4. Pickup OTP → no payment yet ("Pending").
5. Simulate trip → the marker moves live with an ETA. 6. Delivery OTP + POD photo. 7. The agency confirms → the
partner disburses to Rihla (`DFP-DSB-…`) and Rihla pays the driver 100% (`RIH-UTR-…`). 8. The agency repays → credit is restored. 9. Admin: approve the pending driver,
fleet map, payments ledger.

## Storage
- Production and local both use Cloudflare R2 (bucket `rihla`) via the `R2_*` env names. Files are private;
  the app serves 5-minute presigned GET URLs. Local fallback: `.uploads/` when no S3/R2 vars are set.
- Check uploads don't land on local disk in prod:
  `docker exec rihla-app-1 sh -c "find /app/.uploads -type f | wc -l"` → 0.

## Maps
OSRM/Nominatim public demo servers via `/api/geo/*` (1 req/s, cached; straight-line × 1.3 fallback if OSRM
fails). They are fine for demos and rate-limited for anything more.
