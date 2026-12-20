import { redirectTo } from "@/lib/http";
import { SESSION_COOKIE } from "@/lib/auth/jwt";

function logout() {
  // Relative Location: stays on the public domain behind the proxy (req.url would be http://localhost:3000).
  const res = redirectTo("/login", 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

export const GET = logout;
export const POST = logout;
