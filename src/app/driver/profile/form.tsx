"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, Card, Field, Input, Select } from "@/components/ui/primitives";
import { api } from "@/lib/client/api";
import { TRUCK_TYPES } from "@/modules/fleet/truckTypes";

export function ProfileForm({ truckType, capacityTonnes }: { truckType: string | null; capacityTonnes: number | null }) {
  const router = useRouter();
  const [tt, setTt] = useState(truckType ?? "");
  const [cap, setCap] = useState(capacityTonnes ? String(capacityTonnes) : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  return (
    <Card className="space-y-4 p-4">
      <p className="font-semibold">Truck</p>
      <Field label="Truck type" htmlFor="tt" required>
        <Select id="tt" value={tt} onChange={(e) => setTt(e.target.value)}>
          <option value="">Select…</option>
          {TRUCK_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Capacity (tonnes)" htmlFor="cap" required>
        <Input id="cap" type="number" inputMode="decimal" min="0.5" max="60" step="0.5" value={cap} onChange={(e) => setCap(e.target.value)} />
      </Field>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button
        size="xl"
        loading={busy}
        disabled={!tt || !(Number(cap) > 0)}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            await api("/api/driver/profile", { method: "PATCH", json: { truckType: tt, capacityTonnes: Number(cap) } });
            setMsg({ tone: "success", text: "Saved. You'll see loads that need this truck." });
            router.refresh();
          } catch (e) {
            setMsg({ tone: "error", text: (e as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        Save truck details
      </Button>
    </Card>
  );
}
