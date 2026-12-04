import { CATEGORIES, LOCALITIES, type Category } from "@/lib/domain";
import { fileRti } from "@/lib/store";

const PLACES = new Set(LOCALITIES.map((l) => l.name));

/** POST { deviceId, subject, localities?, categories? } → 201 { id, receivedAt, dueAt } | 429 quota. */
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return Response.json({ error: "invalid body" }, { status: 400 });
  const subject = typeof b.subject === "string" ? b.subject.trim().replace(/\s+/g, " ") : "";
  if (typeof b.deviceId !== "string" || !/^[\w-]{6,64}$/.test(b.deviceId)) return Response.json({ error: "invalid device" }, { status: 400 });
  if (subject.length < 10 || subject.length > 200) return Response.json({ error: "Describe the information you need in 10–200 characters." }, { status: 400 });
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 3) : []);
  const localities = list(b.localities).filter((l): l is string => typeof l === "string" && PLACES.has(l));
  const categories = list(b.categories).filter((c): c is Category => CATEGORIES.includes(c));
  const r = fileRti({ deviceId: b.deviceId, subject, localities, categories });
  if (r.kind === "quota") return Response.json({ error: "Daily RTI limit reached", resetAt: r.resetAt }, { status: 429 });
  return Response.json(r, { status: 201 });
}
