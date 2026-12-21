import "server-only";
import { processDueDrawdowns, refreshDueStatuses } from "@/modules/credit/service";
import { processPayouts } from "@/modules/payments/service";
import { processCollections } from "@/modules/payments/collections";
import { autoConfirmDeliveries } from "@/modules/trips/service";

/**
 * In-process background worker (single VPS deployment). Every second it:
 *  - auto-approves Pay Later loans after the demo "processing" delay (lender adapter),
 *  - completes the finance partner's disbursements to Rihla, reconciles Tabby checkouts / captures / refunds,
 *  - completes simulated payouts (Rihla → driver) / polls real test-mode payouts, retries undispatched ones,
 *  - auto-confirms deliveries after the confirmation window,
 *  - moves loans to DUE / OVERDUE.
 * All work is driven by rows in the database, so a restart simply picks up where it left off.
 */
const g = globalThis as unknown as { __rihlaWorker?: NodeJS.Timeout; __rihlaWorkerBusy?: boolean; __rihlaTick?: number };

export async function tick(): Promise<void> {
  if (g.__rihlaWorkerBusy) return;
  g.__rihlaWorkerBusy = true;
  try {
    await processDueDrawdowns();
    await processCollections();
    await processPayouts();
    g.__rihlaTick = (g.__rihlaTick ?? 0) + 1;
    if (g.__rihlaTick % 30 === 0) {
      await autoConfirmDeliveries();
      await refreshDueStatuses();
    }
  } catch (e) {
    console.error("[worker] tick failed", e);
  } finally {
    g.__rihlaWorkerBusy = false;
  }
}

export function startWorker(): void {
  if (g.__rihlaWorker) return;
  g.__rihlaWorker = setInterval(() => void tick(), 1000);
  console.log("[worker] started");
}
