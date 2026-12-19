import { Home, Wallet, Package, User } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { AppShell } from "@/components/shell";

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor(["DRIVER"]);
  return (
    <AppShell
      userName={actor.name}
      roleLabel="Driver"
      verification={actor.verificationStatus}
      mobileTabs
      nav={[
        { href: "/driver", key: "nav.home", exact: true, icon: <Home className="size-5" /> },
        { href: "/driver/loads", key: "nav.availableLoads", icon: <Package className="size-5" /> },
        { href: "/driver/earnings", key: "nav.earnings", icon: <Wallet className="size-5" /> },
        { href: "/driver/profile", key: "nav.profile", icon: <User className="size-5" /> },
      ]}
    >
      <div className="mx-auto max-w-2xl">{children}</div>
    </AppShell>
  );
}
