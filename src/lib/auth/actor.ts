import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Role, VerificationStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/http";
import { SESSION_COOKIE, signSession, verifySession, type SessionPayload } from "./jwt";

/** The authenticated user plus the org / driver profile they act for. Loaded from the DB on every request. */
export interface Actor {
  userId: string;
  role: Role;
  name: string;
  phone: string;
  timezone: string;
  language: string;
  countryCode: string;
  orgId: string | null;
  orgName: string | null;
  driverId: string | null;
  verificationStatus: VerificationStatus;
}

/** Mobile app requests send `X-Rihla-Client: mobile` and carry their session in `X-Rihla-Token` (not a cookie). */
export const MOBILE_CLIENT_HEADER = "x-rihla-client";
export const MOBILE_TOKEN_HEADER = "x-rihla-token";

/**
 * Log the user in. Browsers get the httpOnly cookie; the mobile app gets the token back in the JSON body
 * (spread the result into the response).
 */
export async function startSession(req: Request, p: SessionPayload): Promise<{ token?: string; role?: string }> {
  if (req.headers.get(MOBILE_CLIENT_HEADER) === "mobile") return { token: await signSession(p), role: p.role };
  await setSessionCookie(p);
  return {};
}

export async function setSessionCookie(p: SessionPayload): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await signSession(p), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && (process.env.APP_URL ?? "").startsWith("https"),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function loadActor(userId: string): Promise<Actor | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { driver: true, memberships: { include: { org: true }, take: 1 } },
  });
  if (!user) return null;
  const org = user.memberships[0]?.org ?? null;
  let verificationStatus: VerificationStatus = "VERIFIED";
  if (user.role === "AGENCY") verificationStatus = org?.verificationStatus ?? "PENDING";
  if (user.role === "DRIVER") verificationStatus = user.driver?.verificationStatus ?? "PENDING";
  return {
    userId: user.id,
    role: user.role,
    name: user.name,
    phone: user.phone,
    timezone: user.timezone,
    language: user.language,
    countryCode: user.countryCode,
    orgId: org?.id ?? null,
    orgName: org?.name ?? null,
    driverId: user.driver?.id ?? null,
    verificationStatus,
  };
}

export async function getActor(): Promise<Actor | null> {
  const appToken = (await headers()).get(MOBILE_TOKEN_HEADER);
  const session = appToken ? await verifySession(appToken) : await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  return loadActor(session.uid);
}

/** For API routes: 401 if not logged in, 403 if the role is not allowed. */
export async function requireActor(roles?: Role[]): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw new AppError(401, "Please log in", "UNAUTHENTICATED");
  if (roles && !roles.includes(actor.role)) throw new AppError(403, "You do not have access to this action", "FORBIDDEN");
  return actor;
}

/** For pages: redirect to login (or to the user's own home) instead of throwing. */
export async function requirePageActor(roles: Role[]): Promise<Actor> {
  const actor = await getActor();
  // Session cookie without a user (e.g. after a demo reset): clear it via the logout route.
  if (!actor) redirect("/api/auth/logout");
  if (!roles.includes(actor.role)) redirect("/api/auth/logout");
  return actor;
}

/** Pending or rejected users can look around but cannot transact. */
export function assertVerified(actor: Actor): void {
  if (actor.verificationStatus !== "VERIFIED") {
    throw new AppError(403, "Your account is pending verification by the Rihla team.", "NOT_VERIFIED");
  }
}
