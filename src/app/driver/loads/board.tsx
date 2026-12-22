"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, MapPin, Route as RouteIcon, Weight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input, Textarea } from "@/components/ui/primitives";
import { BidStatusChip } from "@/components/status";
import { LoadsMap } from "@/components/map";
import { EmptyState } from "@/components/states";
import { api } from "@/lib/client/api";
import { formatMoney } from "@/lib/money";
import { formatDateTime, shortPlace } from "@/lib/format";
import { formatDuration, formatKm, type LatLng } from "@/lib/geo/geo";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { useT } from "@/lib/i18n/client";
import { RatingBadge } from "@/components/reviews";

interface LoadCard {
  id: string;
  pickupAddress: string;
  dropAddress: string;
  pickup: LatLng;
  drop: LatLng;
  pickupWindowStart: string;
  weightTonnes: number;
  goodsType: string;
  vehicleType: string;
  priceMinor: number;
  currency: string;
  distanceMeters: number;
  durationSeconds: number;
  agency: string;
  agencyRating: { average: number | null; count: number };
  cargo: string | null;
  deliveryOtpRequired: boolean;
  payLater: boolean;
  openBids: number;
  myBid: { id: string; amountMinor: number; note: string | null; status: string } | null;
}

/** Bottom sheet for placing or changing a bid (any price, above or below the agency's). */
function BidSheet({ load, onClose }: { load: LoadCard; onClose: () => void }) {
  const router = useRouter();
  const major = (m: number) => (m / 100).toString();
  const [amount, setAmount] = useState(load.myBid ? major(load.myBid.amountMinor) : major(load.priceMinor));
  const [note, setNote] = useState(load.myBid?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3 rounded-lg border-2 border-brand-400 bg-brand-50/40 p-3" data-testid="bid-sheet">
      <p className="text-sm font-semibold">{load.myBid ? "Change your bid" : "Your price for this load"}</p>
      <p className="text-xs text-slate-600">The agency offered {formatMoney(load.priceMinor, load.currency)}. Bid any amount; the agency chooses a driver. Rihla pays you the agreed price after delivery.</p>
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold">{load.currency}</span>
        <Input type="number" inputMode="numeric" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 text-lg font-bold" aria-label="Bid amount" data-testid="bid-amount-input" />
      </div>
      <Textarea placeholder="Note for the agency (optional), e.g. can load tonight" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} aria-label="Note" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" size="lg" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          size="lg"
          variant="brand"
          loading={busy}
          disabled={!(Number(amount) > 0)}
          data-testid="submit-bid"
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await api(`/api/loads/${load.id}/bids`, { json: { amount: Number(amount), note: note.trim() || undefined }, success: "Bid placed · the agency will see it" });
              onClose();
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {load.myBid ? "Update bid" : "Send bid"}
        </Button>
      </div>
    </div>
  );
}

/** Every load listed here fits the driver's vehicle (filtered on the server by vehicle kind, size and weight). */
export function LoadsBoard({ loads, canAccept, timezone }: { loads: LoadCard[]; canAccept: boolean; timezone: string }) {
  const t = useT();
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [bidding, setBidding] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; msg: string } | null>(null);

  if (loads.length === 0) return <EmptyState title="No loads for your vehicle right now" body="You only see loads your vehicle can carry. New loads appear here automatically. Keep 'Available for loads' switched on." />;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-navy-100" id="loads-map">
        <LoadsMap loads={loads.map((l) => ({ id: l.id, pickup: l.pickup, drop: l.drop, label: `${shortPlace(l.pickupAddress)} → ${shortPlace(l.dropAddress)}` }))} selected={selected} height={260} />
      </div>
      {loads.map((l) => (
        <Card key={l.id} className={selected === l.id ? "border-brand-500 ring-2 ring-brand-100" : ""} data-testid="load-card" data-load-id={l.id}>
          <div className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-lg font-bold leading-tight">
                  {shortPlace(l.pickupAddress)} → {shortPlace(l.dropAddress)}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {l.agency} <RatingBadge rating={l.agencyRating} />
                </p>
              </div>
              <div className="text-end">
                <p className="text-xl font-extrabold tabular-nums text-navy-900">{formatMoney(l.priceMinor, l.currency)}</p>
                <p className="text-[11px] font-semibold text-emerald-700">Paid by Rihla after delivery</p>
                {l.openBids > 0 && <p className="text-[11px] text-slate-500">{l.openBids} bid{l.openBids === 1 ? "" : "s"} so far</p>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <span className="flex items-center gap-1.5">
                <RouteIcon className="size-4 text-slate-400" /> {formatKm(l.distanceMeters)} · {formatDuration(l.durationSeconds)}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="size-4 text-slate-400" /> {formatDateTime(l.pickupWindowStart, timezone)}
              </span>
              <span className="flex items-center gap-1.5">
                <Weight className="size-4 text-slate-400" /> {l.weightTonnes} t · {l.goodsType}
              </span>
              <span className="text-slate-600">Needs {vehicleLabel(l.vehicleType)}</span>
            </div>
            {l.cargo && <p className="text-sm text-slate-600" data-testid="load-cargo">Size: {l.cargo}</p>}
            {!l.deliveryOtpRequired && <p className="text-xs text-slate-500">No delivery code: deliver with a photo of the signed delivery note.</p>}
            <p className="flex items-start gap-1 text-xs text-slate-500">
              <MapPin className="mt-0.5 size-3 shrink-0" /> {l.pickupAddress}
            </p>
            {l.myBid && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm" data-testid="my-bid">
                <span>
                  Your bid: <span className="font-bold tabular-nums">{formatMoney(l.myBid.amountMinor, l.currency)}</span>
                </span>
                <BidStatusChip status={l.myBid.status} />
              </div>
            )}
            {bidding === l.id ? (
              <BidSheet load={l} onClose={() => setBidding(null)} />
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="lg"
                  variant="brand"
                  disabled={!canAccept}
                  loading={busy === l.id}
                  data-testid="accept-load"
                  onClick={async () => {
                    setBusy(l.id);
                    setError(null);
                    try {
                      const res = await api<{ redirect: string }>(`/api/loads/${l.id}/accept`, { method: "POST", success: "Load accepted · head to pickup" });
                      router.push(res.redirect);
                    } catch (e) {
                      setError({ id: l.id, msg: (e as Error).message });
                      setBusy(null);
                      router.refresh();
                    }
                  }}
                >
                  {t("driver.accept")} {formatMoney(l.priceMinor, l.currency)}
                </Button>
                <Button variant="outline" size="lg" disabled={!canAccept || l.myBid?.status === "AWARD_PENDING_PAYMENT"} onClick={() => setBidding(l.id)} data-testid="place-bid">
                  {l.myBid ? "Edit bid" : "Place bid"}
                </Button>
                {l.myBid?.status === "ACTIVE" && (
                  <Button
                    variant="ghost"
                    size="lg"
                    className="col-span-2"
                    data-testid="withdraw-bid"
                    onClick={async () => {
                      setError(null);
                      try {
                        await api(`/api/loads/${l.id}/bids?bidId=${l.myBid!.id}`, { method: "DELETE", success: "Bid withdrawn" });
                        router.refresh();
                      } catch (e) {
                        setError({ id: l.id, msg: (e as Error).message });
                      }
                    }}
                  >
                    Withdraw bid
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="lg"
                  className="col-span-2"
                  onClick={() => {
                    setSelected(l.id);
                    document.getElementById("loads-map")?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                >
                  {t("driver.viewOnMap")}
                </Button>
              </div>
            )}
            {error?.id === l.id && <p className="text-sm text-red-600">{error.msg}</p>}
          </div>
        </Card>
      ))}
    </div>
  );
}
