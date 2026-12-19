-- Drivers are now paid 100% in a single payout after delivery is confirmed.
-- The 70% advance at pickup is removed.
--
-- Rows from the old flow are migrated as follows:
--   * loans that had only the advance paid go back to APPROVED (their full payout follows delivery),
--   * advance payout rows are removed (ledger history stays, it is append-only),
--   * balance payouts become FULL payouts.
-- For clean demo data, run "Reset demo" (admin) or `npm run seed` after upgrading.

UPDATE "Drawdown" SET "status" = 'APPROVED' WHERE "status" = 'ADVANCE_PAID';
DELETE FROM "PayoutInstruction" WHERE "stage" = 'ADVANCE';
UPDATE "PayoutInstruction" SET "idempotencyKey" = replace("idempotencyKey", ':balance', ':full');

-- DrawdownStatus: drop ADVANCE_PAID, rename BALANCE_PAID -> DRIVER_PAID
ALTER TYPE "DrawdownStatus" RENAME VALUE 'BALANCE_PAID' TO 'DRIVER_PAID';
ALTER TYPE "DrawdownStatus" RENAME TO "DrawdownStatus_old";
CREATE TYPE "DrawdownStatus" AS ENUM ('REQUESTED', 'APPROVED', 'DRIVER_PAID', 'DUE', 'REPAID', 'OVERDUE', 'CANCELLED', 'REJECTED');
ALTER TABLE "Drawdown" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Drawdown" ALTER COLUMN "status" TYPE "DrawdownStatus" USING ("status"::text::"DrawdownStatus");
ALTER TABLE "Drawdown" ALTER COLUMN "status" SET DEFAULT 'REQUESTED';
DROP TYPE "DrawdownStatus_old";

-- PayoutStage: a single FULL stage
CREATE TYPE "PayoutStage_new" AS ENUM ('FULL');
ALTER TABLE "PayoutInstruction" ALTER COLUMN "stage" TYPE "PayoutStage_new" USING ('FULL'::"PayoutStage_new");
DROP TYPE "PayoutStage";
ALTER TYPE "PayoutStage_new" RENAME TO "PayoutStage";
