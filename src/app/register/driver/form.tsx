"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/primitives";
import { FileUpload, PhoneInput, phoneValue } from "@/components/forms";
import { VehicleTypeSelect } from "@/components/vehicle-type-select";
import { driverRegistrationSchema } from "@/modules/identity/schemas";
import { OtpStep, useRegistration } from "../register-shell";

const FILE_LABELS = { rcDoc: "RC document", licenceDoc: "Driving licence document" };

export function DriverForm({ demo }: { demo: boolean }) {
  const r = useRegistration({ schema: driverRegistrationSchema, endpoint: "/api/register/driver" });
  const [v, setV] = useState({ name: "", companyName: "", vehicleType: "", vehicleNumber: "", licenceNumber: "" });
  const [phone, setPhone] = useState({ dial: "+91", local: "" });
  const [email, setEmail] = useState("");
  const [files, setFiles] = useState<{ rcDoc: File | null; licenceDoc: File | null }>({ rcDoc: null, licenceDoc: null });
  const fields = () => ({ ...v, companyName: v.companyName.trim() || undefined, phone: phoneValue(phone), email: email.trim() || undefined });

  if (r.step === "otp") {
    return <OtpStep phone={phoneValue(phone)} otp={r.otp} setOtp={r.setOtp} busy={r.busy} error={r.error} demo={demo} sentTo={r.sentTo} onBack={() => r.setStep("form")} onSubmit={() => r.submit(fields(), files)} />;
  }

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (r.validate(fields(), files, FILE_LABELS)) void r.sendOtp(phoneValue(phone), email.trim());
      }}
    >
      <Field label="Name" htmlFor="name" required error={r.errors.name}>
        <Input id="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={80} autoComplete="name" />
      </Field>
      <Field label="Company name" htmlFor="company" hint="Leave empty if you own and drive your truck" error={r.errors.companyName}>
        <Input id="company" value={v.companyName} onChange={(e) => setV({ ...v, companyName: e.target.value })} maxLength={120} />
      </Field>
      <Field label="Vehicle type" htmlFor="vehicleType" required hint="You can change it later only through a request to Rihla" error={r.errors.vehicleType}>
        <VehicleTypeSelect id="vehicleType" value={v.vehicleType} onChange={(x) => setV({ ...v, vehicleType: x })} />
      </Field>
      <Field label="Vehicle number" htmlFor="rc" required hint="As on the registration (RC), e.g. MH12AB1234 or DXB12345" error={r.errors.vehicleNumber}>
        <Input id="rc" value={v.vehicleNumber} onChange={(e) => setV({ ...v, vehicleNumber: e.target.value.toUpperCase() })} maxLength={20} autoCapitalize="characters" />
      </Field>
      <Field label="Licence number" htmlFor="lic" required error={r.errors.licenceNumber}>
        <Input id="lic" value={v.licenceNumber} onChange={(e) => setV({ ...v, licenceNumber: e.target.value.toUpperCase() })} maxLength={24} autoCapitalize="characters" />
      </Field>
      <Field label="Email (optional)" htmlFor="email" hint="If you add it, your login codes are sent here" error={r.errors.email}>
        <Input id="email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} />
      </Field>
      <Field label="Phone (used for login)" htmlFor="phone" required error={r.errors.phone}>
        <PhoneInput id="phone" value={phone} onChange={setPhone} />
      </Field>
      <FileUpload label="RC document" required value={files.rcDoc} onChange={(f) => setFiles({ ...files, rcDoc: f })} error={r.errors.rcDoc} />
      <FileUpload label="Driving licence document" required value={files.licenceDoc} onChange={(f) => setFiles({ ...files, licenceDoc: f })} error={r.errors.licenceDoc} />
      {r.error && <Alert tone="error">{r.error}</Alert>}
      <Button type="submit" size="xl" loading={r.busy}>
        Continue — verify phone
      </Button>
    </form>
  );
}
