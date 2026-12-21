import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { repaymentLabel, type DrawdownStatus } from "@/modules/credit/drawdownMachine";

/** One colour per status, used consistently across every screen. */
export const TRIP_STATUS_STYLE: Record<string, { label: string; cls: string; hex: string }> = {
  AWAITING_PAYMENT: { label: "Awaiting payment", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200", hex: "#b45309" },
  POSTED: { label: "Posted", cls: "bg-slate-100 text-slate-700", hex: "#64748b" },
  ACCEPTED: { label: "Driver assigned", cls: "bg-indigo-100 text-indigo-700", hex: "#4f46e5" },
  AT_PICKUP: { label: "At pickup", cls: "bg-amber-100 text-amber-800", hex: "#d97706" },
  IN_TRANSIT: { label: "In transit", cls: "bg-brand-100 text-brand-700", hex: "#0fa3a3" },
  AT_DROP: { label: "At drop", cls: "bg-violet-100 text-violet-700", hex: "#7c3aed" },
  DELIVERED: { label: "Delivered", cls: "bg-sky-100 text-sky-800", hex: "#0284c7" },
  POD_VERIFIED: { label: "POD verified", cls: "bg-emerald-100 text-emerald-700", hex: "#059669" },
  CLOSED: { label: "Closed", cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200", hex: "#047857" },
  CANCELLED: { label: "Cancelled", cls: "bg-zinc-100 text-zinc-500 line-through", hex: "#a1a1aa" },
  DISPUTED: { label: "Disputed", cls: "bg-red-100 text-red-700", hex: "#dc2626" },
};

export function TripStatusChip({ status, className, label }: { status: string; className?: string; label?: string }) {
  const s = TRIP_STATUS_STYLE[status] ?? { label: status, cls: "bg-slate-100 text-slate-700" };
  return <Badge className={cn(s.cls, className)}>{label ?? s.label}</Badge>;
}

const LOAN_STYLE: Record<string, string> = {
  Processing: "bg-amber-100 text-amber-800",
  Active: "bg-indigo-100 text-indigo-700",
  Upcoming: "bg-sky-100 text-sky-800",
  Due: "bg-amber-100 text-amber-900",
  Repaid: "bg-emerald-100 text-emerald-700",
  Overdue: "bg-red-100 text-red-700",
  Cancelled: "bg-zinc-100 text-zinc-500",
  Rejected: "bg-red-50 text-red-600",
};

export function LoanStatusChip({ status, raw }: { status: DrawdownStatus; raw?: boolean }) {
  const label = repaymentLabel(status);
  return <Badge className={LOAN_STYLE[label]}>{raw ? (status === "DRIVER_PAID" ? "DISBURSED" : status.replace(/_/g, " ")) : label}</Badge>;
}

const PAYOUT_STYLE: Record<string, string> = {
  PENDING: "bg-slate-100 text-slate-700",
  PROCESSING: "bg-amber-100 text-amber-800",
  PAID: "bg-emerald-100 text-emerald-700",
  FAILED: "bg-red-100 text-red-700",
};

export function PayoutStatusChip({ status }: { status: string }) {
  return <Badge className={PAYOUT_STYLE[status] ?? "bg-slate-100"}>{status === "PAID" ? "Paid" : status === "PROCESSING" ? "Processing" : status === "PENDING" ? "Pending" : "Failed"}</Badge>;
}

const COLLECTION_STYLE: Record<string, { label: string; cls: string }> = {
  CREATED: { label: "Started", cls: "bg-slate-100 text-slate-700" },
  PROCESSING: { label: "Processing", cls: "bg-amber-100 text-amber-800" },
  AUTHORIZED: { label: "Authorized", cls: "bg-indigo-100 text-indigo-700" },
  RECEIVED: { label: "Received by Rihla", cls: "bg-emerald-100 text-emerald-700" },
  REFUNDED: { label: "Refunded", cls: "bg-sky-100 text-sky-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-zinc-100 text-zinc-500" },
  FAILED: { label: "Failed", cls: "bg-red-100 text-red-700" },
};

/** Money coming INTO Rihla (agency payment, Tabby, finance partner disbursement). */
export function CollectionStatusChip({ status }: { status: string }) {
  const s = COLLECTION_STYLE[status] ?? { label: status, cls: "bg-slate-100" };
  return <Badge className={s.cls}>{s.label}</Badge>;
}

export const COLLECTION_SOURCE_LABEL: Record<string, string> = {
  AGENCY_DIRECT: "Agency payment",
  FINANCE_PARTNER: "Finance partner disbursement",
  TABBY: "Tabby",
};

const BID_STYLE: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: "Open", cls: "bg-indigo-100 text-indigo-700" },
  AWARD_PENDING_PAYMENT: { label: "Awarding — payment pending", cls: "bg-amber-100 text-amber-800" },
  AWARDED: { label: "Won", cls: "bg-emerald-100 text-emerald-700" },
  LOST: { label: "Not chosen", cls: "bg-zinc-100 text-zinc-500" },
  WITHDRAWN: { label: "Withdrawn", cls: "bg-zinc-100 text-zinc-500" },
};

export function BidStatusChip({ status }: { status: string }) {
  const s = BID_STYLE[status] ?? { label: status, cls: "bg-slate-100" };
  return <Badge className={s.cls}>{s.label}</Badge>;
}

export function ChangeRequestChip({ status }: { status: string }) {
  const cls = status === "APPROVED" ? "bg-emerald-100 text-emerald-700" : status === "REJECTED" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800";
  return <Badge className={cls}>{status === "APPROVED" ? "Approved" : status === "REJECTED" ? "Rejected" : "Waiting for Rihla"}</Badge>;
}

export function VerificationChip({ status }: { status: string }) {
  const cls = status === "VERIFIED" ? "bg-emerald-100 text-emerald-700" : status === "REJECTED" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800";
  const label = status === "VERIFIED" ? "Verified" : status === "REJECTED" ? "Rejected" : "Pending verification";
  return <Badge className={cls}>{label}</Badge>;
}

export function SimulatedBadge({ className }: { className?: string }) {
  return (
    <Badge className={cn("shrink-0 border border-dashed border-amber-400 bg-amber-50 text-amber-800", className)} title="No real money moves in this demo">
      ● Simulated — no real money
    </Badge>
  );
}
