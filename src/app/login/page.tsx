import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { Card } from "@/components/ui/primitives";
import { LoginForm } from "./login-form";

export const metadata = { title: "Log in" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <div className="flex min-h-[calc(100dvh-28px)] flex-col items-center bg-navy-50 px-4 py-10">
      <Link href="/" className="mb-8">
        <Logo />
      </Link>
      <div className="grid w-full max-w-md gap-6">
        <Card className="p-6">
          <Suspense>
            <LoginForm />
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
      </div>
    </div>
  );
}
