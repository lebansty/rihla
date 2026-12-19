import { NextResponse, type NextRequest } from "next/server";
import { ROLE_HOME, SESSION_COOKIE, verifySession, type SessionRole } from "@/lib/auth/jwt";

/**
 * First line of defence: send unauthenticated users to /login and keep each role inside its own area.
 * Every page and API route ALSO checks the role and ownership on the server (see lib/auth/actor.ts).
 */
const AREAS: [string, SessionRole][] = [
  ["/agency", "AGENCY"],
  ["/driver", "DRIVER"],
  ["/admin", "ADMIN"],
  ["/lender", "LENDER"],
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/investor" && process.env.DEMO_MODE === "false" && session?.role !== "ADMIN") {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const area = AREAS.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + "/"));
  if (area) {
    if (!session) {
      const url = new URL("/login", req.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (session.role !== area[1]) return NextResponse.redirect(new URL(ROLE_HOME[session.role], req.url));
  }

  if ((pathname === "/login" || pathname === "/") && session) {
    return NextResponse.redirect(new URL(ROLE_HOME[session.role], req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/investor", "/agency/:path*", "/driver/:path*", "/admin/:path*", "/lender/:path*"],
};
