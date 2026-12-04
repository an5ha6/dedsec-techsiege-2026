import { CLIENT_ACTORS, LEDGER_KINDS } from "@/lib/domain";
import { ledger, record } from "@/lib/store";

const ID = /^[\w-]{3,64}$/;
const ASSET = /^[\w/-]{3,40}$/;

export async function GET() {
  return Response.json({ entries: ledger() });
}

/** Operator-side actions that happen in the browser (commander, lens, RTI desk, simulated items). */
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return Response.json({ error: "Expected an object" }, { status: 400 });
  const errors: Record<string, string> = {};
  if (!CLIENT_ACTORS.includes(b.actor)) errors.actor = `Expected one of: ${CLIENT_ACTORS.join(", ")}`;
  if (!LEDGER_KINDS.includes(b.kind)) errors.kind = `Expected one of: ${LEDGER_KINDS.join(", ")}`;
  if (typeof b.action !== "string" || !b.action || b.action.length > 80) errors.action = "Text of 1–80 characters";
  if (typeof b.justification !== "string" || b.justification.length > 240) errors.justification = "Text of at most 240 characters";
  if (b.assetId !== undefined && (typeof b.assetId !== "string" || !ASSET.test(b.assetId))) errors.assetId = "Report or request ID";
  if (b.id !== undefined && (typeof b.id !== "string" || !ID.test(b.id))) errors.id = "Client entry ID";
  if (Object.keys(errors).length) return Response.json({ error: "Invalid ledger entry", fields: errors }, { status: 400 });
  const entry = record({ id: b.id, at: Date.now(), actor: b.actor, kind: b.kind, action: b.action, assetId: b.assetId, justification: b.justification });
  return Response.json(entry, { status: 201 });
}
