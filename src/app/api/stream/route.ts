import { all, ledger, revision, subscribe, type StreamEvent } from "@/lib/store";

/**
 * SSE feed of reports and ledger entries. `?poll=<rev>` returns one JSON snapshot instead (204 when nothing changed)
 * for clients behind proxies that buffer event streams, such as Cloudflare quick tunnels.
 */
export async function GET(request: Request) {
  const poll = new URL(request.url).searchParams.get("poll");
  if (poll !== null) {
    const rev = revision();
    if (poll === String(rev)) return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    return Response.json({ type: "snapshot", reports: all(), ledger: ledger(), rev }, { headers: { "Cache-Control": "no-store" } });
  }
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (e: StreamEvent) => controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      send({ type: "snapshot", reports: all(), ledger: ledger() });
      const unsub = subscribe(send);
      const ping = setInterval(() => { if (!closed) controller.enqueue(enc.encode(":keepalive\n\n")); }, 15_000);
      const onAbort = () => {
        cleanup();
        try { controller.close(); } catch { /* Stream may already be closed by the runtime. */ }
      };
      cleanup = () => {
        closed = true;
        clearInterval(ping);
        unsub();
        request.signal.removeEventListener("abort", onAbort);
      };
      request.signal.addEventListener("abort", onAbort, { once: true });
      if (request.signal.aborted) onAbort();
    },
    cancel: () => cleanup(),
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
