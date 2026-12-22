"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, Landmark, ShieldCheck, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Label } from "@/components/ui/primitives";
import { OtpInput, PhoneInput, phoneValue } from "@/components/forms";
import { api } from "@/lib/client/api";
import { useT } from "@/lib/i18n/client";

export function LoginForm({ demo }: { demo: boolean }) {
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
      {demo && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-900">{t("login.demoHint")}</p>}
    </div>
  );
}

const ICONS: Record<string, React.ReactNode> = {
  Agency: <Building2 />,
  Driver: <Truck />,
  Admin: <ShieldCheck />,
  Lender: <Landmark />,
};

export function DemoLoginButton({ account }: { account: { userId: string; label: string; name: string; phone: string } }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <Button
        variant="outline"
        className="h-auto w-full justify-start gap-3 whitespace-normal px-4 py-3 text-start"
        loading={busy}
        data-testid={`demo-login-${account.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}`}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const res = await api<{ redirect: string }>("/api/auth/demo-login", { json: { userId: account.userId }, success: `Logged in as ${account.label}` });
            router.replace(res.redirect);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 [&_svg]:size-5">{ICONS[account.label]}</span>
        <span className="flex flex-col">
          <span className="font-semibold">
            {t("login.loginAs")} {account.label}
          </span>
          <span className="text-xs font-normal text-slate-500">
            {account.name} · {account.phone}
          </span>
        </span>
      </Button>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}
