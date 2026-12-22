"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

export function CreditLineForm({ orgId, currency, limit, tenors, disabled }: { orgId: string; currency: string; limit: number; tenors: number[]; disabled?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(String(limit));
  const [sel, setSel] = useState<number[]>(tenors);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <span className="pointer-events-none absolute start-2 top-2.5 text-xs text-slate-400">{currency}</span>
        <Input className="h-9 w-36 ps-10 text-sm" type="number" min="0" step="1000" value={value} disabled={disabled} onChange={(e) => setValue(e.target.value)} aria-label="Credit limit" />
      </div>
      {[30, 45, 60].map((d) => (
        <button key={d} type="button" disabled={disabled} onClick={() => setSel((s) => (s.includes(d) ? s.filter((x) => x !== d) : [...s, d]))} className={cn("h-9 rounded-md border px-2 text-xs font-semibold disabled:opacity-40", sel.includes(d) ? "border-navy-900 bg-navy-900 text-white" : "border-navy-100")}>
          {d}d
        </button>
      ))}
      <Button
        size="sm"
        loading={busy}
        disabled={disabled}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            await api("/api/admin/credit-line", { json: { orgId, limit: Number(value), allowedTenors: sel }, success: "Credit limit saved" });
            setMsg("Saved");
            router.refresh();
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Save
      </Button>
      {msg && <span className={cn("text-xs", msg === "Saved" ? "text-emerald-700" : "text-red-600")}>{msg}</span>}
    </div>
  );
}
