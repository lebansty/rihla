import { errorResponse } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { getTrackSnapshot } from "@/modules/tracking/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Server-Sent Events: pushes new GPS pings, ETA and trip status every ~2 s. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let actor;
  try {
    actor = await requireActor();
  } catch (e) {
    return errorResponse(e);
  }
  const { id } = await params;
  // Authorization check up front (throws 403/404 before the stream opens).
  try {
    await getTrackSnapshot(actor, id, new Date());
  } catch (e) {
    return errorResponse(e);
  }

  const encoder = new TextEncoder();
  let since: Date | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const push = async () => {
        try {
          const snap = await getTrackSnapshot(actor, id, since);
          if (snap.pings.length) since = new Date(snap.pings[snap.pings.length - 1].recordedAt);
          send("snapshot", snap);
        } catch (e) {
          send("error", { message: (e as Error).message });
        }
      };
      controller.enqueue(encoder.encode("retry: 3000\n\n"));
      await push();
      timer = setInterval(push, 2000);
      req.signal.addEventListener("abort", () => {
        clearInterval(timer);
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
