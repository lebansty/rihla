import { notFound } from "next/navigation";
import { requirePageActor } from "@/lib/auth/actor";
import { AppError } from "@/lib/http";
import { mockCheckoutFor } from "@/modules/payments/collections";
import { formatMoney } from "@/lib/money";
import { shortPlace } from "@/lib/format";
import { MockDecision } from "./decision";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mock BNPL checkout" };

/** Stands in for Tabby's hosted payment page when TABBY_MODE=mock. Deliberately plain and clearly not Tabby. */
export default async function MockBnplPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor(["AGENCY", "ADMIN"]);
  const { id } = await params;
  let c;
  try {
    c = await mockCheckoutFor(actor, id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  const quarter = Math.ceil(c.amountMinor / 4);
  const open = c.providerStatus === "CREATED" && c.status === "CREATED";
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 p-6">
      <div className="rounded-lg border-2 border-dashed border-amber-400 bg-amber-50 p-3 text-center text-sm font-semibold text-amber-900">Mock BNPL checkout — test only, not Tabby. No real money.</div>
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Pay in 4 · {c.load.agency.name}</p>
          <p className="text-3xl font-extrabold tabular-nums" data-testid="mock-amount">{formatMoney(c.amountMinor, c.currency, { decimals: true })}</p>
          <p className="text-sm text-slate-500">
            Freight {shortPlace(c.load.pickupAddress)} → {shortPlace(c.load.dropAddress)}
            {c.purpose === "AWARD" ? " (higher bid)" : ""}
          </p>
        </div>
        <ol className="grid grid-cols-4 gap-2 text-center text-xs">
          {["Today", "In 1 month", "In 2 months", "In 3 months"].map((when, i) => (
            <li key={when} className="rounded-lg bg-slate-50 p-2">
              <span className="block font-semibold tabular-nums">{formatMoney(i < 3 ? quarter : c.amountMinor - 3 * quarter, c.currency, { decimals: true })}</span>
              <span className="text-slate-500">{when}</span>
            </li>
          ))}
        </ol>
        {open ? (
          <MockDecision collectionId={c.id} />
        ) : (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">This checkout is finished ({c.providerStatus?.toLowerCase() ?? c.status.toLowerCase()}). Go back to Rihla.</p>
        )}
      </div>
      <p className="text-center text-xs text-slate-500">Mirrors the sandbox outcomes: approve → authorized, reject → declined, back to store → expired.</p>
    </main>
  );
}
