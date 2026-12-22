"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Tiny global toast. Call `toast.success("Load accepted")` / `toast.error("â€¦")` from any client code;
 * <Toaster /> (mounted once in the root layout) shows it for 3 s. Survives client-side navigation.
 */
type ToastItem = { id: number; tone: "success" | "error"; message: string };
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<(t: ToastItem[]) => void>();

function push(tone: ToastItem["tone"], message: string) {
  const id = nextId++;
  items = [...items.slice(-2), { id, tone, message }];
  listeners.forEach((l) => l(items));
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    listeners.forEach((l) => l(items));
  }, tone === "error" ? 5000 : 3000);
}

export const toast = {
  success: (message: string) => push("success", message),
  error: (message: string) => push("error", message),
};

export function Toaster() {
  const [list, setList] = useState<ToastItem[]>([]);
  useEffect(() => {
    listeners.add(setList);
    return () => {
      listeners.delete(setList);
    };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-auto sm:inset-x-auto sm:end-4 sm:top-4 sm:items-end">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          data-testid={`toast-${t.tone}`}
          className={cn(
            "flex max-w-sm items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg toast-in",
            t.tone === "success" ? "bg-emerald-600" : "bg-red-600",
          )}
        >
          {t.tone === "success" ? <CheckCircle2 className="size-5 shrink-0" aria-hidden /> : <XCircle className="size-5 shrink-0" aria-hidden />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}
