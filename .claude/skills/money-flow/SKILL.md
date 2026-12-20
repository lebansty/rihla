---
name: money-flow
description: Rules and map for Rihla's simulated money — Pay Later drawdowns, driver payouts, the double-entry ledger, lender adapters, fees and idempotency. Use before touching credit, payments, ledger or anything that moves or displays money.
---

# Money flow

Everything is simulated, and Rihla never holds funds. The ledger is a memo ledger mirroring the finance
partner's books. Screens that show money carry `<SimulatedBadge />`.

## Lifecycle (Pay Later trip)
1. The agency posts a load with Pay Later and a tenor (30/45/60 days). `assertCanFinance` checks the credit line.
2. The driver accepts → `createDrawdown` (REQUESTED). The worker dispatches it to the lender adapter; the
   simulated lender approves after `DRAWDOWN_AUTO_APPROVE_MS` → `approveDrawdown` → **APPROVED**, which posts:
   `Dr LOAN_RECEIVABLE:<org> (principal+fee) / Cr DRIVER_PAYABLE:<trip> (principal) / Cr PARTNER_FEE_INCOME (fee)`.
   Pickup is blocked while the loan is still REQUESTED (409 FINANCE_PENDING).
3. No money moves at pickup.
4. Delivery is confirmed (agency confirms / 24 h auto-confirm / admin verifies POD / admin resolves a dispute)
   → `releaseDriverPayment` in `trips/service.ts` → `createPayoutInstruction` (stage `FULL`, 100% of the price).
5. The worker `dispatchPayout`s it (atomic claim PENDING→PROCESSING); `completePayout` → PAID with a
   `DFP-UTR-######` ref, posting `Dr DRIVER_PAYABLE:<trip> / Cr PARTNER_SETTLEMENT`. The loan becomes
   **DRIVER_PAID**, the trip closes, and the due date = delivery date + tenor.
6. `refreshDueStatuses` → DUE / OVERDUE. The agency repays → **REPAID**:
   `Dr PARTNER_SETTLEMENT / Cr LOAN_RECEIVABLE:<org>`, and credit is restored.
7. Cancelling before pickup → CANCELLED with a reversal entry.

Loan states: `credit/drawdownMachine.ts`. Trip states: `trips/stateMachine.ts`. Fees: `credit/fees.ts`
(`FEE_BPS_30/45/60` in config). Credit maths: `credit/math.ts`.

## Hard rules
- Amounts are **integers in minor units** (paise, fils, halalas). Use `toMinor`, `applyBps`, `formatMoney` from
  `lib/money.ts`. Never use floats for stored amounts.
- Every money movement calls `postTransaction(tx, …)` (`ledger/service.ts`) **in the same transaction** as
  the status change. Its lines must balance (`assertBalanced` throws otherwise). The ledger is append-only:
  correct with a reversal, never an UPDATE or DELETE.
- Payout idempotency: the unique `idempotencyKey = trip:{id}:full` (`payoutKey`). Create with
  `createMany({ skipDuplicates: true })` (INSERT … ON CONFLICT DO NOTHING), then read back.
  **Never rely on catching P2002 inside `$transaction`**: Postgres aborts the transaction (error 25P02).
  The same key is sent to the lender as `X-Payout-Idempotency`.
- Status changes use guarded `updateMany({ where: { id, status: old } })` so concurrent workers can't
  double-apply.
- Lender access only from the `payments`/`credit` modules, via `lender()` (`payments/lender/index.ts`).
  `LENDER_ADAPTER=simulated` (default) or `razorpayx_test` (payouts only, test keys; RazorpayX needs a
  registered business, so it is unused today).

## Tests to keep green
`credit/*.test.ts`, `ledger/balance.test.ts`, `payments/idempotency.test.ts` (needs a seeded DB; run 5× for
race changes), `payments/lender/razorpayx.test.ts`, and the payment assertions in `e2e/demo.spec.ts`
(₹28,000 Mumbai→Pune, "Driver payment (100%)", `DFP-UTR-`).
