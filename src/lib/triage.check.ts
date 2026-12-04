// Self-check for the priority engine: `npm run check`.
import assert from "node:assert/strict";
import { seedReports } from "./domain";
import { buildQueue, cluster, DEFAULT_WEIGHTS, FACTORS, generateAlerts, parseCommand, triage } from "./triage";

const seed = seedReports();
const q = buildQueue(seed);

// score is 0–100 and the breakdown explains it
for (const t of q) {
  assert.ok(t.score >= 0 && t.score <= 100, `${t.id} score out of range`);
  const sum = FACTORS.reduce((s, f) => s + t.breakdown[f], 0);
  assert.ok(Math.abs(sum - t.score) <= 1, `${t.id} breakdown ${sum} != score ${t.score}`);
}
// queue is sorted by score
for (let i = 1; i < q.length; i++) assert.ok(q[i - 1].score >= q[i].score, "queue not sorted");

// weights matter: evidence-only scoring equals the evidence factor
const ev = triage(seed[0], { condition: 0, usage: 0, cascade: 0, evidence: 1 });
assert.equal(ev.score, ev.factors.evidence);

// stress test is deterministic and fast
const a = generateAlerts(500);
assert.deepEqual(a, generateAlerts(500));
const t0 = performance.now();
const sq = buildQueue(a, DEFAULT_WEIGHTS);
const cl = cluster(sq);
const ms = performance.now() - t0;
assert.equal(cl.reduce((s, c) => s + c.count, 0), 500);
assert.ok(ms < 200, `500 alerts took ${ms}ms`);

// commander
assert.deepEqual(parseCommand("prioritize drains"), { kind: "category", category: "drain" });
assert.deepEqual(parseCommand("focus Kodialbail"), { kind: "focus", locality: "Kodialbail" });
assert.deepEqual(parseCommand("dispatch top critical"), { kind: "dispatch", count: 3 });

console.log(`triage ok: top=${q[0].id} (${q[0].score}), 500 alerts in ${ms.toFixed(1)}ms -> ${cl.length} clusters`);
