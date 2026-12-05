// Self-check for the priority engine: `npm run check`.
import assert from "node:assert/strict";
import { seedReports, T0, type Report } from "./domain";
import { PATCH, POST } from "../app/api/reports/route";
import { GET as reporterGet } from "../app/api/reporter/route";
import { POST as simulate } from "../app/api/simulate/route";
import { all, ledger } from "./store";
import { POST as ledgerPost } from "../app/api/ledger/route";
import { POST as rtiPost } from "../app/api/rti/route";
import { GET as streamGet } from "../app/api/stream/route";
import { citizenRtiRequests, contractorScorecard, isFulfilled, ledgerCsv, RTI_REQUESTS, rtiDaysLeft, rtiPacket } from "./compliance";
import { drillForecast, monsoonBoost, parseOpenMeteo, RAIN_THRESHOLD_MM } from "./forecast";
import { citizenStatus, fromServer, toEvidence } from "./citizen-sync";
import { fallbackRoute, pointAlong } from "./route";
import { anonymizedRiskFeed, auditLogCsv, escalationLadder, evidenceIntegrity, formatIn, hazardByWard, lensComparison, nextForwards, resolutionTrend, slaBreakdown } from "./analytics";
import {
  adjustTrust,
  applyAutoEscalation,
  applyPatch,
  buildQueue,
  cluster,
  confidence,
  evidencePoint,
  findDuplicate,
  FACTORS,
  generateAlerts,
  haversineKm,
  nearestDepot,
  lensRanks,
  parseCommand,
  POLICIES,
  quotaStatus,
  reportFromEvidence,
  slaOf,
  triage,
} from "./triage";

const H = 3_600_000;
const now = T0;
const seed = seedReports(T0);
const q = buildQueue(seed, { now });

// Monsoon forecast: drains only, nothing below the threshold, and the drill lifts drains without touching roads.
{
  assert.equal(monsoonBoost("drain", 90, RAIN_THRESHOLD_MM - 0.1), 0, "no boost below the rain threshold");
  assert.equal(monsoonBoost("road", 90, 200), 0, "rain boosts drains only");
  assert.ok(monsoonBoost("drain", 90, 200) <= 12 && monsoonBoost("drain", 90, 200) > monsoonBoost("drain", 30, 200), "boost capped and scaled by cascade");
  const drill = drillForecast(now);
  assert.equal(drill.hourly.length, 48);
  const wet = buildQueue(seed, { now, rain48: drill.rain48 });
  const score = (xs: typeof q, id: string) => xs.find((t) => t.id === id)!.score;
  const drain = seed.find((r) => r.category === "drain")!;
  const road = seed.find((r) => r.category === "road")!;
  assert.ok(score(wet, drain.id) > score(q, drain.id), "drill raises drain priority");
  assert.equal(score(wet, road.id), score(q, road.id), "drill leaves roads alone");
  const start = new Date(now + 19_800_000).toISOString().slice(0, 13);
  const f = parseOpenMeteo({ hourly: { time: [`${start}:00`, "2099-01-01T01:00"], precipitation: [2.5, null] } }, now)!;
  assert.deepEqual([f.source, f.rain48, f.peak], ["live", 2.5, 2.5], "Open-Meteo hourly parses from the current IST hour");
  assert.equal(parseOpenMeteo({}, now), null);
}

// Defect liability: a repair that fails inside its DLP is the contractor's to fix.
{
  const byId = (id: string) => q.find((t) => t.id === id)!;
  assert.equal(byId("MNG-1002").liability?.active, true, "4-month-old repair with 24-month DLP is under liability");
  assert.equal(byId("MNG-1010").liability?.active, false, "14-month-old repair with 12-month DLP has expired");
  assert.ok(byId("MNG-1002").flags.some((x) => x.text.includes("defect liability")), "DLP flag shown on the case");
  const card = contractorScorecard(q, []);
  assert.ok(card[0].recoverableInr > 0 && card.every((r, i) => !i || card[i - 1].recoverableInr >= r.recoverableInr), "scorecard sorted by recoverable");
}

// 72-hour rule: forwards come soonest first and the ladder holds every open critical-class case once.
{
  const fw = nextForwards(q, 10);
  assert.ok(fw.every((x, i) => !i || fw[i - 1].inMs <= x.inMs), "forwards sorted soonest first");
  assert.ok(fw.every((x) => x.to !== "Ward Engineer"), "cases only ever move up");
  assert.equal(new Set(escalationLadder(q).flat().map((t) => t.id)).size, escalationLadder(q).flat().length);
  assert.deepEqual([formatIn(-1), formatIn(5 * H + 12 * 60_000), formatIn(30 * H)], ["now", "5h 12m", "1d 6h"]);
}

// Empty and malformed numeric inputs remain bounded and deterministic.
assert.deepEqual(buildQueue([], { now }), []);
const malformed = triage({ ...seed[0], condition: Number.NaN, usage: Number.POSITIVE_INFINITY, cascade: -20, severity: Number.NaN, evidenceCount: Number.NaN }, {
  weights: { condition: Number.NaN, usage: -5, cascade: 0, evidence: 0 },
  now,
});
assert.ok(Number.isFinite(malformed.score) && malformed.score >= 0 && malformed.score <= 100, "malformed factors and weights must not poison score");
assert.equal(malformed.factors.condition, 0);
assert.equal(malformed.factors.usage, 0);
assert.equal(malformed.factors.cascade, 0);
assert.equal(malformed.factors.evidence, 0);
const noWeights = triage(seed[0], { weights: { condition: 0, usage: 0, cascade: 0, evidence: 0 }, now });
assert.equal(noWeights.raw, 0, "zero weights produce a stable zero base score");

// score is 0–100 and breakdown + adjustments explain it
for (const t of q) {
  assert.ok(t.score >= 0 && t.score <= 100, `${t.id} score out of range`);
  const sum = FACTORS.reduce((s, f) => s + t.breakdown[f], 0) + t.adjustments.reduce((s, a) => s + a.pts, 0);
  assert.ok(Math.abs(Math.min(100, Math.max(0, sum)) - t.score) <= 1, `${t.id} breakdown ${sum} != score ${t.score}`);
}
for (let i = 1; i < q.length; i++) assert.ok(q[i - 1].score >= q[i].score, "queue not sorted");

// weights matter: evidence-only scoring of a verified item equals the evidence factor (+ SLA boosts)
const v = seed.find((r) => r.verified && r.id === "MNG-1008")!;
const ev = triage(v, { weights: { condition: 0, usage: 0, cascade: 0, evidence: 1 }, now });
assert.equal(ev.raw, ev.factors.evidence);

// ---- anti-gaming ----
const fresh = reportFromEvidence({ category: "drain", locality: "Bejai", severity: 5, note: "", reporterId: "dev-test-1" }, "MNG-9", now);
assert.ok(fresh.condition <= 70, "self-reported severity must not max out condition");
const lone = triage(fresh, { now });
const confirmed = triage({ ...fresh, verified: true, status: "verified" }, { now });
assert.ok(confidence(fresh) < 0.5 && lone.score < confirmed.score, "uncorroborated report must rank below the same verified report");
assert.ok(lone.flags.some((f) => f.text.includes("uncorroborated")));
const lowTrust = triage({ ...fresh, reporterTrust: 0.4 }, { now });
assert.ok(lowTrust.score < lone.score && lowTrust.flags.some((f) => f.tone === "bad"), "low-trust reporter weighs less");
const rejected = buildQueue([...seed, { ...seed[0], id: "X", status: "rejected", rejectedAs: "false" }], { now });
assert.equal(rejected.at(-1)!.id, "X", "rejected items sink to the bottom");

// trust moves and is bounded
assert.equal(adjustTrust(1, "verified"), 1.1);
assert.equal(adjustTrust(1, "false"), 0.65);
assert.equal(adjustTrust(0.3, "false"), 0.2);
assert.equal(adjustTrust(1.48, "verified"), 1.5);

// rolling 24 h quota
const subs = [now - 23 * H, now - 2 * H, now - H];
assert.deepEqual(quotaStatus(subs, now, 3), { cap: 3, used: 3, remaining: 0, resetAt: now + H });
assert.equal(quotaStatus(subs, now + 2 * H, 3).remaining, 1, "oldest report ages out after 24 h");

// proximity duplicate detection
const kod = seed.find((r) => r.id === "MNG-1001")!;
assert.equal(findDuplicate(seed, { category: "drain", lat: kod.lat + 0.001, lng: kod.lng })?.id, "MNG-1001");
assert.equal(findDuplicate(seed, { category: "road", lat: kod.lat + 0.001, lng: kod.lng }), null, "other category is not a duplicate");
assert.equal(findDuplicate(seed, { category: "drain", lat: kod.lat + 0.01, lng: kod.lng }), null, "1 km away is not a duplicate");
assert.equal(findDuplicate(seed, { category: "drain", locality: "Kodialbail", lat: kod.lat + 0.004, lng: kod.lng }), null, "same-locality duplicates remain capped at 300 m");
assert.equal(findDuplicate(seed, { category: "drain", lat: kod.lat + 0.004, lng: kod.lng }), null);
// Same-locality field points merge only when their exact distance is within 300 m.
for (let t = 0; t < 97 * 89; t += 131) {
  const point = evidencePoint({ locality: "Kodialbail" }, t);
  const found = findDuplicate(seed, { category: "drain", locality: "Kodialbail", ...point });
  assert.equal(found?.id ?? null, haversineKm(kod.lat, kod.lng, point.lat, point.lng) <= 0.3 ? "MNG-1001" : null);
}

// ---- depots & crew routes ----
assert.equal(nearestDepot(13.011, 74.793).id, "BKP", "Surathkal is served from Baikampady");
assert.equal(nearestDepot(12.8698, 74.843).id, "LBG", "Hampankatta is served from Lalbagh");
assert.equal(triage(seed.find((r) => r.locality === "Surathkal")!, { now }).depot.id, "BKP");
{
  const route = fallbackRoute([12.8862, 74.8406], [12.937, 74.837]);
  assert.deepEqual(route, fallbackRoute([12.8862, 74.8406], [12.937, 74.837]), "offline route is deterministic");
  assert.deepEqual(route[0], [12.8862, 74.8406]);
  assert.deepEqual(route.at(-1), [12.937, 74.837]);
  assert.deepEqual(pointAlong(route, 0), route[0]);
  assert.deepEqual(pointAlong(route, 1), route.at(-1));
  const mid = pointAlong(route, 0.5);
  assert.ok(mid[0] > 12.8862 && mid[0] < 12.937, "crew midpoint lies between depot and incident");
}

// ---- 72 h SLA & escalation ----
const crit: Report = { ...fresh, verified: true, createdAt: now };
assert.equal(slaOf(crit, now + 10 * H).state, "ok");
assert.equal(slaOf(crit, now + 60 * H).state, "at-risk");
assert.equal(slaOf(crit, now + 73 * H).state, "breached");
assert.equal(slaOf({ ...crit, severity: 2, cascade: 40, condition: 40 }, now + 99 * H).state, "none");
const stabilized = applyPatch(crit, { status: "stabilized" }, now + 50 * H);
assert.equal(slaOf(stabilized, now + 99 * H).state, "met", "stabilizing stops the clock");
assert.equal(slaOf(applyPatch(stabilized, { status: "open" }, now + 99 * H), now + 99 * H).state, "breached", "reopen restarts it");

const esc1 = applyAutoEscalation(crit, now + 73 * H)!;
assert.equal(esc1.escalationLevel, 1);
assert.equal(applyAutoEscalation(esc1, now + 80 * H), null, "no repeat escalation at same level");
assert.equal(applyAutoEscalation(esc1, now + 97 * H)!.escalationLevel, 2, "24 h further overdue goes to Commissioner");
assert.ok(triage(esc1, { now: now + 73 * H }).score > triage(crit, { now: now + 10 * H }).score, "breach + escalation boosts priority");
const manual = applyPatch(crit, { escalate: "Public safety" }, now);
assert.equal(manual.escalations![0].reason, "Public safety");

// manual escalation before the deadline must not hide the breach
const breaches = (r: Report) => (r.escalations ?? []).filter((e) => e.auto).length;
const mB1 = applyAutoEscalation(manual, now + 73 * H)!;
assert.ok(mB1, "breach logged even though already at Executive Engineer");
assert.equal(mB1.escalationLevel, 1, "no extra rung for the same stage");
assert.equal(breaches(mB1), 1);
assert.match(mB1.escalations!.at(-1)!.reason, /already with Executive Engineer/);
assert.equal(applyAutoEscalation(mB1, now + 80 * H), null, "stage 1 logged once");
const mB2 = applyAutoEscalation(mB1, now + 97 * H)!;
assert.equal(mB2.escalationLevel, 2);
assert.equal(breaches(mB2), 2);
assert.equal(applyAutoEscalation(mB2, now + 120 * H), null, "stage 2 logged once");
// manually at the top rung: both stages still logged, level stays at Commissioner
const top = applyPatch(manual, { escalate: "Ward councillor complaint" }, now);
const tB2 = applyAutoEscalation(applyAutoEscalation(top, now + 73 * H)!, now + 97 * H)!;
assert.equal(tB2.escalationLevel, 2);
assert.equal(breaches(tB2), 2);
// first seen already 24 h+ overdue: one stage-2 entry, no later stage-1 entry
const late = applyAutoEscalation(crit, now + 98 * H)!;
assert.equal(late.escalationLevel, 2);
assert.equal(applyAutoEscalation(late, now + 99 * H), null);

// seed SLA mix is deterministic: something breached, something at risk
const states = q.map((t) => t.sla.state);
assert.ok(states.includes("breached") && states.includes("at-risk"));

// ---- policy lenses ----
const ranks = POLICIES.map((p) => buildQueue(seed, { weights: p.weights, equity: p.equity, now }).map((t) => t.id).join());
assert.ok(new Set(ranks).size === 3, "each lens produces a different ranking");
const r = lensRanks(seed, "MNG-1016", now);
assert.ok(r.balanced > 0 && r.safety > 0 && r.equity > 0);

// ---- stress test is deterministic and fast ----
const a = generateAlerts(500, 2026, now);
assert.deepEqual(a, generateAlerts(500, 2026, now));
const t0 = performance.now();
const sq = buildQueue(a, { now });
const cl = cluster(sq);
const ms = performance.now() - t0;
assert.equal(cl.reduce((s, c) => s + c.count, 0), 500);
assert.ok(ms < 200, `500 alerts took ${ms}ms`);

// ---- commander ----
assert.deepEqual(parseCommand("prioritize drains"), { kind: "category", category: "drain" });
assert.deepEqual(parseCommand("focus Kodialbail"), { kind: "focus", locality: "Kodialbail" });
assert.deepEqual(parseCommand("dispatch top critical"), { kind: "dispatch", count: 3 });
assert.deepEqual(parseCommand("safety first"), { kind: "lens", policy: "safety" });
assert.deepEqual(parseCommand("escalate overdue"), { kind: "escalate" });
assert.equal(parseCommand("   ").kind, "unknown", "empty command is handled");

async function checkApiInputs() {
  // Route-handler input validation (no external services or persistent setup required).
  const badJson = await POST(new Request("http://localhost/api/reports", { method: "POST", body: "{" }));
  assert.equal(badJson.status, 400, "malformed report JSON is rejected");
  const badPatch = await PATCH(new Request("http://localhost/api/reports", { method: "PATCH", body: JSON.stringify({ id: "MNG-1001", status: "not-a-status" }) }));
  assert.equal(badPatch.status, 400, "malformed report status is rejected");
  const forbidden = await PATCH(new Request("http://localhost/api/reports", { method: "PATCH", headers: { "Content-Type": "application/json", "x-role": "CITIZEN" }, body: JSON.stringify({ id: "MNG-1001", status: "verified" }) }));
  assert.equal(forbidden.status, 403, "citizens cannot verify reports");
  const badReporter = await reporterGet(new Request("http://localhost/api/reporter?id=x"));
  assert.equal(badReporter.status, 400, "malformed reporter id is rejected");
  const deviceId = `quota-${Date.now()}`;
  for (const category of ["road", "drain", "water"])
    await POST(new Request("http://localhost/api/reports", { method: "POST", headers: { "Content-Type": "application/json", "x-device-id": deviceId }, body: JSON.stringify({ category, locality: "Hampankatta", severity: 2 }) }));
  const fourth = await POST(new Request("http://localhost/api/reports", { method: "POST", headers: { "Content-Type": "application/json", "x-device-id": deviceId }, body: JSON.stringify({ category: "lighting", locality: "Hampankatta", severity: 2 }) }));
  assert.equal(fourth.status, 429, "fourth device report is rate limited");
  assert.equal((await fourth.json()).code, "RATE_LIMIT_EXCEEDED");

  // A second device corroborating raises evidence trust above the author's own.
  const corr = await POST(new Request("http://localhost/api/reports", { method: "POST", headers: { "x-device-id": `corr-${Date.now()}` }, body: JSON.stringify({ category: "drain", locality: "Kodialbail", severity: 5, lat: kod.lat, lng: kod.lng }) }));
  const corrBody = await corr.json();
  assert.equal(corrBody.kind, "corroborated");
  assert.equal(corrBody.report.id, "MNG-1001");
  assert.ok(corrBody.report.effectiveEvidenceTrust > 1, "corroboration adds evidence trust");

  // /citizen reports map onto the evidence API and come back trackable.
  const citizen = { id: "MNG-2026-00001", type: "Pothole" as const, title: "Pothole", description: "Deep pothole by the bus stop", severity: 4, locationName: "Kadri Park Road", latitude: 12.8851, longitude: 74.8563, status: "reported" as const, reportedAt: new Date().toISOString() };
  const ev = toEvidence(citizen, `cit-${Date.now()}`, Date.now())!;
  assert.equal(ev.category, "road");
  assert.equal(ev.locality, "Kadri");
  assert.equal(toEvidence({ ...citizen, type: "Garbage" }, "cit-x1234", 0), null, "garbage stays local");
  assert.equal(toEvidence({ ...citizen, latitude: 12.6, longitude: 74.5 }, "cit-x1234", 0)!.lat, undefined, "out-of-area pins fall back to locality centre");
  const sent = await POST(new Request("http://localhost/api/reports", { method: "POST", body: JSON.stringify(ev) }));
  assert.equal(sent.status, 201, "citizen evidence is accepted");
  const back = fromServer((await sent.json()).report);
  assert.equal(back.type, "Pothole");
  assert.equal(back.status, "reported");
  assert.equal(citizenStatus("stabilized"), "in-progress");

  // Analytics over the live store (it now holds citizen reports with device IDs).
  {
    const live = all();
    const lq = buildQueue(live, { now: Date.now() });
    const feed = JSON.stringify(anonymizedRiskFeed(lq, Date.now()));
    for (const r of live) for (const id of [...(r.reporterIds ?? []), r.originalReporterId ?? ""].filter(Boolean)) assert.ok(!feed.includes(id), `risk feed leaks device id ${id}`);
    for (const key of ["reporterIds", "originalReporterId", "corroborators", "corroborations", "photo", "note"]) assert.ok(!feed.includes(`"${key}"`), `risk feed carries ${key}`);
    const csv = auditLogCsv(lq);
    assert.ok(csv.startsWith("time_ist,event,report_id"));
    for (const r of live) for (const id of r.reporterIds ?? []) assert.ok(!csv.includes(id), "audit CSV leaks device id");
    const sla = slaBreakdown(lq);
    const slaActive = lq.filter((t) => ["ok", "at-risk", "breached"].includes(t.sla.state)).length;
    assert.equal(sla.rows.reduce((s, r) => s + r.ok + r.atRisk + r.breached, 0), slaActive, "SLA breakdown counts every live SLA item");
    const hz = hazardByWard(lq, 99);
    assert.equal(hz.reduce((s, w) => s + w.total, 0), lq.filter((t) => !["resolved", "rejected"].includes(t.status)).length);
    const top4 = hazardByWard(lq, 4);
    const corridorsOpen = new Set(hz.filter((w) => w.corridor).map((w) => w.locality));
    assert.ok(top4.length <= Math.max(4, corridorsOpen.size) && [...corridorsOpen].every((c) => top4.some((w) => w.locality === c)), "corridor wards always stay on the hazard chart");
    const tr = resolutionTrend(lq, Date.now());
    assert.equal(tr.length, 7);
    assert.deepEqual(resolutionTrend(lq, Date.now()), tr, "trend is deterministic");
    assert.ok(tr.every((d) => d.resolved <= d.reported && d.slaPct >= 0 && d.slaPct <= 100));
    const ev = evidenceIntegrity(live);
    assert.equal(ev.verified + ev.corroborated + ev.single + ev.flaggedDuplicate + ev.flaggedFalse, live.length);
    const lenses = lensComparison(live, Date.now(), 1_500_000);
    assert.equal(lenses.length, 3);
    for (const l of lenses) assert.ok(l.fundedCostInr <= 1_500_000 || l.utilizationPct === 100);
    for (const l of lenses) assert.equal(l.fundedItems.length, l.funded, "lens drill-down lists every funded case");
  }

  // Action ledger: seed history, evidence intake, operator patches with score/rank deltas, client entries.
  {
    const log = ledger();
    assert.ok(log.some((e) => e.kind === "EVIDENCE" && e.action === "reported" && e.assetId === "MNG-1001"), "seed intake backfilled");
    assert.ok(log.some((e) => e.kind === "EVIDENCE" && e.action === "corroborated" && e.actor === "CITIZEN"), "corroboration recorded");
    const n = log.length;
    await PATCH(new Request("http://localhost/api/reports", { method: "PATCH", body: JSON.stringify({ id: "MNG-1003", status: "dispatched", actor: "COMMANDER", reason: "check" }) }));
    const d = ledger().at(-1)!;
    assert.equal(ledger().length, n + 1);
    assert.ok(d.kind === "DISPATCH" && d.actor === "COMMANDER" && d.assetId === "MNG-1003" && d.rankTo !== undefined && d.scoreTo !== undefined, "dispatch logged with rank and score");
    await PATCH(new Request("http://localhost/api/reports", { method: "PATCH", body: JSON.stringify({ id: "MNG-1003", escalate: "check escalation", actor: "SYSTEM" }) }));
    const esc = ledger().at(-1)!;
    assert.ok(esc.kind === "ESCALATION" && esc.actor === "OPERATOR", "server-only actors cannot be claimed by clients");
    const bad = await ledgerPost(new Request("http://localhost/api/ledger", { method: "POST", body: JSON.stringify({ actor: "SLA TIMER", kind: "POLICY", action: "x", justification: "" }) }));
    assert.equal(bad.status, 400, "client cannot post as SLA timer");
    const ok = await ledgerPost(new Request("http://localhost/api/ledger", { method: "POST", body: JSON.stringify({ id: "C-check-1", actor: "RTI DESK", kind: "POLICY", action: "RTI fulfilled", assetId: RTI_REQUESTS[0].id, justification: "check" }) }));
    assert.equal(ok.status, 201);
    await ledgerPost(new Request("http://localhost/api/ledger", { method: "POST", body: JSON.stringify({ id: "C-check-1", actor: "RTI DESK", kind: "POLICY", action: "RTI fulfilled", assetId: RTI_REQUESTS[0].id, justification: "check" }) }));
    assert.equal(ledger().filter((e) => e.id === "C-check-1").length, 1, "client entries are idempotent by ID");
    assert.ok(isFulfilled(RTI_REQUESTS[0].id, ledger()) && !isFulfilled(RTI_REQUESTS[1].id, ledger()));
    const lq = buildQueue(all(), { now: Date.now() });
    for (const r of RTI_REQUESTS) {
      const pk = rtiPacket(r, lq, ledger(), Date.now());
      const text = JSON.stringify(pk.json) + pk.csv;
      for (const rep of all()) for (const id of rep.reporterIds ?? []) assert.ok(!text.includes(id), `RTI packet ${r.id} leaks a device id`);
    }
    assert.ok(rtiPacket(RTI_REQUESTS[0], lq, ledger(), Date.now()).cases > 0, "Kodialbail drain request matches live cases");
    assert.ok(ledgerCsv(ledger()).startsWith("time_ist,actor,type,action"));

    // Citizen RTI filing: scope is validated, the device ID never reaches the ledger, and a device gets 3 a day.
    const file = (body: object) => rtiPost(new Request("http://localhost/api/rti", { method: "POST", body: JSON.stringify(body) }));
    const dev = "dev-rti-check-1";
    assert.equal((await file({ deviceId: dev, subject: "short" })).status, 400, "RTI subject needs 10+ characters");
    const filed = await file({ deviceId: dev, subject: "Storm drain repair spend in Kodialbail", localities: ["Kodialbail", "Atlantis"], categories: ["drain", "rocket"] });
    assert.equal(filed.status, 201);
    const { id: rtiId } = (await filed.json()) as { id: string };
    const req = citizenRtiRequests(ledger()).find((r) => r.id === rtiId)!;
    assert.deepEqual([req.localities, req.categories], [["Kodialbail"], ["drain"]], "unknown wards and categories are dropped");
    assert.equal(rtiDaysLeft(req, req.receivedAt!), 30);
    assert.ok(!JSON.stringify(ledger()).includes(dev), "RTI ledger entry carries no device ID");
    assert.ok(rtiPacket(req, lq, ledger(), Date.now()).cases > 0, "citizen RTI scope matches live cases");
    await file({ deviceId: dev, subject: "Second request for the same ward" });
    await file({ deviceId: dev, subject: "Third request for the same ward" });
    assert.equal((await file({ deviceId: dev, subject: "Fourth request should hit the quota" })).status, 429, "RTI quota is 3 per device per day");
  }

  // Poll fallback (for tunnels that buffer SSE): a snapshot with a revision, then 204 until something changes.
  {
    const first = await streamGet(new Request("http://localhost/api/stream?poll=-1"));
    const { rev, reports } = (await first.json()) as { rev: number; reports: Report[] };
    assert.ok(reports.length > 0, "poll snapshot carries reports");
    assert.equal((await streamGet(new Request(`http://localhost/api/stream?poll=${rev}`))).status, 204, "unchanged snapshot is skipped");
  }

  // Stress test adds 500 alerts next to live reports, and RESET removes only those.
  const before = all().length;
  const stress = await simulate(new Request("http://localhost/api/simulate", { method: "POST", body: JSON.stringify({ action: "STRESS_500" }) }));
  assert.equal((await stress.json()).count, before + 500, "stress keeps live reports");
  const reset = await simulate(new Request("http://localhost/api/simulate", { method: "POST", body: JSON.stringify({ action: "RESET" }) }));
  assert.equal((await reset.json()).count, before, "reset removes only simulated alerts");

  // SEED is the full demo reset: added reports and ledger entries go, seeds come back.
  const seeded = (await (await simulate(new Request("http://localhost/api/simulate", { method: "POST", body: JSON.stringify({ action: "SEED" }) }))).json()) as { count: number; ledger: unknown[] };
  assert.equal(seeded.count, seedReports(T0).length, "seed restores only seed reports");
  assert.equal(all().length, seeded.count, "store holds the seeds");
  assert.equal(ledger().length, seeded.ledger.length, "ledger back to seed history");

  console.log(
    `triage ok: top=${q[0].id} (${q[0].score}, ${q[0].sla.state}), lone citizen ${lone.score} vs verified ${confirmed.score}, ` +
      `lens ranks MNG-1016 ${JSON.stringify(r)}, 500 alerts in ${ms.toFixed(1)}ms -> ${cl.length} clusters`,
  );
}

void checkApiInputs().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
