"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, Label } from "@/components/ui/primitives";
import { OtpInput, PhoneInput, phoneValue } from "@/components/forms";
import { api } from "@/lib/client/api";
import { useT } from "@/lib/i18n/client";

export function LoginForm() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [phone, setPhone] = useState({ dial: "+91", local: "" });
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ sentTo: string | null }>("/api/auth/otp", { json: { phone: phoneValue(phone), purpose: "LOGIN" }, success: "Code sent" });
      setSentTo(r.sentTo);
      setStep("otp");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ redirect: string }>("/api/auth/login", { json: { phone: phoneValue(phone), otp }, success: "Logged in" });
      const next = params.get("next");
      router.replace(next && next.startsWith(res.redirect) ? next : res.redirect);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">{t("login.title")}</h1>
      <p className="mb-6 text-sm text-slate-500">Agencies, drivers, Rihla staff and finance partner — one login.</p>
      {step === "phone" ? (
        <form onSubmit={sendCode} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="phone">{t("login.phone")}</Label>
            <PhoneInput id="phone" value={phone} onChange={setPhone} />
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" size="lg" loading={busy} disabled={phone.local.replace(/\D/g, "").length < 9}>
            {t("login.sendCode")}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-4">
          <p className="text-sm">
            Code sent to <span className="font-semibold">{sentTo ?? phoneValue(phone)}</span>{" "}
            <button type="button" className="text-brand-700 underline" onClick={() => setStep("phone")}>
              change
            </button>
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="otp">{t("login.code")}</Label>
            <OtpInput id="otp" value={otp} onChange={setOtp} autoFocus />
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" size="lg" loading={busy} disabled={otp.length !== 6}>
            {t("login.verify")}
          </Button>
        </form>
      )}
    </div>
  );
}
