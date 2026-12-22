"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, Navigation, PlayCircle, ShieldCheck, Upload, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card, Label } from "@/components/ui/primitives";
import { FileUpload, OtpInput } from "@/components/forms";
import { PayoutStatusChip, SimulatedBadge } from "@/components/status";
import { LiveTracking } from "@/components/tracking";
import { RouteMap } from "@/components/map";
import { api } from "@/lib/client/api";
import { toast } from "@/components/toast";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { type LatLng } from "@/lib/geo/geo";
import { useT } from "@/lib/i18n/client";
import { LocationSharer } from "./location-sharer";

interface TripData {
  id: string;
  status: string;
  pickupVerified: boolean;
  payLater: boolean;
  financeStatus: string | null;
  pickupAddress: string;
  dropAddress: string;
  pickup: LatLng;
  drop: LatLng;
  route: LatLng[];
  pickupPhotos: string[];
  podPhotos: string[];
  payouts: { stage: string; status: string; amountMinor: number; currency: string; ref: string | null; paidAt: string | null }[];
  agencyPhone: string | null;
}

function mapsLinks(dest: LatLng, label: string) {
  const [lat, lng] = dest;
  return {
    osm: `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=%3B${lat}%2C${lng}#map=12/${lat}/${lng}`,
    geo: `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})`,
  };
}

export function TripFlow({ trip, demo, timezone }: { trip: TripData; demo: boolean; timezone: string }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [navRoute, setNavRoute] = useState<LatLng[] | null>(null);
  const [navFrom, setNavFrom] = useState<LatLng | null>(null);

  async function run(label: string, fn: () => Promise<unknown>, success?: string) {
    setBusy(label);
    setError(null);
    try {
      await fn();
      setOtp("");
      if (success) toast.success(success);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const action = (body: Record<string, unknown>) => api(`/api/trips/${trip.id}/action`, { json: body });

  async function uploadPhoto(kind: "PICKUP_PHOTO" | "POD") {
    if (!photo) return;
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("file", photo, photo.name);
    await run("upload", async () => {
      await api(`/api/trips/${trip.id}/photos`, { form: fd });
      setPhoto(null);
    }, "Photo uploaded");
  }

  function navigateInApp(dest: LatLng) {
    setError(null);
    if (!("geolocation" in navigator)) return setError("This browser can't read your location.");
    setBusy("nav");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const from: LatLng = [pos.coords.latitude, pos.coords.longitude];
        try {
          const r = await api<{ geometry: LatLng[] }>(`/api/geo/route?from=${from[0]},${from[1]}&to=${dest[0]},${dest[1]}`);
          setNavFrom(from);
          setNavRoute(r.geometry);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(null);
        }
      },
      () => {
        setBusy(null);
        setError("Allow location access to show the route from where you are. You can also use the phone's map app link.");
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const NavButtons = ({ dest, label }: { dest: LatLng; label: string }) => {
    const links = mapsLinks(dest, label);
    return (
      <div className="space-y-2">
        <Button size="xl" variant="outline" onClick={() => navigateInApp(dest)} loading={busy === "nav"}>
          <Navigation /> {label}
        </Button>
        <div className="flex justify-center gap-4 text-sm">
          <a href={links.geo} className="inline-flex items-center gap-1 font-semibold text-brand-700 underline">
            Open in phone maps <ExternalLink className="size-3.5" />
          </a>
          <a href={links.osm} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 underline">
            OpenStreetMap <ExternalLink className="size-3.5" />
          </a>
        </div>
        {navRoute && (
          <div className="overflow-hidden rounded-xl border border-navy-100">
            <RouteMap route={navRoute} pickup={navFrom} drop={dest} height={260} />
          </div>
        )}
      </div>
    );
  };

  const payment = trip.payouts.find((p) => p.stage === "FULL");
  const s = trip.status;
  const showMap = ["AT_PICKUP", "IN_TRANSIT", "AT_DROP", "DELIVERED", "POD_VERIFIED", "CLOSED"].includes(s);

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}

      {/* Step 1: go to pickup */}
      {s === "ACCEPTED" && (
        <Card className="space-y-3 p-4">
          <StepTitle n={1} title="Go to pickup" sub={trip.pickupAddress} />
          {trip.payLater && trip.financeStatus === "REQUESTED" && <Alert tone="info">The agency&apos;s trip finance is being approved… Rihla pays you once delivery is confirmed.</Alert>}
          <div className="overflow-hidden rounded-xl border border-navy-100">
            <RouteMap route={trip.route} pickup={trip.pickup} drop={trip.drop} height={220} />
          </div>
          <NavButtons dest={trip.pickup} label={t("driver.navigatePickup")} />
          <Button size="xl" variant="brand" loading={busy === "arrive"} onClick={() => run("arrive", () => action({ action: "ARRIVE_PICKUP" }), "Arrived at pickup")} data-testid="arrived-pickup">
            <CheckCircle2 /> {t("driver.arrivedPickup")}
          </Button>
        </Card>
      )}

      {/* Step 2: pickup code + photos, then start */}
      {s === "AT_PICKUP" && (
        <Card className="space-y-4 p-4">
          <StepTitle n={2} title="Loading" sub={trip.pickupAddress} />
          {!trip.pickupVerified ? (
            <div className="space-y-2">
              <Label htmlFor="pickup-otp">{t("driver.enterPickupOtp")}</Label>
              <OtpInput id="pickup-otp" value={otp} onChange={(v) => setOtp(v.slice(0, 4))} />
              <Button size="xl" loading={busy === "otp"} disabled={otp.length !== 4} onClick={() => run("otp", () => action({ action: "VERIFY_PICKUP", otp }), "Pickup verified · add a photo next")} data-testid="verify-pickup">
                <ShieldCheck /> Verify pickup code
              </Button>
            </div>
          ) : (
            <Alert tone="success">
              <span className="font-semibold">Pickup code verified.</span> Goods loaded.
            </Alert>
          )}
          <PhotoStep label={t("driver.takePhotos")} count={trip.pickupPhotos.length} photo={photo} setPhoto={setPhoto} busy={busy === "upload"} onUpload={() => uploadPhoto("PICKUP_PHOTO")} testId="pickup-photo" />
          {trip.pickupVerified && (
            <div className="space-y-2">
              <Button size="xl" variant="brand" disabled={trip.pickupPhotos.length === 0} loading={busy === "start"} onClick={() => run("start", () => action({ action: "START" }), "Trip started · drive safe")} data-testid="start-trip">
                <PlayCircle /> {t("driver.startTrip")}
              </Button>
              {trip.pickupPhotos.length === 0 && <p className="text-center text-xs text-slate-500">Upload at least one photo to start.</p>}
            </div>
          )}
        </Card>
      )}

      {/* Payment status */}
      {payment && (
        <Card className="space-y-2 p-4" data-testid="driver-payments">
          <div className="flex items-center justify-between">
            <p className="font-semibold">Your payments</p>
            <SimulatedBadge />
          </div>
          <div className="flex items-center justify-between rounded-lg bg-navy-50/60 px-3 py-2">
            <div>
              <p className="font-semibold">
                {t("driver.fullPayment")} · {formatMoney(payment.amountMinor, payment.currency)}
              </p>
              <p className="text-xs text-slate-500">{payment.status === "PAID" ? `${t("driver.paidBy")} · ${payment.ref} · ${formatDateTime(payment.paidAt, timezone)}` : "Rihla is sending your payment…"}</p>
            </div>
            <PayoutStatusChip status={payment.status} />
          </div>
        </Card>
      )}

      {/* Step 3: in transit */}
      {s === "IN_TRANSIT" && (
        <Card className="space-y-3 p-4">
          <StepTitle n={3} title="On the way" sub={trip.dropAddress} />
          <LocationSharer tripId={trip.id} active />
          <NavButtons dest={trip.drop} label={t("driver.navigateDrop")} />
          {demo && (
            <Button size="xl" variant="outline" className="border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100" loading={busy === "sim"} onClick={() => run("sim", () => api(`/api/trips/${trip.id}/simulate`, { method: "POST" }))} data-testid="simulate-trip">
              <Zap /> {t("driver.simulate")}
            </Button>
          )}
          <Button size="xl" variant="brand" loading={busy === "drop"} onClick={() => run("drop", () => action({ action: "ARRIVE_DROP" }), "Arrived at drop")} data-testid="arrived-drop">
            <CheckCircle2 /> {t("driver.arrivedDrop")}
          </Button>
        </Card>
      )}

      {/* Demo shortcut: simulate straight from pickup once the code is verified */}
      {s === "AT_PICKUP" && trip.pickupVerified && demo && trip.pickupPhotos.length > 0 && (
        <Button size="xl" variant="outline" className="border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100" loading={busy === "sim"} onClick={() => run("sim", () => api(`/api/trips/${trip.id}/simulate`, { method: "POST" }))} data-testid="simulate-trip">
          <Zap /> {t("driver.simulate")}
        </Button>
      )}

      {/* Step 4: delivery */}
      {s === "AT_DROP" && (
        <Card className="space-y-4 p-4">
          <StepTitle n={4} title="Deliver" sub={trip.dropAddress} />
          <PhotoStep label={t("driver.uploadPod")} count={trip.podPhotos.length} photo={photo} setPhoto={setPhoto} busy={busy === "upload"} onUpload={() => uploadPhoto("POD")} testId="pod-photo" />
          <div className="space-y-2">
            <Label htmlFor="delivery-otp">{t("driver.enterDeliveryOtp")}</Label>
            <OtpInput id="delivery-otp" value={otp} onChange={(v) => setOtp(v.slice(0, 4))} />
            <Button size="xl" variant="brand" loading={busy === "deliver"} disabled={otp.length !== 4 || trip.podPhotos.length === 0} onClick={() => run("deliver", () => action({ action: "VERIFY_DELIVERY", otp }), "Delivered · Rihla pays you after confirmation")} data-testid="complete-delivery">
              <ShieldCheck /> {t("driver.complete")}
            </Button>
            {trip.podPhotos.length === 0 && <p className="text-center text-xs text-slate-500">Upload the signed delivery note first.</p>}
          </div>
        </Card>
      )}

      {["DELIVERED", "POD_VERIFIED", "CLOSED", "DISPUTED"].includes(s) && (
        <Card className="p-4 text-center">
          <CheckCircle2 className="mx-auto size-10 text-emerald-500" />
          <p className="mt-2 text-lg font-semibold">{s === "DELIVERED" ? "Delivered — waiting for the agency to confirm" : s === "DISPUTED" ? "The agency raised a dispute — Rihla operations will contact you" : "Trip complete"}</p>
          <p className="text-sm text-slate-500">{payment?.status === "PAID" ? "You've been paid by Rihla." : "Rihla pays you once delivery is confirmed."}</p>
        </Card>
      )}

      {s === "CANCELLED" && <Alert tone="warn">This trip was cancelled by the agency.</Alert>}

      {showMap && (
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-600">Trip map</p>
          <LiveTracking tripId={trip.id} status={trip.status} route={trip.route} pickup={trip.pickup} drop={trip.drop} timezone={timezone} height={300} />
        </div>
      )}
    </div>
  );
}

function StepTitle({ n, title, sub }: { n: number; title: string; sub: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-navy-900 text-sm font-bold text-white">{n}</span>
      <div>
        <p className="text-lg font-bold leading-tight">{title}</p>
        <p className="text-sm text-slate-500">{sub}</p>
      </div>
    </div>
  );
}

function PhotoStep({ label, count, photo, setPhoto, busy, onUpload, testId }: { label: string; count: number; photo: File | null; setPhoto: (f: File | null) => void; busy: boolean; onUpload: () => void; testId: string }) {
  return (
    <div className="space-y-2">
      <FileUpload label={`${label}${count ? ` — ${count} uploaded ✓` : ""}`} value={photo} onChange={setPhoto} testId={testId} />
      {photo && (
        <Button size="xl" variant="default" loading={busy} onClick={onUpload} data-testid={`${testId}-upload`}>
          <Upload /> Upload photo
        </Button>
      )}
    </div>
  );
}
