import { requirePageActor } from "@/lib/auth/actor";
import { AppShell } from "@/components/shell";

export default async function LenderLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor(["LENDER"]);
  return (
    <AppShell userName={actor.name} orgName="Demo Finance Partner" roleLabel="Finance partner (simulated)" nav={[{ href: "/lender", key: "nav.lender", exact: true }]}>
      {children}
    </AppShell>
  );
}
