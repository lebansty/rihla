"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, Input, Label } from "@/components/ui/primitives";
import { OtpInput } from "@/components/forms";
import { BidStatusChip } from "@/components/status";
import { api } from "@/lib/client/api";
import { toast } from "@/components/toast";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { RatingBadge } from "@/components/reviews";

export interface BidRow {
  id: string;
  amountMinor: number;
  currency: string;
  note: string | null;
  status: string;
  driverName: string;
  company: string | null;
  vehicle: string;
  completedTrips: number;
  rating: { average: number | null; count: number };
}

type AwardResult =
  | { status: "AWARDED"; tripId: string }
  | { status: "NEEDS_KEY_FACTS"; keyFacts: { principalMinor: number; feeMinor: number; feeBps: number; totalRepayableMinor: number; tenorDays: number }; currency: string }
  | { status: "NEEDS_TOP_UP"; topUpMinor: number; currency: string }
  | { status: "NEEDS_EMAIL" }
  | { status: "REDIRECT"; url: string }
  | { status: "TABBY_REJECTED"; message: string };

/** The agency's bid list with Award, including the re-confirmation steps for bids above the posted price. */
export function BidList({ loadId, bids, postedMinor, method, open }: { loadId: string; bids: BidRow[]; postedMinor: number; method: string; open: boolean }) {
  const router = useRouter();
  const [active, setActive] = useState<string | null>(null);
  const [step, setStep] = useState<AwardResult | null>(null);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function award(bidId: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError(null);
    setActive(bidId);
    try {
      const res = await api<AwardResult>(`/api/loads/${loadId}/bids/${bidId}/award`, { json: extra });
      if (res.status === "REDIRECT") {
        window.location.assign(res.url);
        return;
      }
      if (res.status === "AWARDED") {
        toast.success("Bid awarded · the driver has been told");
        setStep(null);
        setActive(null);
        router.refresh();
      } else if (res.status === "TABBY_REJECTED") {
        setError(res.message);
        setStep(null);
      } else setStep(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const live = bids.filter((b) => b.status === "ACTIVE" || b.status === "AWARD_PENDING_PAYMENT");
  const closed = bids.filter((b) => !live.includes(b));
  if (bids.length === 0) return <p className="text-sm text-slate-500">{open ? "No bids yet. Drivers with a matching vehicle can accept your price or bid their own." : "No bids were placed."}</p>;

  return (
    <div className="space-y-3" data-testid="bid-list">
      {[...live, ...closed].map((b) => {
        const diff = b.amountMinor - postedMinor;
        const above = diff > 0;
        const isActive = active === b.id && step;
        return (
          <div key={b.id} className={cn("rounded-lg border p-3", b.status === "AWARDED" ? "border-emerald-300 bg-emerald-50/40" : "border-navy-100")} data-testid="bid-row">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {b.driverName} <RatingBadge rating={b.rating} />
                </p>
                <p className="text-xs text-slate-500">
                  {b.company ?? "Owner-driver"} · {b.vehicle} · {b.completedTrips} completed trip{b.completedTrips === 1 ? "" : "s"}
                </p>
              </div>
              <div className="text-end">
                <p className="text-lg font-bold tabular-nums" data-testid="bid-amount">{formatMoney(b.amountMinor, b.currency)}</p>
                <p className={cn("text-xs tabular-nums", diff < 0 ? "text-emerald-700" : diff > 0 ? "text-amber-700" : "text-slate-500")}>
                  {diff === 0 ? "Your price" : `${diff < 0 ? "−" : "+"}${formatMoney(Math.abs(diff), b.currency)} vs your price`}
                </p>
              </div>
            </div>
            {b.note && <p className="mt-2 rounded bg-navy-50 px-2 py-1 text-sm text-slate-700">“{b.note}”</p>}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <BidStatusChip status={b.status} />
              {open && b.status !== "LOST" && b.status !== "WITHDRAWN" && !isActive && (
                <div className="flex items-center gap-2">
                  {above && <span className="text-xs text-amber-700">{method === "PAY_LATER" ? "Needs new key facts + OTP" : method === "TABBY" ? "Needs a new Tabby payment" : "Needs a top-up payment"}</span>}
                  <Button size="sm" variant="brand" loading={busy && active === b.id} disabled={busy} onClick={() => award(b.id)} data-testid="award-bid">
                    {b.status === "AWARD_PENDING_PAYMENT" ? "Pay & award" : "Award"}
                  </Button>
                </div>
              )}
            </div>

            {isActive && step?.status === "NEEDS_KEY_FACTS" && (
              <div className="mt-3 space-y-2 rounded-lg border-2 border-navy-900 p-3 text-sm" data-testid="award-key-facts">
                <p className="font-semibold">New key facts — Rihla Pay Later</p>
                <dl className="grid grid-cols-2 gap-y-1">
                  <dt className="text-slate-500">Amount financed</dt>
                  <dd className="text-end font-semibold tabular-nums">{formatMoney(step.keyFacts.principalMinor, step.currency)}</dd>
                  <dt className="text-slate-500">Finance fee ({(step.keyFacts.feeBps / 100).toFixed(2)}%, {step.keyFacts.tenorDays} days)</dt>
                  <dd className="text-end tabular-nums">{formatMoney(step.keyFacts.feeMinor, step.currency, { decimals: true })}</dd>
                  <dt className="font-semibold">Total repayable</dt>
                  <dd className="text-end font-bold tabular-nums">{formatMoney(step.keyFacts.totalRepayableMinor, step.currency, { decimals: true })}</dd>
                </dl>
                {!otpSent ? (
                  <Button
                    size="lg"
                    variant="brand"
                    className="w-full"
                    onClick={async () => {
                      try {
                        const r = await api<{ sentTo: string }>("/api/loads/key-facts/otp", { method: "POST", success: "Code sent" });
                        setOtpSent(r.sentTo);
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                    data-testid="award-send-otp"
                  >
                    Send OTP to accept
                  </Button>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="award-otp">Enter the code sent to {otpSent}</Label>
                    <OtpInput id="award-otp" value={otp} onChange={setOtp} />
                    <Button size="lg" variant="brand" className="w-full" disabled={otp.length !== 6} loading={busy} onClick={() => award(b.id, { otp })} data-testid="award-confirm-otp">
                      Accept & award
                    </Button>
                  </div>
                )}
              </div>
            )}
            {isActive && step?.status === "NEEDS_TOP_UP" && (
              <div className="mt-3 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm" data-testid="award-top-up">
                <p>
                  This bid is {formatMoney(step.topUpMinor, step.currency)} above what you paid Rihla. Pay the difference to Rihla (simulated) to award it.
                </p>
                <Button size="lg" variant="brand" className="w-full" loading={busy} onClick={() => award(b.id, { confirmTopUp: true })} data-testid="award-pay-top-up">
                  Pay {formatMoney(step.topUpMinor, step.currency)} & award
                </Button>
              </div>
            )}
            {isActive && step?.status === "NEEDS_EMAIL" && (
              <div className="mt-3 space-y-2 text-sm">
                <Label htmlFor="award-email">Your email for the Tabby payment</Label>
                <Input id="award-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <Button size="lg" variant="brand" className="w-full" disabled={!/^\S+@\S+\.\S+$/.test(email)} loading={busy} onClick={() => award(b.id, { buyerEmail: email.trim() })}>
                  Continue to Tabby
                </Button>
              </div>
            )}
            {isActive && (
              <button type="button" className="mt-2 text-xs text-slate-500 underline" onClick={() => { setStep(null); setActive(null); setOtp(""); setOtpSent(null); }}>
                Cancel
              </button>
            )}
          </div>
        );
      })}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

/** Tabby load still waiting for payment: retry the checkout. */
export function TabbyRetry({ loadId }: { loadId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button
        size="lg"
        variant="brand"
        loading={busy}
        data-testid="tabby-retry"
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ redirect: string | null; rejection: string | null }>(`/api/loads/${loadId}/tabby`, { json: {} });
            if (r.redirect) window.location.assign(r.redirect);
            else setError(r.rejection ?? "Tabby is not available for this order.");
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Try Tabby again
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
