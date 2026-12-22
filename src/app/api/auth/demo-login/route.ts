import { z } from "zod";
import { forbidden, notFound, ok, parseJson, route } from "@/lib/http";
import { config } from "@/lib/config";
import { getUserById } from "@/modules/identity/service";
import { startSession } from "@/lib/auth/actor";
import { ROLE_HOME } from "@/lib/auth/jwt";
import { DEMO_ACCOUNTS } from "@/modules/admin/demoAccounts";

const schema = z.object({ userId: z.string() });

/** Demo mode only: one-tap login for the seeded demo accounts. */
export const POST = route(async (req) => {
  if (!config().DEMO_MODE) throw forbidden("Demo login is disabled");
  const { userId } = await parseJson(req, schema);
  if (!DEMO_ACCOUNTS.some((a) => a.userId === userId)) throw forbidden("Not a demo account");
  const user = await getUserById(userId);
  if (!user) throw notFound("Demo data not found. Run `npm run seed`.");
  const app = await startSession(req, { uid: user.id, role: user.role });
  return ok({ redirect: ROLE_HOME[user.role], ...app });
});
