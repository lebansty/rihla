import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { Card } from "@/components/ui/primitives";
import { DEMO_ACCOUNTS } from "@/modules/admin/demoAccounts";
import { DemoLoginButton, LoginForm } from "./login-form";

export const metadata = { title: "Log in" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  const demo = process.env.DEMO_MODE !== "false";
  return (
    <div className="flex min-h-[calc(100dvh-28px)] flex-col items-center bg-navy-50 px-4 py-10">
      <Link href="/" className="mb-8">
        <Logo />
      </Link>
      <div className={`grid w-full gap-6 ${demo ? "max-w-4xl md:grid-cols-2" : "max-w-md"}`}>
        <Card className="p-6">
          <Suspense>
            <LoginForm demo={demo} />
          </Suspense>
          <p className="mt-6 text-center text-sm text-slate-500">
            New to Rihla?{" "}
            <Link className="font-semibold text-brand-700 hover:underline" href="/register/agency">
              Register as Agency
            </Link>{" "}
            or{" "}
            <Link className="font-semibold text-brand-700 hover:underline" href="/register/driver">
              Driver
            </Link>
          </p>
        </Card>
        {demo && (
          <Card className="p-6">
            <h2 className="text-lg font-semibold">Demo accounts</h2>
            <p className="mb-4 text-sm text-slate-500">One tap to log in. All data is fake; payments are simulated.</p>
            <div className="grid gap-3">
              {DEMO_ACCOUNTS.map((a) => (
                <DemoLoginButton key={a.userId} account={{ userId: a.userId, label: a.label, name: a.name, phone: a.phone }} />
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
