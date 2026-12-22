"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, Card, Field, Input } from "@/components/ui/primitives";
import { FileUpload } from "@/components/forms";
import { VehicleTypeSelect } from "@/components/vehicle-type-select";
import { api } from "@/lib/client/api";

/** Drivers cannot edit their vehicle directly: they send Rihla a change request with the new registration (RC) document. */
export function VehicleChangeForm({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("");
  const [num, setNum] = useState("");
  const [rc, setRc] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  if (!open)
    return (
      <div className="space-y-2">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <Button size="xl" variant="outline" className="w-full" disabled={disabled} onClick={() => setOpen(true)}>
          Request a vehicle change
        </Button>
      </div>
    );
  return (
    <Card className="space-y-4 p-4">
      <p className="font-semibold">Request a vehicle change</p>
      <p className="text-sm text-slate-600">Rihla checks the new registration document before your vehicle changes. Trips you already have are not affected.</p>
      <Field label="New vehicle type" htmlFor="newType" required>
        <VehicleTypeSelect id="newType" value={type} onChange={setType} />
      </Field>
      <Field label="New vehicle number" htmlFor="newNum" required hint="As on the registration (RC)">
        <Input id="newNum" value={num} onChange={(e) => setNum(e.target.value.toUpperCase())} maxLength={20} autoCapitalize="characters" />
      </Field>
      <FileUpload label="New RC document" required value={rc} onChange={setRc} testId="vehicle-change-rc" />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex gap-2">
        <Button variant="ghost" size="xl" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </Button>
        <Button
          size="xl"
          className="flex-1"
          loading={busy}
          disabled={!type || num.trim().length < 4 || !rc}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              const fd = new FormData();
              fd.set("vehicleType", type);
              fd.set("vehicleNumber", num);
              fd.set("rcDoc", rc!, rc!.name);
              await api("/api/driver/vehicle-change", { form: fd, success: "Vehicle change request sent" });
              setOpen(false);
              setMsg({ tone: "success", text: "Request sent. You'll be notified when Rihla reviews it." });
              router.refresh();
            } catch (e) {
              setMsg({ tone: "error", text: (e as Error).message });
            } finally {
              setBusy(false);
            }
          }}
        >
          Send to Rihla
        </Button>
      </div>
    </Card>
  );
}
