import { requirePageActor } from "@/lib/auth/actor";
import { AppShell } from "@/components/shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor(["ADMIN"]);
  return (
    <AppShell
      userName={actor.name}
      orgName="Rihla operations"
      roleLabel="Admin"
      nav={[
        { href: "/admin", key: "nav.verification", exact: true },
        { href: "/admin/map", key: "nav.liveMap" },
        { href: "/admin/trips", key: "nav.trips" },
        { href: "/admin/payments", key: "nav.payments" },
        { href: "/admin/credit", key: "nav.credit" },
        { href: "/admin/drivers", key: "nav.drivers" },
        { href: "/admin/investor", key: "nav.investor" },
      ]}
    >
      {children}
    </AppShell>
  );
}
