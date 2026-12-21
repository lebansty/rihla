import { Check, Circle } from "lucide-react";
import type { TripEvent } from "@prisma/client";
import { TRIP_STATUS_STYLE } from "@/components/status";
import { formatDateTime } from "@/lib/format";
import { TRIP_TIMELINE } from "@/modules/trips/stateMachine";
import { cn } from "@/lib/utils";

/** Progress through the main status path. */
export function StatusStepper({ status }: { status: string }) {
  const idx = TRIP_TIMELINE.indexOf(status as (typeof TRIP_TIMELINE)[number]);
  const off = status === "CANCELLED" || status === "DISPUTED";
  return (
    <ol className="flex w-full items-center gap-1 overflow-x-auto pb-1">
      {TRIP_TIMELINE.map((s, i) => {
        const done = !off && i <= idx;
        return (
          <li key={s} className="flex min-w-fit flex-1 items-center gap-1">
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold", done ? "bg-brand-500 text-white" : "bg-navy-50 text-slate-400")}>{done ? <Check className="size-3.5" /> : i + 1}</span>
            <span className={cn("whitespace-nowrap text-xs", done ? "font-semibold text-navy-900" : "text-slate-400", i === idx && "text-brand-700")}>{TRIP_STATUS_STYLE[s].label}</span>
            {i < TRIP_TIMELINE.length - 1 && <span className={cn("mx-1 h-px min-w-3 flex-1", done && i < idx ? "bg-brand-500" : "bg-navy-100")} />}
          </li>
        );
      })}
    </ol>
  );
}

const MONEY_EVENTS = ["FINANCE_REQUESTED", "FINANCE_APPROVED", "FINANCE_REJECTED", "DISBURSEMENT_REQUESTED", "FUNDS_RECEIVED", "REFUNDED", "TABBY_AUTHORIZED", "TABBY_REJECTED", "TABBY_CLOSED", "TOP_UP_PAID", "PAYOUT_INSTRUCTED", "DRIVER_PAID", "LOAN_REPAID"];

export function EventTimeline({ events, timezone }: { events: TripEvent[]; timezone: string }) {
  return (
    <ol className="relative ms-2 border-s border-navy-100">
      {[...events].reverse().map((e) => {
        const money = MONEY_EVENTS.includes(e.type);
        const color = e.toStatus ? TRIP_STATUS_STYLE[e.toStatus]?.hex : money ? "#059669" : "#94a3b8";
        return (
          <li key={e.id} className="mb-4 ms-4">
            <span className="absolute -start-[7px] mt-1 flex size-3.5 items-center justify-center rounded-full bg-white ring-2" style={{ ["--tw-ring-color" as string]: color }}>
              <Circle className="size-2" style={{ color, fill: color }} />
            </span>
            <p className="text-sm font-medium">
              {e.toStatus ? TRIP_STATUS_STYLE[e.toStatus]?.label : e.type.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
              {money && <span className="ms-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">money</span>}
            </p>
            {e.note && <p className="text-sm text-slate-600">{e.note}</p>}
            <p className="text-xs text-slate-400">{formatDateTime(e.createdAt, timezone)}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function OtpDisplay({ label, code, help, testId }: { label: string; code: string; help: string; testId?: string }) {
  return (
    <div className="rounded-xl border-2 border-dashed border-brand-400 bg-brand-50 p-4 text-center">
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">{label}</p>
      <p className="my-1 font-mono text-5xl font-extrabold tracking-[0.3em] text-navy-900" data-testid={testId}>
        {code}
      </p>
      <p className="text-xs text-slate-600">{help}</p>
    </div>
  );
}

/** Thumbnail of a stored document; the image is fetched through the authorizing /api/documents route. */
export function DocThumb({ id, mimeType, label }: { id: string; mimeType: string; label: string }) {
  return (
    <a href={`/api/documents/${id}`} target="_blank" rel="noreferrer" className="group block overflow-hidden rounded-lg border border-navy-100 bg-white">
      {mimeType.startsWith("image/") ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/documents/${id}`} alt={label} className="h-28 w-full object-cover transition group-hover:scale-105" />
      ) : (
        <div className="flex h-28 items-center justify-center bg-navy-50 text-sm font-semibold text-navy-700">PDF</div>
      )}
      <p className="truncate px-2 py-1.5 text-xs font-medium">{label}</p>
    </a>
  );
}
