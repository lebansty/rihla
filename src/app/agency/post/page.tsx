import { requirePageActor } from "@/lib/auth/actor";
import { getCreditSummary } from "@/modules/credit/service";
import { paymentOptions } from "@/modules/marketplace/service";
import { config } from "@/lib/config";
import { PageHeader } from "@/components/shell";
import { Alert } from "@/components/ui/primitives";
import { COUNTRY_CURRENCY } from "@/lib/money";
import { PostLoadForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Post a load" };

export default async function PostLoadPage() {
  const actor = await requirePageActor(["AGENCY"]);
  const summary = await getCreditSummary(actor.orgId!);
  const currency = summary?.currency ?? COUNTRY_CURRENCY[actor.countryCode] ?? "INR";
  const pay = await paymentOptions(actor);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Post a load" subtitle="Verified drivers with a matching vehicle see it instantly and can accept or bid." />
      {actor.verificationStatus !== "VERIFIED" ? (
        <Alert tone="warn">Your company is pending verification. You can post loads once the Rihla team has approved your documents.</Alert>
      ) : (
        <PostLoadForm
          currency={currency}
          countryCode={actor.countryCode}
          demo={process.env.DEMO_MODE !== "false"}
          tabby={{ enabled: pay.tabby, email: pay.email, mock: config().TABBY_MODE === "mock" }}
          credit={summary ? { bookableMinor: summary.bookableMinor, availableMinor: summary.availableMinor, allowedTenors: summary.allowedTenors } : null}
        />
      )}
    </div>
  );
}
