"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export function AvailabilityToggle({ initial, disabled }: { initial: boolean; disabled?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await api("/api/driver/profile", { method: "PATCH", json: { available: !on }, success: on ? "You are offline" : "You are online · new loads will show" });
            setOn(!on);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
        className={cn("flex min-h-16 w-full items-center justify-between gap-4 rounded-xl border-2 px-4 text-start transition disabled:opacity-60", on ? "border-emerald-500 bg-emerald-50" : "border-navy-100 bg-white")}
      >
        <span>
          <span className="block text-base font-semibold">{t("driver.available")}</span>
          <span className="block text-sm text-slate-500">{on ? "You'll see matching loads" : "You're hidden from new loads"}</span>
        </span>
        <span className={cn("relative h-8 w-14 shrink-0 rounded-full transition", on ? "bg-emerald-500" : "bg-slate-300")}>
          <span className={cn("absolute top-1 size-6 rounded-full bg-white shadow transition-all", on ? "start-7" : "start-1")} />
        </span>
      </button>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}
