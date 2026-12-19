import Link from "next/link";
import { ArrowRight, BadgeCheck, Banknote, MapPinned, ShieldCheck, Truck, Building2 } from "lucide-react";
import { Logo } from "@/components/brand";
import { LangToggle } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";

export default async function Landing() {
  const t = await getT();
  const demo = process.env.DEMO_MODE !== "false";
  return (
    <div className="min-h-[calc(100dvh-28px)] bg-gradient-to-b from-navy-900 via-navy-900 to-navy-800 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <Logo light />
        <div className="flex items-center gap-2">
          <LangToggle className="text-white/80 hover:bg-white/10" />
          <Button asChild variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10">
            <Link href="/login">{t("landing.login")}</Link>
          </Button>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-8 md:grid-cols-2 md:pt-16">
        <div>
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand-500/15 px-3 py-1 text-xs font-semibold text-brand-400">
            <span className="size-1.5 rounded-full bg-brand-400" /> India prototype · launching in UAE & Saudi Arabia
          </p>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">{t("landing.title")}</h1>
          <p className="mt-4 max-w-lg text-lg text-navy-100">{t("landing.subtitle")}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" variant="brand">
              <Link href="/register/agency">
                <Building2 /> {t("landing.registerAgency")}
              </Link>
            </Button>
            <Button asChild size="lg" className="bg-white text-navy-900 hover:bg-navy-50">
              <Link href="/register/driver">
                <Truck /> {t("landing.registerDriver")}
              </Link>
            </Button>
          </div>
          <p className="mt-6 flex max-w-lg items-start gap-2 text-sm text-navy-100/80">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-400" /> {t("landing.moneyRule")}
          </p>
          {demo && (
            <Link href="/investor" className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-brand-400 hover:underline">
              Investor dashboard (demo data) <ArrowRight className="size-4 rtl-flip" />
            </Link>
          )}
        </div>
        <div className="grid gap-4 self-center">
          {[
            { icon: <Banknote />, title: "Pay Later for agencies", body: "Book a truck today, repay the finance partner in 30, 45 or 60 days. Fees shown upfront, never hidden." },
            { icon: <BadgeCheck />, title: "Drivers paid fast", body: "100% of the freight as soon as delivery is confirmed — straight from the finance partner, with a bank reference." },
            { icon: <MapPinned />, title: "Live tracking & OTP handover", body: "Pickup and delivery are confirmed by one-time codes and photos. Follow every truck live on the map." },
          ].map((f) => (
            <div key={f.title} className="flex gap-4 rounded-2xl border border-white/10 bg-white/5 p-5">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-500/20 text-brand-400 [&_svg]:size-5">{f.icon}</div>
              <div>
                <p className="font-semibold">{f.title}</p>
                <p className="mt-1 text-sm text-navy-100/80">{f.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
