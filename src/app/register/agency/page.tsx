import Link from "next/link";
import { Logo } from "@/components/brand";
import { Card } from "@/components/ui/primitives";
import { AgencyForm } from "./form";

export const metadata = { title: "Register as Agency" };

export default function Page() {
  return (
    <div className="min-h-[calc(100dvh-28px)] bg-navy-50 px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="mb-6 inline-block">
          <Logo />
        </Link>
        <Card className="p-6">
          <h1 className="text-2xl font-bold">Register as Agency</h1>
          <p className="mb-6 text-sm text-slate-500">For companies that need goods moved. We verify your documents before you can post loads, usually within one business day.</p>
          <AgencyForm demo={process.env.DEMO_MODE !== "false"} />
        </Card>
        <p className="mt-4 text-center text-sm text-slate-500">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-brand-700">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
