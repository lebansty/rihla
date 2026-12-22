"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Clock, FileCheck2, KeyRound, MapPin, Route as RouteIcon, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card, CardContent, CardHeader, CardTitle, Field, Input, Label } from "@/components/ui/primitives";
import { OtpInput } from "@/components/forms";
import { SimulatedBadge } from "@/components/status";
import { PickerMap } from "@/components/map";
import { api } from "@/lib/client/api";
import { toast } from "@/components/toast";
import { formatMoney, toMinor, type Currency } from "@/lib/money";
import { formatDuration, formatKm, type LatLng } from "@/lib/geo/geo";
import { VehicleTypeSelect } from "@/components/vehicle-type-select";
import { capacityFor, vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { cn } from "@/lib/utils";

interface Place {
  address: string;
  lat: number;
  lng: number;
}
interface RouteInfo {
  distanceMeters: number;
  durationSeconds: number;
  geometry: LatLng[];
  source: string;
}
interface KeyFacts {
  currency: string;
  principalMinor: number;
  feeMinor: number;
  feeBps: number;
  totalRepayableMinor: number;
  tenorDays: number;
  indicativeDueDate: string;
  lateFeeBpsPerMonth: number;
}

const LANES: { label: string; pickup: Place; drop: Place; country: string }[] = [
  { label: "Mumbai → Pune", country: "IN", pickup: { address: "Bhiwandi Logistics Park, Mumbai, Maharashtra", lat: 19.2967, lng: 73.0631 }, drop: { address: "Chakan Industrial Area, Pune, Maharashtra", lat: 18.7603, lng: 73.8636 } },
  { label: "Delhi → Jaipur", country: "IN", pickup: { address: "Okhla Industrial Estate, New Delhi, Delhi", lat: 28.5355, lng: 77.271 }, drop: { address: "Sitapura Industrial Area, Jaipur, Rajasthan", lat: 26.7806, lng: 75.8253 } },
  { label: "Chennai → Bengaluru", country: "IN", pickup: { address: "Sriperumbudur SIPCOT, Chennai, Tamil Nadu", lat: 12.9675, lng: 79.9419 }, drop: { address: "Peenya Industrial Area, Bengaluru, Karnataka", lat: 13.0285, lng: 77.5197 } },
  { label: "Ahmedabad → Surat", country: "IN", pickup: { address: "Changodar Industrial Estate, Ahmedabad, Gujarat", lat: 22.9311, lng: 72.4427 }, drop: { address: "Sachin GIDC, Surat, Gujarat", lat: 21.0866, lng: 72.8829 } },
  { label: "Dubai → Abu Dhabi", country: "AE", pickup: { address: "Jebel Ali Free Zone, Dubai, UAE", lat: 25.0118, lng: 55.1131 }, drop: { address: "Mussafah Industrial Area, Abu Dhabi, UAE", lat: 24.3486, lng: 54.5021 } },
];

function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Open the native date/time picker on any click, not only on the small calendar button. */
function openPicker(e: React.MouseEvent<HTMLInputElement>) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    // Some browsers refuse showPicker outside a user gesture; typing still works.
  }
}

/**
 * Pickup / drop field: type to search, pick a result, and the chosen address sits inside the field.
 * The pin button inside the field switches the map below to set this point by tapping.
 */
function PlaceField({
  label,
  marker,
  value,
  onPick,
  onClear,
  onPinMode,
  pinActive,
  countryCode,
  testId,
}: {
  label: string;
  marker: "A" | "B";
  value: Place | null;
  onPick: (p: Place) => void;
  onClear: () => void;
  onPinMode: () => void;
  pinActive: boolean;
  countryCode: string;
  testId: string;
}) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const [results, setResults] = useState<{ label: string; lat: number; lng: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [searched, setSearched] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!editing || q.trim().length < 3) {
      setResults([]);
      setSearched(false);
      return;
    }
    // Debounced; the server additionally throttles Nominatim to 1 request/second.
    timer.current = setTimeout(async () => {
      setBusy(true);
      try {
        const cc = countryCode === "IN" ? "in" : "ae,sa";
        const r = await api<{ results: typeof results }>(`/api/geo/search?q=${encodeURIComponent(q)}&cc=${cc}`);
        setResults(r.results);
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setBusy(false);
        setSearched(true);
      }
    }, 700);
  }, [q, countryCode, editing]);

  const shown = editing ? q : (value?.address ?? "");

  return (
    <div className="relative flex flex-col gap-1.5">
      <Label htmlFor={testId}>{label}</Label>
      <div className="relative">
        <span className={cn("pointer-events-none absolute start-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-xs font-bold text-white", marker === "A" ? "bg-emerald-600" : "bg-red-600")}>{marker}</span>
        <Input
          ref={input}
          id={testId}
          className={cn("h-12 pe-24 ps-11", value && !editing && "font-medium text-navy-900")}
          placeholder="Search address or area (min 3 letters)…"
          value={shown}
          title={value?.address}
          autoComplete="off"
          onChange={(e) => {
            setEditing(true);
            setQ(e.target.value);
          }}
          onFocus={() => {
            setEditing(true);
            setQ("");
            if (results.length) setOpen(true);
          }}
          // Delay so a click on a result lands before the list closes.
          onBlur={() => setTimeout(() => {
            setEditing(false);
            setOpen(false);
          }, 150)}
          onKeyDown={(e) => {
            if (e.key === "Escape") input.current?.blur();
            if (e.key === "Enter") {
              e.preventDefault();
              if (results[0]) {
                onPick({ address: results[0].label, lat: results[0].lat, lng: results[0].lng });
                input.current?.blur();
              }
            }
          }}
          data-testid={testId}
        />
        <div className="absolute end-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
          {busy && <span className="me-1 size-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />}
          {value && !editing && (
            <button type="button" className="flex size-9 items-center justify-center rounded-md text-slate-400 hover:bg-navy-50 hover:text-navy-900" aria-label={`Clear ${label.toLowerCase()}`} onClick={onClear}>
              <X className="size-4" />
            </button>
          )}
          <button
            type="button"
            className={cn("flex size-9 items-center justify-center rounded-md hover:bg-navy-50", pinActive ? "bg-navy-900 text-white hover:bg-navy-800" : "text-brand-600")}
            aria-label={`Pick ${label.toLowerCase()} on the map`}
            title="Pick on the map"
            onClick={onPinMode}
          >
            <MapPin className="size-4" />
          </button>
        </div>
      </div>
      {open && editing && (results.length > 0 || (searched && !busy)) && (
        <ul className="absolute top-full z-[600] mt-1 max-h-64 w-full overflow-auto rounded-lg border border-navy-100 bg-white shadow-lg">
          {results.map((r) => (
            <li key={`${r.lat},${r.lng}`}>
              <button
                type="button"
                className="flex w-full items-start gap-2 px-3 py-2 text-start text-sm hover:bg-brand-50"
                // mousedown fires before the input's blur
                onMouseDown={(e) => {
                  e.preventDefault();
                  onPick({ address: r.label, lat: r.lat, lng: r.lng });
                  setOpen(false);
                  input.current?.blur();
                }}
              >
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" /> {r.label}
              </button>
            </li>
          ))}
          {results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No places found. Try a nearby town or landmark, or pick it on the map.</li>}
        </ul>
      )}
    </div>
  );
}

export function PostLoadForm({ currency, countryCode, credit }: { currency: string; countryCode: string; credit: { bookableMinor: number; availableMinor: number; allowedTenors: number[] } | null }) {
  const router = useRouter();
  const tomorrow = useMemo(() => {
    const d = new Date(Date.now() + 86_400_000);
    d.setHours(9, 0, 0, 0);
    return d;
  }, []);
  const [pickup, setPickup] = useState<Place | null>(null);
  const [drop, setDrop] = useState<Place | null>(null);
  const [pinMode, setPinMode] = useState<"pickup" | "drop">("pickup");
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  const [start, setStart] = useState(localInput(tomorrow));
  const [end, setEnd] = useState(localInput(new Date(tomorrow.getTime() + 3 * 3600_000)));
  const [goodsType, setGoodsType] = useState("");
  const [weight, setWeight] = useState("");
  const [dims, setDims] = useState({ lengthM: "", widthM: "", heightM: "", pieces: "" });
  const [deliveryOtpRequired, setDeliveryOtpRequired] = useState(true);
  const [vehicleType, setVehicleType] = useState("");
  const [price, setPrice] = useState("");
  const canPayLater = !!credit && credit.bookableMinor > 0;
  const [method, setMethod] = useState<"PAY_LATER" | "DIRECT">(canPayLater ? "PAY_LATER" : "DIRECT");
  const [tenor, setTenor] = useState<number>(credit?.allowedTenors[0] ?? 30);
  const [facts, setFacts] = useState<KeyFacts | null>(null);
  const [otpSent, setOtpSent] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const priceMinor = price ? toMinor(Number(price), currency as Currency) : 0;
  const overLimit = method === "PAY_LATER" && !!credit && priceMinor > credit.bookableMinor;

  // Depends on the coordinates only: a pinned point getting its address later must not fetch the route again.
  const [pLat, pLng, dLat, dLng] = [pickup?.lat, pickup?.lng, drop?.lat, drop?.lng];
  useEffect(() => {
    if (pLat == null || pLng == null || dLat == null || dLng == null) {
      setRoute(null);
      return;
    }
    let live = true;
    setRouteBusy(true);
    api<RouteInfo>(`/api/geo/route?from=${pLat},${pLng}&to=${dLat},${dLng}`)
      .then((r) => live && setRoute(r))
      .catch(() => live && setRoute(null))
      .finally(() => live && setRouteBusy(false));
    return () => {
      live = false;
    };
  }, [pLat, pLng, dLat, dLng]);

  /** Map tap: set the point right away, then replace the coordinates with the street address. */
  async function pinAt(which: "pickup" | "drop", lat: number, lng: number) {
    const set = which === "pickup" ? setPickup : setDrop;
    set({ address: `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng });
    try {
      const r = await api<{ label: string }>(`/api/geo/reverse?lat=${lat}&lng=${lng}`);
      set((cur) => (cur && cur.lat === lat && cur.lng === lng ? { ...cur, address: r.label } : cur));
    } catch {
      // Keep the coordinates as the address.
    }
  }

  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));

  useEffect(() => setFacts(null), [price, tenor, method, start]);

  function payload(extra: Record<string, unknown> = {}) {
    return {
      pickup,
      drop,
      pickupWindowStart: new Date(start).toISOString(),
      pickupWindowEnd: new Date(end).toISOString(),
      goodsType,
      weightTonnes: Number(weight),
      lengthM: num(dims.lengthM),
      widthM: num(dims.widthM),
      heightM: num(dims.heightM),
      pieces: num(dims.pieces),
      deliveryOtpRequired,
      vehicleType,
      price: Number(price),
      paymentMethod: method,
      tenorDays: method === "PAY_LATER" ? tenor : undefined,
      ...extra,
    };
  }

  function validate(): string | null {
    if (!pickup || !drop) return "Choose pickup and drop locations";
    if (!goodsType.trim()) return "Describe the goods";
    if (!(Number(weight) > 0)) return "Enter the weight in tonnes";
    if (!vehicleType) return "Choose the vehicle you need";
    if (Number(weight) > (capacityFor(vehicleType) ?? Infinity)) return `A ${vehicleLabel(vehicleType)} carries up to ${capacityFor(vehicleType)} t. Choose a bigger vehicle or lower the weight.`;
    for (const [k, label] of [["lengthM", "Length"], ["widthM", "Width"], ["heightM", "Height"]] as const) {
      const v = num(dims[k]);
      if (v !== undefined && !(v > 0 && v <= 30)) return `${label} must be between 0 and 30 m`;
    }
    const pcs = num(dims.pieces);
    if (pcs !== undefined && !(Number.isInteger(pcs) && pcs > 0)) return "Number of pieces must be a whole number";
    if (!(Number(price) > 0)) return "Enter the price offered";
    if (new Date(end) <= new Date(start)) return "Pickup window end must be after the start";
    if (overLimit) return "The price is more than your available Pay Later credit";
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const v = validate();
    if (v) return setError(v);
    setBusy(true);
    try {
      if (method === "PAY_LATER" && !facts) {
        const f = await api<KeyFacts>("/api/loads/key-facts", { json: { price: Number(price), tenorDays: tenor, pickupDate: new Date(start).toISOString(), durationSeconds: route?.durationSeconds ?? 0 } });
        setFacts(f);
        setBusy(false);
        return;
      }
      const res = await api<{ redirect: string; loadId: string }>("/api/loads", { json: payload(method === "PAY_LATER" ? { keyFactsOtp: otp } : {}) });
      toast.success("Load posted · drivers can see it now");
      router.push(res.redirect);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function sendOtp() {
    setError(null);
    try {
      const r = await api<{ sentTo: string }>("/api/loads/key-facts/otp", { method: "POST", success: "Code sent" });
      setOtpSent(r.sentTo);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const lanes = LANES.filter((l) => l.country === countryCode);

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Route</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {lanes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Popular lanes:</span>
                {lanes.map((l) => (
                  <button
                    key={l.label}
                    type="button"
                    className="rounded-full border border-navy-100 px-3 py-1 text-xs font-semibold hover:border-brand-400 hover:bg-brand-50"
                    onClick={() => {
                      setPickup(l.pickup);
                      setDrop(l.drop);
                    }}
                    data-testid={`lane-${l.label.split(" ")[0].toLowerCase()}`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            )}
            <PlaceField label="Pickup location" marker="A" value={pickup} onPick={setPickup} onClear={() => setPickup(null)} onPinMode={() => { setPinMode("pickup"); document.getElementById("post-map")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} pinActive={pinMode === "pickup"} countryCode={countryCode} testId="pickup-search" />
            <PlaceField label="Drop location" marker="B" value={drop} onPick={setDrop} onClear={() => setDrop(null)} onPinMode={() => { setPinMode("drop"); document.getElementById("post-map")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} pinActive={pinMode === "drop"} countryCode={countryCode} testId="drop-search" />
            <div>
              <p className="mb-2 text-xs text-slate-500">
                Or tap the map to set the <span className="font-semibold text-navy-900">{pinMode === "pickup" ? "A · pickup" : "B · drop"}</span> point. Use the pin in a field to switch.
              </p>
              <div className="overflow-hidden rounded-lg border border-navy-100" id="post-map">
                <PickerMap
                  pickup={pickup ? [pickup.lat, pickup.lng] : null}
                  drop={drop ? [drop.lat, drop.lng] : null}
                  route={route?.geometry ?? []}
                  height={320}
                  onPick={([lat, lng]) => {
                    void pinAt(pinMode, lat, lng);
                    if (pinMode === "pickup") setPinMode("drop");
                  }}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-sm" data-testid="route-summary">
                {routeBusy && <span className="text-slate-500">Calculating route…</span>}
                {route && !routeBusy && (
                  <>
                    <span className="flex items-center gap-1 font-semibold">
                      <RouteIcon className="size-4 text-brand-600" /> {formatKm(route.distanceMeters)}
                    </span>
                    <span className="flex items-center gap-1 font-semibold">
                      <Clock className="size-4 text-brand-600" /> {formatDuration(route.durationSeconds)} drive
                    </span>
                    {route.source === "fallback" && <span className="text-xs text-amber-700">Routing service unavailable — estimate shown</span>}
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Load details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            {/* One per row: side by side the column is too narrow and the browser's calendar button gets clipped.
                Clicking anywhere in the field opens the picker. */}
            <div className="grid gap-3">
              <Field label="Pickup from" htmlFor="start" required>
                <Input id="start" type="datetime-local" value={start} onClick={openPicker} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <Field label="Pickup until" htmlFor="end" required>
                <Input id="end" type="datetime-local" value={end} min={start || undefined} onClick={openPicker} onChange={(e) => setEnd(e.target.value)} />
              </Field>
            </div>
            <Field label="Goods type" htmlFor="goods" required>
              <Input id="goods" placeholder="e.g. FMCG cartons" value={goodsType} onChange={(e) => setGoodsType(e.target.value)} maxLength={80} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Weight (tonnes)" htmlFor="weight" required>
                <Input id="weight" type="number" inputMode="decimal" min="0.1" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} />
              </Field>
              <Field label="Vehicle needed" htmlFor="truck" required>
                <VehicleTypeSelect id="truck" value={vehicleType} onChange={setVehicleType} testId="vehicle-type" />
              </Field>
            </div>
            <fieldset className="grid gap-2 rounded-lg border border-navy-100 p-3">
              <legend className="px-1 text-sm font-medium">
                Cargo size <span className="font-normal text-slate-500">(optional)</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {([["lengthM", "Length"], ["widthM", "Width"], ["heightM", "Height"]] as const).map(([k, l]) => (
                  <Field key={k} label={`${l} (m)`} htmlFor={k}>
                    <Input id={k} type="number" inputMode="decimal" min="0.01" max="30" step="0.01" value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} data-testid={`dim-${k}`} />
                  </Field>
                ))}
              </div>
              <Field label="Number of pieces / packages" htmlFor="pieces">
                <Input id="pieces" type="number" inputMode="numeric" min="1" step="1" placeholder="e.g. 24" value={dims.pieces} onChange={(e) => setDims({ ...dims, pieces: e.target.value })} data-testid="dim-pieces" />
              </Field>
              <p className="text-xs text-slate-500">Helps drivers check the load fits their vehicle.</p>
            </fieldset>
            <Field label={`Price offered (${currency})`} htmlFor="price" required>
              <Input id="price" type="number" inputMode="numeric" min="1" step="1" value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Delivery check</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3" role="radiogroup" aria-label="Delivery check">
            {(
              [
                [true, KeyRound, "Delivery code", "Recommended. You give the receiver a 4-digit code; the driver enters it with the proof of delivery photo.", "delivery-otp-on"],
                [false, FileCheck2, "No code", "The driver completes delivery with a photo of the signed delivery note only. You still confirm delivery before Rihla pays the driver.", "delivery-otp-off"],
              ] as const
            ).map(([on, Icon, title, sub, testId]) => (
              <button
                key={title}
                type="button"
                role="radio"
                aria-checked={deliveryOtpRequired === on}
                onClick={() => setDeliveryOtpRequired(on)}
                className={cn("flex items-start gap-3 rounded-lg border-2 p-3 text-start", deliveryOtpRequired === on ? "border-brand-500 bg-brand-50/50" : "border-navy-100")}
                data-testid={testId}
              >
                <Icon className="mt-0.5 size-5 text-brand-600" />
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-xs text-slate-600">{sub}</span>
                </span>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Payment</CardTitle>
            <SimulatedBadge />
          </CardHeader>
          <CardContent className="grid gap-3">
            <button
              type="button"
              disabled={!canPayLater}
              onClick={() => setMethod("PAY_LATER")}
              className={cn("flex items-start gap-3 rounded-lg border-2 p-3 text-start disabled:opacity-50", method === "PAY_LATER" ? "border-brand-500 bg-brand-50/50" : "border-navy-100")}
              data-testid="method-paylater"
            >
              <Wallet className="mt-0.5 size-5 text-brand-600" />
              <span className="flex-1">
                <span className="block font-semibold">Rihla Pay Later</span>
                <span className="block text-xs text-slate-600">
                  Demo Finance Partner pays Rihla the freight after delivery; Rihla pays the driver. You repay the partner later.{" "}
                  {credit ? `Available for new bookings: ${formatMoney(credit.bookableMinor, currency)}` : "Not enabled for your company yet."}
                </span>
              </span>
            </button>
            {method === "PAY_LATER" && credit && (
              <div className="flex gap-2 ps-1">
                {[30, 45, 60].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={!credit.allowedTenors.includes(d)}
                    onClick={() => setTenor(d)}
                    className={cn("flex-1 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40", tenor === d ? "border-navy-900 bg-navy-900 text-white" : "border-navy-100")}
                  >
                    {d} days
                  </button>
                ))}
              </div>
            )}
            <button type="button" onClick={() => setMethod("DIRECT")} className={cn("flex items-start gap-3 rounded-lg border-2 p-3 text-start", method === "DIRECT" ? "border-brand-500 bg-brand-50/50" : "border-navy-100")} data-testid="method-direct">
              <Banknote className="mt-0.5 size-5 text-navy-600" />
              <span>
                <span className="block font-semibold">Pay Rihla now</span>
                <span className="block text-xs text-slate-600">You pay the freight to Rihla when you post (simulated). Rihla holds it and pays the driver after delivery. Cancel before pickup for a full refund.</span>
              </span>
            </button>
            {overLimit && <Alert tone="warn">This price is more than your available Pay Later credit. Lower the price or choose &quot;Pay Rihla now&quot;.</Alert>}
          </CardContent>
        </Card>

        {facts && method === "PAY_LATER" && (
          <Card className="border-2 border-navy-900" data-testid="key-facts">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Key facts — Rihla Pay Later</CardTitle>
              <SimulatedBadge />
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <dl className="grid grid-cols-2 gap-y-2">
                <dt className="text-slate-500">Amount financed</dt>
                <dd className="text-end font-semibold tabular-nums">{formatMoney(facts.principalMinor, facts.currency)}</dd>
                <dt className="text-slate-500">Finance fee ({(facts.feeBps / 100).toFixed(2)}% for {facts.tenorDays} days)</dt>
                <dd className="text-end font-semibold tabular-nums">{formatMoney(facts.feeMinor, facts.currency, { decimals: true })}</dd>
                <dt className="font-semibold">Total repayable</dt>
                <dd className="text-end text-lg font-bold tabular-nums">{formatMoney(facts.totalRepayableMinor, facts.currency, { decimals: true })}</dd>
                <dt className="text-slate-500">Due date</dt>
                <dd className="text-end font-semibold">Delivery date + {facts.tenorDays} days (≈ {new Date(facts.indicativeDueDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})</dd>
                <dt className="text-slate-500">Late fee</dt>
                <dd className="text-end">{(facts.lateFeeBpsPerMonth / 100).toFixed(1)}% per month on the overdue amount</dd>
                <dt className="text-slate-500">Lender</dt>
                <dd className="text-end">Demo Finance Partner (simulated)</dd>
              </dl>
              <p className="rounded-lg bg-navy-50 p-3 text-xs text-slate-600">
                Once delivery is confirmed, the finance partner pays the freight to Rihla and Rihla pays the driver. You repay the finance partner the total above by the due date.
              </p>
              {!otpSent ? (
                <Button type="button" variant="brand" size="lg" className="w-full" onClick={sendOtp} data-testid="send-key-facts-otp">
                  Send OTP to accept
                </Button>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="kf-otp">Enter the code sent to {otpSent}</Label>
                  <OtpInput id="kf-otp" value={otp} onChange={setOtp} autoFocus />
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" size="xl" variant={method === "PAY_LATER" && facts ? "brand" : "default"} loading={busy} disabled={(method === "PAY_LATER" && !!facts && otp.length !== 6) || overLimit} data-testid="submit-load">
          {method === "PAY_LATER" ? (facts ? "Accept key facts & post load" : "Review key facts") : "Pay Rihla & post load"}
        </Button>
      </div>
    </form>
  );
}
