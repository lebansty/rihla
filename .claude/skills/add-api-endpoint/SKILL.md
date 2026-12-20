---
name: add-api-endpoint
description: Add or change a Rihla API route (src/app/api/**/route.ts) together with its module service function, zod schema, role guard, ownership check and audit. Use when building any new server action or JSON endpoint.
---

# Add an API endpoint

Rihla's route handlers are thin. Logic, Prisma access and ownership checks live in `src/modules/<module>/service.ts`.
ESLint blocks `@/lib/db` and the lender adapter from `src/app/**` and `src/components/**`.

## 1. Service function (`src/modules/<module>/service.ts`)
```ts
import "server-only";
import { db } from "@/lib/db";
import { assertVerified, type Actor } from "@/lib/auth/actor";
import { forbidden, notFound, conflict } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export async function doThing(actor: Actor, id: string, input: DoThingInput) {
  assertVerified(actor);                                   // pending users can look, not transact
  return db.$transaction(async (tx) => {
    const row = await tx.trip.findUnique({ where: { id } });
    if (!row) throw notFound("Trip not found");
    if (row.driverId !== actor.driverId) throw forbidden(); // ownership: orgId for AGENCY, driverId for DRIVER
    // state changes: use transitionTrip(tx, ...) / the drawdown machine, never a raw status update
    await writeAudit(tx, { actorUserId: actor.userId, action: "THING_DONE", entityType: "Trip", entityId: id, before, after });
    return after;
  });
}
```
- Put the zod schema in the module's `schemas.ts` (or export it from service.ts as trips does).
- Messages are plain sentences that a user can act on. Use `conflict(msg, "CODE")` for state clashes (409).
- Cross-module calls: import the other module's `service.ts` only.
- Money: integer minor units; any money movement → `postTransaction` (see `/money-flow`).

## 2. Route (`src/app/api/<path>/route.ts`)
```ts
import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { doThing, doThingSchema } from "@/modules/<module>/service";

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["DRIVER"]);   // 401 if logged out, 403 wrong role
  const { id } = await params;                     // Next 15: params is a Promise
  const input = await parseJson(req, doThingSchema);
  return ok(await doThing(actor, id, input));
});
```
`route()` turns `AppError` and `ZodError` into JSON `{ error, code }` with the right status.

## 3. Client call
Use `ActionButton` (`src/components/actions.tsx`): it POSTs JSON, shows the error inline and calls
`router.refresh()`. For forms, use `api()` from `src/lib/client/api.ts`.

## 4. Tests
- Pure rules → a unit test next to the module (`*.test.ts`).
- Authorization → extend `"server enforces authorization"` in `e2e/demo.spec.ts` (expect 401/403).
- Then run `/verify`.
