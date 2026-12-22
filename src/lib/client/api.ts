import { toast } from "@/components/toast";

/** Small fetch wrapper for client components: JSON in, JSON out, server error messages surfaced as Error. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

/** Saves and changes take at least this long, so the button's spinner is always seen before the screen changes. */
export const MIN_ACTION_MS = 600;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * `success`: show a green toast with this message when the call succeeds.
 * `errorToast`: also show the error as a red toast (callers still get the thrown error for inline messages).
 */
export async function api<T = unknown>(path: string, opts: { method?: string; json?: unknown; form?: FormData; success?: string; errorToast?: boolean } = {}): Promise<T> {
  const method = opts.method ?? (opts.json !== undefined || opts.form ? "POST" : "GET");
  const started = Date.now();
  const slow = method !== "GET";
  try {
    const res = await fetch(path, {
      method,
      headers: opts.json !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.form ?? (opts.json !== undefined ? JSON.stringify(opts.json) : undefined),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    if (slow) await wait(MIN_ACTION_MS - (Date.now() - started));
    if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data.code);
    if (opts.success) toast.success(opts.success);
    return data as T;
  } catch (e) {
    if (!(e instanceof ApiError) && slow) await wait(MIN_ACTION_MS - (Date.now() - started));
    const err = e instanceof ApiError ? e : new ApiError("Network problem. Check your connection and try again.", 0);
    if (opts.errorToast) toast.error(err.message);
    throw err;
  }
}
