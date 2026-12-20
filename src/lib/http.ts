import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export const forbidden = (msg = "You do not have access to this resource") => new AppError(403, msg, "FORBIDDEN");
export const notFound = (msg = "Not found") => new AppError(404, msg, "NOT_FOUND");
export const badRequest = (msg: string, code = "BAD_REQUEST") => new AppError(400, msg, code);
export const conflict = (msg: string, code = "CONFLICT") => new AppError(409, msg, code);

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof AppError) {
    return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  }
  if (e instanceof ZodError) {
    const first = e.issues[0];
    const msg = first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input";
    return NextResponse.json({ error: msg, code: "VALIDATION", issues: e.issues }, { status: 400 });
  }
  console.error("[api] unexpected error", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wrap a route handler so AppError / ZodError become clean JSON responses. */
export function route<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest("Request body must be JSON");
  }
  return schema.parse(body);
}

/**
 * Redirect with the Location header exactly as given. Use a path ("/login") rather than `new URL(path, req.url)`:
 * behind the reverse proxy req.url is the internal http://localhost:3000, which would leak into the redirect.
 */
export function redirectTo(location: string, status: 302 | 303 | 307 = 303): NextResponse {
  return new NextResponse(null, { status, headers: { Location: location } });
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}
