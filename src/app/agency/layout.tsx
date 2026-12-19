import { requirePageActor } from "@/lib/auth/actor";
import { AppShell } from "@/components/shell";

export default async function AgencyLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor(["AGENCY"]);
  return (
    <AppShell
      userName={actor.name}
      orgName={actor.orgName}
      roleLabel="Agency"
      verification={actor.verificationStatus}
      nav={[
        { href: "/agency", key: "nav.dashboard", exact: true },
        { href: "/agency/post", key: "nav.postLoad" },
        { href: "/agency/loads", key: "nav.loads" },
        { href: "/agency/pay-later", key: "nav.payLater" },
        { href: "/agency/profile", key: "nav.profile" },
      ]}
    >
      {children}
    </AppShell>
  );
}
