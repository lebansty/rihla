"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";

export function MockDecision({ collectionId }: { collectionId: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const decide = async (decision: "approve" | "reject" | "cancel") => {
    setBusy(decision);
    setError(null);
    try {
      const r = await api<{ redirect: string }>(`/api/payments/mock-bnpl/${collectionId}`, { json: { decision } });
      window.location.assign(r.redirect);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-2">
      <Button size="xl" variant="success" loading={busy === "approve"} disabled={!!busy} onClick={() => decide("approve")} data-testid="mock-approve">
        Approve payment
      </Button>
      <Button size="lg" variant="outline" loading={busy === "reject"} disabled={!!busy} onClick={() => decide("reject")} data-testid="mock-reject">
        Reject (declined)
      </Button>
      <Button size="lg" variant="ghost" loading={busy === "cancel"} disabled={!!busy} onClick={() => decide("cancel")} data-testid="mock-cancel">
        Back to store
      </Button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
