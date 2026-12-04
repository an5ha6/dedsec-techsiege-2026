import { CATEGORIES, LOCALITIES, STATUSES, type Category, type Status } from "@/lib/domain";
import { addEvidence, updateReport } from "@/lib/store";

const MAX_PHOTO = 120_000; // client downscales to a thumbnail; reject anything larger
const REPORTER_ID = /^[\w-]{6,64}$/;

export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b || !CATEGORIES.includes(b.category) || !LOCALITIES.some((l) => l.name === b.locality))
    return Response.json({ error: "category and locality required" }, { status: 400 });
  if (typeof b.reporterId !== "string" || !REPORTER_ID.test(b.reporterId))
    return Response.json({ error: "reporterId required" }, { status: 400 });
  const photo = typeof b.photo === "string" && b.photo.startsWith("data:image/") && b.photo.length <= MAX_PHOTO ? b.photo : undefined;
  const res = addEvidence({
    category: b.category as Category,
    locality: b.locality,
    severity: Number(b.severity) || 3,
    note: typeof b.note === "string" ? b.note : "",
    photo,
    sentAt: typeof b.sentAt === "number" ? b.sentAt : undefined,
    reporterId: b.reporterId,
  });
  if (res.kind === "quota")
    return Response.json({ error: "Daily report limit reached", ...res }, { status: 429 });
  if (res.kind === "self-repeat")
    return Response.json({ error: `You already reported this as ${res.report.id}`, ...res }, { status: 409 });
  return Response.json(res, { status: res.kind === "created" ? 201 : 200 });
}

export async function PATCH(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b.id !== "string") return Response.json({ error: "id required" }, { status: 400 });
  if (b.status !== undefined && !STATUSES.includes(b.status)) return Response.json({ error: "bad status" }, { status: 400 });
  if (b.flag !== undefined && b.flag !== "duplicate" && b.flag !== "false") return Response.json({ error: "bad flag" }, { status: 400 });
  const r = updateReport(b.id, {
    status: b.status as Status | undefined,
    flag: b.flag,
    escalate: typeof b.escalate === "string" ? b.escalate : undefined,
  });
  return r ? Response.json(r) : Response.json({ error: "not found" }, { status: 404 });
}
