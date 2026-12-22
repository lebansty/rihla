"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ZodType } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Label } from "@/components/ui/primitives";
import { OtpInput } from "@/components/forms";
import { api } from "@/lib/client/api";

export type FieldErrors = Record<string, string>;

/** Shared two-step submit: validate → send OTP to the login phone → verify OTP and upload everything in one request. */
export function useRegistration<T>(opts: { schema: ZodType<T>; endpoint: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [step, setStep] = useState<"form" | "otp">("form");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  function validate(values: unknown, files: Record<string, File | null>, fileLabels: Record<string, string>): T | null {
    const res = opts.schema.safeParse(values);
    const errs: FieldErrors = {};
    if (!res.success) for (const i of res.error.issues) errs[String(i.path[0])] ??= i.message;
    for (const [k, f] of Object.entries(files)) if (!f) errs[k] = `${fileLabels[k]} is required`;
    setErrors(errs);
    return Object.keys(errs).length === 0 && res.success ? res.data : null;
  }

  async function sendOtp(phone: string, email?: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ sentTo: string | null }>("/api/auth/otp", { json: { phone, purpose: "REGISTER", email: email || undefined }, success: "Code sent" });
      setSentTo(r.sentTo);
      setStep("otp");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(fields: Record<string, string | undefined>, files: Record<string, File | null>) {
    setBusy(true);
    setError(null);
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) if (v) fd.set(k, v);
    for (const [k, f] of Object.entries(files)) if (f) fd.set(k, f, f.name);
    fd.set("otp", otp);
    try {
      const res = await api<{ redirect: string }>(opts.endpoint, { form: fd, success: "Account created · welcome to Rihla" });
      router.replace(res.redirect);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return { errors, step, setStep, otp, setOtp, busy, error, setError, validate, sendOtp, submit, sentTo };
}

export function OtpStep({ phone, otp, setOtp, busy, error, onBack, onSubmit, demo, sentTo }: { phone: string; otp: string; setOtp: (v: string) => void; busy: boolean; error: string | null; onBack: () => void; onSubmit: () => void; demo: boolean; sentTo?: string | null }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Enter the 6-digit code sent to <span className="font-semibold">{sentTo ?? phone}</span>.
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="reg-otp">Verification code</Label>
        <OtpInput id="reg-otp" value={otp} onChange={setOtp} autoFocus />
      </div>
      {demo && !sentTo && <p className="text-xs text-amber-800">Demo mode: the code is always 123456</p>}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="lg" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button type="button" size="lg" className="flex-1" loading={busy} disabled={otp.length !== 6} onClick={onSubmit}>
          Verify & create account
        </Button>
      </div>
    </div>
  );
}
