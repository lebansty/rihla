import Link from "next/link";
import { Logo } from "@/components/brand";
import { InvestorDashboard } from "@/components/investor-dashboard";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Investor dashboard" };

/** Public read-only dashboard in demo mode (middleware restricts it to admins otherwise). */
export default function InvestorPage() {
  return (
    <div className="min-h-[calc(100dvh-28px)] bg-navy-50">
      <header className="border-b border-navy-100 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
          <Link href="/">
            <Logo />
          </Link>
          <Button asChild variant="outline" size="sm">
            <Link href="/login">Log in to the demo</Link>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <h1 className="text-3xl font-bold tracking-tight">Rihla at a glance</h1>
        <p className="mb-6 text-slate-500">Marketplace and Pay Later activity over the last 8 weeks.</p>
        <InvestorDashboard />
      </main>
    </div>
  );
}
