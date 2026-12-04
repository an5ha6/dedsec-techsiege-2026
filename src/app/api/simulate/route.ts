import { seedReports } from "@/lib/domain";
import { generateAlerts } from "@/lib/triage";
import { all, record, replaceReports } from "@/lib/store";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("action" in body) || typeof body.action !== "string")
    return Response.json({ error: "action must be SEED, STRESS_500, or RESET" }, { status: 400 });
  if (body.action === "SEED") {
    const reports = seedReports(Date.now());
    replaceReports(reports);
    record({ at: Date.now(), actor: "SYSTEM", kind: "POLICY", action: "dataset re-seeded", justification: `${reports.length} seed reports restored` });
    return Response.json({ action: body.action, count: reports.length, reports });
  }
  if (body.action === "STRESS_500") {
    const started = performance.now();
    // Add the batch next to live reports instead of wiping them; RESET removes it again.
    const reports = [...all().filter((report) => !report.id.startsWith("SIM-")), ...generateAlerts(500, 2026, Date.now())];
    replaceReports(reports);
    record({ at: Date.now(), actor: "SYSTEM", kind: "EVIDENCE", action: "stress test: 500 alerts", justification: "Synthetic city-wide alert burst for load testing" });
    return Response.json({ action: body.action, count: reports.length, elapsedMs: performance.now() - started, reports });
  }
  if (body.action === "RESET") {
    const reports = all().filter((report) => !report.id.startsWith("SIM-"));
    replaceReports(reports);
    record({ at: Date.now(), actor: "SYSTEM", kind: "POLICY", action: "simulation cleared", justification: "Synthetic alerts removed" });
    return Response.json({ action: body.action, count: reports.length, reports });
  }
  return Response.json({ error: "Unsupported simulation action" }, { status: 400 });
}
