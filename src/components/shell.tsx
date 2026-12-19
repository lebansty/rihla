"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Globe, LogOut, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand";
import { VerificationChip } from "@/components/status";
import { setLangCookie, useLang, useT } from "@/lib/i18n/client";
import type { DictKey } from "@/lib/i18n/dict";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  key: DictKey;
  icon?: React.ReactNode;
  exact?: boolean;
}

function isActive(path: string, item: NavItem) {
  return item.exact ? path === item.href : path === item.href || path.startsWith(item.href + "/");
}

export function LangToggle({ className }: { className?: string }) {
  const lang = useLang();
  const router = useRouter();
  return (
    <button
      type="button"
      className={cn("inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-slate-600 hover:bg-navy-50", className)}
      onClick={() => {
        setLangCookie(lang === "en" ? "ar" : "en");
        router.refresh();
      }}
      aria-label="Switch language"
    >
      <Globe className="size-4" /> {lang === "en" ? "عربي" : "English"}
    </button>
  );
}

export function LogoutButton({ className }: { className?: string }) {
  const t = useT();
  return (
    <form action="/api/auth/logout" method="post" className={className}>
      <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-slate-600 hover:bg-navy-50">
        <LogOut className="size-4" /> <span className="hidden sm:inline">{t("nav.logout")}</span>
      </button>
    </form>
  );
}

/**
 * Navigation feedback while the next page renders on the server. Role areas deliberately have no
 * loading.tsx: a Suspense boundary around pages that auto-refresh can leave router.refresh()
 * transitions pending forever in production builds, so live status stops updating.
 */
function NavPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-brand-500" />;
}

export function AppShell({
  nav,
  userName,
  orgName,
  roleLabel,
  verification,
  mobileTabs,
  children,
}: {
  nav: NavItem[];
  userName: string;
  orgName?: string | null;
  roleLabel: string;
  verification?: string;
  mobileTabs?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("min-h-[calc(100dvh-28px)]", mobileTabs && "pb-20 md:pb-0")}>
      <header className="sticky top-0 z-30 border-b border-navy-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
          <Link href={nav[0]?.href ?? "/"} className="shrink-0">
            <Logo />
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn("rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-navy-50 hover:text-navy-900", isActive(path, item) && "bg-brand-50 text-brand-700")}
              >
                {t(item.key)}
                <NavPending />
              </Link>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-1">
            <div className="hidden text-end leading-tight lg:block">
              <p className="text-sm font-semibold">{orgName ?? userName}</p>
              <p className="text-xs text-slate-500">{roleLabel}</p>
            </div>
            {verification && verification !== "VERIFIED" ? <VerificationChip status={verification} /> : null}
            <LangToggle />
            <LogoutButton />
            {!mobileTabs && (
              <button type="button" className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-navy-50 md:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">
                {open ? <X className="size-5" /> : <Menu className="size-5" />}
              </button>
            )}
          </div>
        </div>
        {open && !mobileTabs && (
          <nav className="flex flex-col border-t border-navy-100 bg-white px-2 py-2 md:hidden">
            {nav.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={cn("rounded-lg px-3 py-3 text-base font-medium", isActive(path, item) && "bg-brand-50 text-brand-700")}>
                {t(item.key)}
                <NavPending />
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto w-full max-w-7xl px-4 py-6">{children}</main>
      {mobileTabs && (
        <nav className="fixed inset-x-0 bottom-0 z-30 grid border-t border-navy-100 bg-white md:hidden" style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}>
          {nav.map((item) => (
            <Link key={item.href} href={item.href} className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-slate-500", isActive(path, item) && "text-brand-700")}>
              {item.icon}
              {t(item.key)}
              <NavPending />
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900">{title}</h1>
        {subtitle ? <div className="mt-1 text-sm text-slate-500">{subtitle}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
