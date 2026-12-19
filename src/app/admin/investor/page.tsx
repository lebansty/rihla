import { requirePageActor } from "@/lib/auth/actor";
import { PageHeader } from "@/components/shell";
import { InvestorDashboard } from "@/components/investor-dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Investor dashboard" };

export default async function AdminInvestor() {
  await requirePageActor(["ADMIN"]);
  return (
    <div>
      <PageHeader title="Investor dashboard" subtitle="Also available read-only at /investor in demo mode." />
      <InvestorDashboard />
    </div>
  );
}
