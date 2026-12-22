"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Alert, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/client/api";

/** A button that POSTs JSON to an endpoint, shows errors inline, and refreshes server data on success. */
export function ActionButton({
  endpoint,
  body,
  children,
  confirm,
  onDone,
  method = "POST",
  success = "Done",
  ...props
}: Omit<ButtonProps, "onClick"> & { endpoint: string; body?: unknown; confirm?: string; onDone?: (data: unknown) => void; method?: string; /** Green toast after it worked. */ success?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <Button
        {...props}
        loading={busy}
        onClick={async () => {
          if (confirm && !window.confirm(confirm)) return;
          setBusy(true);
          setError(null);
          try {
            const data = await api(endpoint, { method, json: body ?? {}, success, errorToast: true });
            onDone?.(data);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {children}
      </Button>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
}

/** Inline form asking for a reason, then POSTing it (dispute, reject, cancel). */
export function ReasonAction({ endpoint, field = "reason", body, label, placeholder, submitLabel, variant = "outline", tone = "destructive", success = "Done" }: { endpoint: string; field?: string; body: Record<string, unknown>; label: string; placeholder: string; submitLabel: string; variant?: ButtonProps["variant"]; tone?: ButtonProps["variant"]; success?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open)
    return (
      <Button variant={variant} onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  return (
    <div className="flex w-full flex-col gap-2 rounded-lg border border-navy-100 bg-navy-50/50 p-3">
      <Textarea aria-label={field} value={reason} placeholder={placeholder} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant={tone}
          loading={busy}
          disabled={reason.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await api(endpoint, { json: { ...body, [field]: reason.trim() }, success });
              setOpen(false);
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
