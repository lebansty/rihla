import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/jwt";

function logout(req: Request) {
  const res = NextResponse.redirect(new URL("/login", req.url), { status: 303 });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

export const GET = logout;
export const POST = logout;
