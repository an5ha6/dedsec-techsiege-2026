import { all } from "@/lib/store";
import { LOCALITIES } from "@/lib/domain";
import { buildQueue, parseCommand, POLICIES, triage } from "@/lib/triage";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("command" in body) || typeof body.command !== "string")
    return Response.json({ error: "command text required" }, { status: 400 });
  const commandText = body.command;
  const command = parseCommand(commandText);
  let reports = all();
  let reply = "No matching deterministic intent found";
  if (command.kind === "category") { reports = reports.filter((r) => r.category === command.category); reply = `Filtered to ${command.category}`; }
  if (command.kind === "focus") { reports = reports.filter((r) => r.locality === command.locality); reply = `Focused ${command.locality}`; }
  if (command.kind === "lens") reply = `Policy lens: ${POLICIES.find((p) => p.id === command.policy)?.label}`;
  if (command.kind === "escalate") { reports = reports.filter((r) => (r.escalationLevel ?? 0) > 0 || triage(r).sla.state === "breached"); reply = "Showing SLA escalations and breaches"; }
  if (command.kind === "reset") reply = "Showing all reports";
  if (command.kind === "unknown") {
    const locality = LOCALITIES.find((item) => commandText.toLowerCase().includes(item.name.toLowerCase()));
    if (locality) { reports = reports.filter((r) => r.locality === locality.name); reply = `Focused ${locality.name}`; }
  }
  const threshold = commandText.match(/(?:>|over|above)\s*(\d{1,3})/i)?.[1];
  if (threshold) { reports = reports.filter((r) => triage(r).score > Number(threshold)); reply = `Showing priority above ${threshold}`; }
  if (/critical/i.test(commandText)) reports = reports.filter((r) => triage(r).score >= 75);
  else if (/\bhigh\b/i.test(commandText)) reports = reports.filter((r) => triage(r).score >= 58);
  return Response.json({ command, reply, reports: buildQueue(reports), policies: POLICIES });
}
