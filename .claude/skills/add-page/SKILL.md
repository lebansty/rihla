---
name: add-page
description: Add or change a Rihla UI page or component for the agency, driver, admin, lender or investor areas. Covers role guards, data loading via services, shared components, i18n, mobile driver layout and the no-loading.tsx rule.
---

# Add a page

## Pattern (server component)
```tsx
import { requirePageActor } from "@/lib/auth/actor";
import { someQuery } from "@/modules/<module>/service";   // never @/lib/db (ESLint error)
import { PageHeader } from "@/components/shell";
import { Card, Table, Th, Td } from "@/components/ui/primitives";
import { AutoRefresh, EmptyState } from "@/components/states";
import { SimulatedBadge, TripStatusChip } from "@/components/status";
import { formatMoney } from "@/lib/money";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "…" };

export default async function Page() {
  const actor = await requirePageActor(["AGENCY"]);
  const rows = await someQuery(actor.orgId!);
  const t = await getT();
  …
}
```

## Rules
- **Never add `loading.tsx`** in `agency/`, `driver/`, `admin/` or `lender/`. It made `router.refresh()` hang
  in production builds. The NavPending bar in `components/shell.tsx` handles navigation feedback.
  Each area already has an `error.tsx`.
- Live data: add `<AutoRefresh ms={5000} />`. Live tracking uses SSE (`/api/trips/[id]/stream`) through
  `components/tracking.tsx`.
- Every list needs an `EmptyState`. Any screen that shows money carries `<SimulatedBadge />`
  ("Simulated — no real money").
- Status labels and colours: `components/status.tsx`. Money: `formatMoney(minor, currency)`.
  Dates: `lib/format.ts`.
- Maps: `components/map` (dynamic import, `ssr: false`). Don't import leaflet in server components.
- Driver pages are mobile-first: test at 360 px width, buttons ≥ 48 px tall (`size="lg"` = h-12, or `xl`).
- Strings: add keys to `src/lib/i18n/dict.ts` (`en` required, `ar` for shell/key screens). Use `getT()` on the
  server and `useT()` on the client. Layouts are RTL-safe: use `ps-`/`pe-`/`ms-`/`me-`, not `pl-`/`pr-`.
- Brand: navy `#0B1F3A` (`navy-900`), teal `#0FA3A3` (`brand-500`; tokens in `app/globals.css`). Use the existing `ui/` primitives, not new libraries.
- To show it in the menu, add it to the `nav` items that the area's `layout.tsx` passes to the shell.
- New flows that matter for the investor demo → add steps to `e2e/demo.spec.ts` using `data-testid`.

Then run `/verify`, and look at the page in the browser (desktop, plus 360 px for driver pages).
