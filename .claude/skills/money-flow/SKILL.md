---
name: money-flow
description: Rules and map for Rihla's simulated money — collections into Rihla (agency payment, Tabby, finance-partner disbursement), Pay Later drawdowns, driver payouts by Rihla, bidding prices, the double-entry ledger, adapters, fees and idempotency. Use before touching credit, payments, ledger, bids or anything that moves or displays money.
---

# Money flow

All money is simulated (except a Tabby **sandbox** checkout when `TABBY_MODE=sandbox`). Screens that show money
carry `<SimulatedBadge />`.

**Rule:** money reaches the driver only through Rihla. Rihla first **collects** the freight (a `Collection` row),
then pays the driver **100% of the agreed price (`Trip.priceMinor`), no commission**, in one payout after
delivery is confirmed. No payout is created before the matching collection is RECEIVED.

## Prices
`Load.priceMinor` is the price the agency posted. `Trip.priceMinor` is the agreed price: the posted price on
instant accept, the bid amount when a bid is awarded. Every money path uses `Trip.priceMinor`.

## Payment methods (Load.paymentMethod)
| Method | When Rihla gets the money | Collection |
|---|---|---|
| `DIRECT` ("Pay Rihla now") | at posting (simulated, instant, `RIH-COL-…`) | `AGENCY_DIRECT` / POSTING (`load:{id}:prepay`) |
| `TABBY` (AED/SAR only) | authorized at checkout, **captured when a driver is assigned** | `TABBY` (`load:{id}:tabby:{n}`) |
| `PAY_LATER` | after delivery: the partner disburses the principal to Rihla (`DFP-DSB-…`) | `FINANCE_PARTNER` / DISBURSEMENT (`trip:{id}:disburse`) |

## Ledger postings (`ledger/service.ts` → `Accounts`)
| Event | Debit | Credit |
|---|---|---|
| Direct payment / Tabby capture | `RIHLA_FUNDS_HELD` | `AGENCY_PREPAYMENT:<load>` |
| Pay Later loan approved | `LOAN_RECEIVABLE:<org>` (principal+fee) | `DRIVER_PAYABLE:<trip>` (principal) + `PARTNER_FEE_INCOME` (fee) |
| Partner disbursement received | `RIHLA_FUNDS_HELD` | `PARTNER_SETTLEMENT` |
| Delivery confirmed (Direct/Tabby) | `AGENCY_PREPAYMENT:<load>` | `DRIVER_PAYABLE:<trip>` |
| Payout PAID (Rihla → driver, `RIH-UTR-…`) | `DRIVER_PAYABLE:<trip>` | `RIHLA_FUNDS_HELD` |
| Refund (cancel / lower bid) | `AGENCY_PREPAYMENT:<load>` | `RIHLA_FUNDS_HELD` |
| Agency repays the partner | `PARTNER_SETTLEMENT` | `LOAN_RECEIVABLE:<org>` |

After a closed trip `RIHLA_FUNDS_HELD` and `AGENCY_PREPAYMENT:<load>` net to 0: Rihla keeps nothing.

## Lifecycle
1. Post: Pay Later checks credit + key-facts OTP; Direct records the payment; Tabby creates the trip as
   `AWAITING_PAYMENT` (hidden from drivers) and redirects to the checkout. Authorized → `POSTED`.
2. Driver accepts at the posted price, or bids any price; the agency awards a bid (`marketplace/bids.ts`,
   `bidMachine.ts`). Award **above** the posted price needs re-confirmation: Pay Later → new key facts + OTP,
   Direct → top-up collection (`bid:{id}:topup`), Tabby → new checkout for the bid amount. Below → Direct refunds
   the difference, Tabby captures only the bid amount and closes the rest, Pay Later finances the bid amount.
   `assignDriver` (`marketplace/assign.ts`) does the assignment for both paths.
3. Pay Later: `createDrawdown` → worker → simulated lender approves → APPROVED. Pickup is blocked while the
   loan is REQUESTED (409 FINANCE_PENDING); Direct/Tabby pickup is blocked if Rihla holds less than the price
   (409 PAYMENT_PENDING).
4. Delivery confirmed (agency / 24 h auto / admin POD / dispute resolved) → `releaseDriverPayment`
   (`trips/service.ts`): Pay Later → `requestPartnerDisbursement` → worker `processCollections` →
   `completeDisbursement` (loan → DRIVER_PAID, shown as "Disbursed") → `payDriverFromRihla`;
   Direct/Tabby → release the prepayment → `payDriverFromRihla`.
5. `dispatchPayout` via the **payout rail** (`payments/rail`, `PAYOUT_RAIL=simulated|razorpayx_test`) →
   `completePayout` → PAID, trip CLOSED.
6. Cancel before pickup → drawdown cancelled, Direct refunded, Tabby closed (authorized) or refunded (captured),
   open bids LOST.

## Adapters (server-only, used only from `payments` / `credit`)
- `payments/lender` — the finance partner: `requestDrawdown`, `requestDisbursement`, `getRepaymentStatus`.
  Always simulated.
- `payments/rail` — Rihla's payout account → driver. Simulated (`RIH-UTR-`) or RazorpayX test mode.
- `payments/tabby` — `TABBY_MODE=off|mock|sandbox`. Mock uses `/mock-bnpl/<collectionId>`; sandbox calls
  `api.tabby.ai` with an `sk_test_` key only. Redirects and webhooks are never trusted: `syncTabbyCollection`
  re-reads the payment. Webhook auth = constant-time `X-Auth-Key` check against `TABBY_WEBHOOK_SECRET`.
  Tabby/lender/rail calls happen **after** the DB transaction commits; the worker retries failures.

## Hard rules
- Amounts are **integers in minor units**. Use `toMinor`, `applyBps`, `formatMoney` (`lib/money.ts`).
- Every money movement calls `postTransaction(tx, …)` in the same transaction as the status change; lines must
  balance. The ledger is append-only.
- Idempotency keys are unique columns; create with `createMany({ skipDuplicates: true })` and read back.
  **Never catch P2002 inside `$transaction`** (Postgres aborts it, 25P02).
- Status changes use guarded `updateMany({ where: { id, status: old } })` (machines: `collectionMachine.ts`,
  `bidMachine.ts`, `drawdownMachine.ts`, `trips/stateMachine.ts`).

## Tests to keep green
`credit/*.test.ts`, `ledger/balance.test.ts`, `payments/idempotency.test.ts` (seeded DB; run 5× for race
changes), `payments/moneyflow.test.ts` (Direct + bid + no commission), `payments/collectionMachine.test.ts`,
`payments/tabby/sandbox.test.ts`, `marketplace/bidMachine.test.ts`, `payments/rail/razorpayx.test.ts`, and
`e2e/demo.spec.ts` (₹28,000 Mumbai→Pune, `RIH-UTR-`, `DFP-DSB-`, bidding, Tabby mock, vehicle change).
On Windows run Vitest from `D:\Rihla` (PowerShell): a lower-case `d:` cwd can load Vitest twice ("failed to find
the runner").
