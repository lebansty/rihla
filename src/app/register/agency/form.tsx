"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/primitives";
import { FileUpload, PhoneInput, phoneValue } from "@/components/forms";
import { agencyRegistrationSchema } from "@/modules/identity/schemas";
import { OtpStep, useRegistration } from "../register-shell";

const FILE_LABELS = { vatCert: "VAT certificate", regCert: "Company registration certificate" };

export function AgencyForm({ demo }: { demo: boolean }) {
  const r = useRegistration({ schema: agencyRegistrationSchema, endpoint: "/api/register/agency" });
  const [v, setV] = useState({ companyName: "", vatNumber: "", companyRegNumber: "", contactName: "" });
  const [phone, setPhone] = useState({ dial: "+91", local: "" });
  const [email, setEmail] = useState("");
  const [companyPhone, setCompanyPhone] = useState({ dial: "+91", local: "" });
  const [files, setFiles] = useState<{ vatCert: File | null; regCert: File | null }>({ vatCert: null, regCert: null });

  const fields = () => ({ ...v, contactName: v.contactName || undefined, phone: phoneValue(phone), companyPhone: phoneValue(companyPhone), email: email.trim() || undefined });

  if (r.step === "otp") {
    return <OtpStep phone={phoneValue(phone)} otp={r.otp} setOtp={r.setOtp} busy={r.busy} error={r.error} demo={demo} sentTo={r.sentTo} onBack={() => r.setStep("form")} onSubmit={() => r.submit(fields(), files)} />;
  }

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const data = r.validate(fields(), files, FILE_LABELS);
        if (data) void r.sendOtp(phoneValue(phone), email.trim());
      }}
    >
      <Field label="Company name" htmlFor="companyName" required error={r.errors.companyName}>
        <Input id="companyName" value={v.companyName} onChange={(e) => setV({ ...v, companyName: e.target.value })} maxLength={120} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="VAT number" htmlFor="vat" required hint="VAT number (GSTIN in India)" error={r.errors.vatNumber}>
          <Input id="vat" value={v.vatNumber} onChange={(e) => setV({ ...v, vatNumber: e.target.value.toUpperCase() })} maxLength={20} autoCapitalize="characters" />
        </Field>
        <Field label="Company registration number" htmlFor="reg" required error={r.errors.companyRegNumber}>
          <Input id="reg" value={v.companyRegNumber} onChange={(e) => setV({ ...v, companyRegNumber: e.target.value.toUpperCase() })} maxLength={30} autoCapitalize="characters" />
        </Field>
      </div>
      <Field label="Email (optional)" htmlFor="email" hint="If you add it, your login codes are sent here" error={r.errors.email}>
        <Input id="email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} />
      </Field>
      <Field label="Contact person's name" htmlFor="contact" error={r.errors.contactName}>
        <Input id="contact" value={v.contactName} onChange={(e) => setV({ ...v, contactName: e.target.value })} maxLength={80} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Mobile number" htmlFor="phone" required hint="Contact person's mobile — used to log in" error={r.errors.phone}>
          <PhoneInput id="phone" value={phone} onChange={setPhone} />
        </Field>
        <Field label="Company phone" htmlFor="cphone" required error={r.errors.companyPhone}>
          <PhoneInput id="cphone" value={companyPhone} onChange={setCompanyPhone} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FileUpload label="VAT certificate" required value={files.vatCert} onChange={(f) => setFiles({ ...files, vatCert: f })} error={r.errors.vatCert} />
        <FileUpload label="Company registration certificate" required value={files.regCert} onChange={(f) => setFiles({ ...files, regCert: f })} error={r.errors.regCert} />
      </div>
      {r.error && <Alert tone="error">{r.error}</Alert>}
      <Button type="submit" size="lg" loading={r.busy}>
        Continue — verify phone
      </Button>
    </form>
  );
}
