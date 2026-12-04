import { CATEGORIES, CLIENT_ACTORS, LOCALITIES, STATUSES, type Category, type LedgerActor, type Status } from "@/lib/domain";
import { addEvidence, updateReport } from "@/lib/store";

const MAX_PHOTO = 120_000; // client downscales to a thumbnail; reject anything larger
const REPORTER_ID = /^[\w-]{6,64}$/;

export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) return Response.json({ error: "Malformed JSON payload", fields: { body: "Expected an object" } }, { status: 400 });
  const errors: Record<string, string> = {};
  if (typeof b.category !== "string" || !CATEGORIES.includes(b.category)) errors.category = `Expected one of: ${CATEGORIES.join(", ")}`;
  if (typeof b.locality !== "string" || !LOCALITIES.some((l) => l.name === b.locality)) errors.locality = "Unknown Mangaluru locality";
  if (b.lat !== undefined && (typeof b.lat !== "number" || !Number.isFinite(b.lat) || b.lat < 12.75 || b.lat > 13.15)) errors.lat = "Must be a finite latitude between 12.75 and 13.15";
  if (b.lng !== undefined && (typeof b.lng !== "number" || !Number.isFinite(b.lng) || b.lng < 74.75 || b.lng > 75.05)) errors.lng = "Must be a finite longitude between 74.75 and 75.05";
  if (b.severity !== undefined && (!Number.isInteger(b.severity) || b.severity < 1 || b.severity > 5)) errors.severity = "Must be an integer from 1 to 5";
  if (b.note !== undefined && (typeof b.note !== "string" || b.note.length > 280)) errors.note = "Must be text of at most 280 characters";
  if (Object.keys(errors).length) return Response.json({ error: "Invalid report payload", fields: errors }, { status: 400 });
  const reporterId = request.headers.get("x-device-id") ?? b.deviceId ?? b.reporterId ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown-client";
  if (typeof reporterId !== "string" || !REPORTER_ID.test(reporterId)) return Response.json({ error: "Valid device identifier required", fields: { deviceId: "Use 6–64 letters, numbers, underscores, or hyphens" } }, { status: 400 });
  const photo = typeof b.photo === "string" && b.photo.startsWith("data:image/") && b.photo.length <= MAX_PHOTO ? b.photo : undefined;
  const res = addEvidence({
    category: b.category as Category,
    locality: b.locality,
    severity: Number(b.severity) || 3,
    note: typeof b.note === "string" ? b.note : "",
    photo,
    lat: typeof b.lat === "number" ? b.lat : undefined,
    lng: typeof b.lng === "number" ? b.lng : undefined,
    sentAt: typeof b.sentAt === "number" ? b.sentAt : undefined,
    reporterId,
  });
  if (res.kind === "quota") {
    const resetAt = res.reporter.quota.resetAt ?? Date.now() + 86_400_000;
    return Response.json({ error: "Daily report limit reached", code: "RATE_LIMIT_EXCEEDED", limit: res.reporter.quota.cap, remaining: 0, retryAfterMs: Math.max(0, resetAt - Date.now()), resetAt, ...res }, { status: 429 });
  }
  if (res.kind === "self-repeat")
    return Response.json({ error: `You already reported this as ${res.report.id}`, ...res }, { status: 409 });
  return Response.json(res, { status: res.kind === "created" ? 201 : 200 });
}

export async function PATCH(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b.id !== "string") return Response.json({ error: "id required" }, { status: 400 });
  if (b.status !== undefined && !STATUSES.includes(b.status)) return Response.json({ error: "bad status" }, { status: 400 });
  const role = request.headers.get("x-role")?.toUpperCase() ?? "DISPATCHER";
  if (role === "CITIZEN" && (b.status === "verified" || b.status === "resolved")) return Response.json({ error: "Citizen role cannot verify or resolve reports", code: "FORBIDDEN" }, { status: 403 });
  if (b.flag !== undefined && b.flag !== "duplicate" && b.flag !== "false") return Response.json({ error: "bad flag" }, { status: 400 });
  // Ledger actor: an allow-listed client label, else derived from the role header.
  const actor: LedgerActor = role === "CITIZEN" ? "CITIZEN" : CLIENT_ACTORS.includes(b.actor) ? b.actor : role === "CREW" ? "FIELD CREW" : "OPERATOR";
  const r = updateReport(
    b.id,
    { status: b.status as Status | undefined, flag: b.flag, escalate: typeof b.escalate === "string" ? b.escalate.slice(0, 200) : undefined },
    actor,
    typeof b.reason === "string" ? b.reason.slice(0, 200) : undefined,
  );
  return r ? Response.json(r) : Response.json({ error: "not found" }, { status: 404 });
}
