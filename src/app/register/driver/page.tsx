import Link from "next/link";
import { Logo } from "@/components/brand";
import { Card } from "@/components/ui/primitives";
import { DriverForm } from "./form";

export const metadata = { title: "Register as Driver" };

export default function Page() {
  return (
    <div className="min-h-[calc(100dvh-28px)] bg-navy-50 px-3 py-6">
      <div className="mx-auto max-w-lg">
        <Link href="/" className="mb-5 inline-block">
          <Logo />
        </Link>
        <Card className="p-5">
          <h1 className="text-2xl font-bold">Register as Driver</h1>
          <p className="mb-5 text-sm text-slate-500">Owner-drivers and drivers working for a transport company. Get loads and get paid by Rihla once delivery is confirmed.</p>
          <DriverForm demo={process.env.DEMO_MODE !== "false"} />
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
