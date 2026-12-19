import { cn } from "@/lib/utils";

/** Rihla mark: a truck riding a route line that ends in a destination pin. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("size-9", className)} aria-hidden>
      <rect width="48" height="48" rx="12" fill="#0B1F3A" />
      <path d="M7 36 C 16 36, 18 26, 27 26 S 37 18, 39 13" stroke="#0FA3A3" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="1 4.2" fill="none" />
      <circle cx="39" cy="12" r="3.6" fill="#0FA3A3" />
      <circle cx="39" cy="12" r="1.4" fill="#0B1F3A" />
      <g transform="translate(8 22)">
        <rect x="0" y="0" width="14" height="9" rx="1.6" fill="#FFFFFF" />
        <path d="M14 2.5 h4.2 l3 3.2 v3.3 h-7.2z" fill="#FFFFFF" />
        <circle cx="4" cy="10.4" r="2" fill="#0FA3A3" stroke="#0B1F3A" strokeWidth="1" />
        <circle cx="17.5" cy="10.4" r="2" fill="#0FA3A3" stroke="#0B1F3A" strokeWidth="1" />
      </g>
    </svg>
  );
}

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className={cn("text-xl font-extrabold tracking-tight", light ? "text-white" : "text-navy-900")}>
        Rihla<span className="text-brand-500">.</span>
      </span>
    </span>
  );
}
