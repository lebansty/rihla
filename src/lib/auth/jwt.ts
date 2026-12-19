// Edge-safe JWT helpers (used by middleware and server code).
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "rihla_session";
export type SessionRole = "AGENCY" | "DRIVER" | "ADMIN" | "LENDER";
export interface SessionPayload {
  uid: string;
  role: SessionRole;
}

function key(): Uint8Array {
  const secret = process.env.SESSION_SECRET || "dev-only-insecure-session-secret-change-me";
  return new TextEncoder().encode(secret);
}

export async function signSession(p: SessionPayload): Promise<string> {
  return new SignJWT({ uid: p.uid, role: p.role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    if (typeof payload.uid !== "string" || typeof payload.role !== "string") return null;
    return { uid: payload.uid, role: payload.role as SessionRole };
  } catch {
    return null;
  }
}

export const ROLE_HOME: Record<SessionRole, string> = {
  AGENCY: "/agency",
  DRIVER: "/driver",
  ADMIN: "/admin",
  LENDER: "/lender",
};
