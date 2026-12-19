"use client";
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/primitives";

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-navy-100 bg-white px-6 py-10 text-center">
      <Inbox className="size-8 text-slate-300" />
      <p className="font-semibold text-navy-800">{title}</p>
      {body ? <p className="max-w-sm text-sm text-slate-500">{body}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-3 rounded-xl border border-red-100 bg-white p-8 text-center">
      <AlertTriangle className="size-8 text-red-500" />
      <p className="font-semibold">Something went wrong</p>
      <p className="text-sm text-slate-500">{error.message && !error.digest ? error.message : "Please try again. If it keeps happening, contact Rihla support."}</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

/** Re-renders the server component tree periodically (used for live statuses without a full SSE stream). */
/** Re-renders the current server page every `ms` while visible; never stacks a refresh on one still in flight. */
export function AutoRefresh({ ms = 4000 }: { ms?: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const pendingRef = useRef(false);
  pendingRef.current = pending;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible" || pendingRef.current) return;
      startTransition(() => router.refresh());
    };
    const id = setInterval(refresh, ms);
    // Catch up immediately when the user comes back to the tab/app.
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [ms, router]);
  return null;
}
