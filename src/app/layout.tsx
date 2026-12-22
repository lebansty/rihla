import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { getLang } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/dict";
import { I18nProvider } from "@/lib/i18n/client";
import { ServiceWorkerRegister } from "@/components/pwa";
import { Toaster } from "@/components/toast";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Rihla — freight marketplace with Pay Later", template: "%s · Rihla" },
  description: "Book verified trucks and pay later. Rihla collects the freight and pays drivers after delivery.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, title: "Rihla", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0B1F3A",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const t = translator(lang);
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className={inter.variable}>
      <body className="min-h-dvh antialiased">
        {process.env.DEMO_MODE !== "false" && (
          <div className="sticky top-0 z-40 flex h-7 items-center justify-center bg-amber-400 px-2 text-center text-xs font-semibold text-navy-950" role="note">
            {t("app.demoBanner")}
          </div>
        )}
        <I18nProvider lang={lang}>{children}</I18nProvider>
        <Toaster />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
