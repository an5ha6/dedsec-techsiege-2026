// Self-check for municipal feasibility, cost breakdown, crew capacity, and budget allocation helpers.
import assert from "node:assert/strict";
import { TOTAL_CREWS, seedReports, T0, type Report } from "./domain";
import {
  checkDispatchFeasibility,
  computeMunicipalBudget,
  computeResourcePool,
  estimateDraftRepair,
  estimateRepair,
  planBudgetAllocation,
} from "./feasibility";
import { buildQueue, reportFromEvidence, triage } from "./triage";

const seed = seedReports(T0);
const queue = buildQueue(seed, { now: T0 });

// Itemized repair estimates match triage.ts cost/effort/ETA and sum exactly.
for (const item of queue) {
  const est = estimateRepair(item);
  assert.equal(est.costInr, item.costInr, `${item.id} cost mismatch`);
  assert.equal(est.effortHours, item.effortHours, `${item.id} effort mismatch`);
  assert.equal(est.etaMin, item.etaMin, `${item.id} eta mismatch`);
  assert.equal(est.materialInr + est.laborInr + est.equipmentInr, est.costInr, `${item.id} itemized sum mismatch`);
  assert.ok(est.crewSize >= 2 && est.etaMin >= 12);
}

// Draft estimate for unsubmitted field reports.
const draft = estimateDraftRepair({ category: "drain", locality: "Hampankatta", severity: 5 });
assert.ok(draft.costInr > 0 && draft.effortHours > 0 && draft.etaMin >= 12 && draft.slaEligible);

// Verification gating blocks immediate dispatch on uncorroborated single citizen report.
const fresh = reportFromEvidence(
  { category: "road", locality: "Bejai", severity: 4, note: "Shoulder collapsed", reporterId: "dev-check-1" },
  "MNG-9991",
  T0,
);
const poolEmpty = computeResourcePool(seed);
const budgetStd = computeMunicipalBudget(seed);
const unverifiedCheck = checkDispatchFeasibility(triage(fresh, { now: T0 }), poolEmpty, budgetStd);
assert.equal(unverifiedCheck.status, "verification-needed");
assert.equal(unverifiedCheck.canDispatch, false);

// Crew capacity constraint triggers when all 14 crews are deployed.
const saturatedReports: Report[] = seed.map((r, i) => (i < TOTAL_CREWS ? { ...r, status: "dispatched" } : r));
const fullPool = computeResourcePool(saturatedReports);
assert.equal(fullPool.availableCrews, 0);
const verifiedFresh = triage({ ...fresh, verified: true, status: "verified" }, { now: T0 });
const crewBlocked = checkDispatchFeasibility(verifiedFresh, fullPool, computeMunicipalBudget(saturatedReports, 5_000_000));
assert.equal(crewBlocked.status, "crew-constrained");
assert.equal(crewBlocked.canDispatch, false);

// Budget constraint triggers when remaining budget cannot cover estimated repair cost.
const tightBudget = computeMunicipalBudget(seed, 50_000);
const budgetBlocked = checkDispatchFeasibility(verifiedFresh, poolEmpty, tightBudget);
assert.equal(budgetBlocked.status, "budget-constrained");
assert.equal(budgetBlocked.withinBudget, false);
assert.equal(budgetBlocked.canDispatch, false);

// Budget allocation plan respects cap and funds more items when budget rises.
const planTight = planBudgetAllocation(queue, 1_000_000);
const planSurge = planBudgetAllocation(queue, 2_500_000);
assert.ok(planTight.fundedCostInr <= 1_000_000);
assert.ok(planTight.deferredIds.length > 0);
assert.ok(planSurge.fundedIds.length >= planTight.fundedIds.length);

console.log(
  `feasibility ok: ${queue.length} items verified, tight plan funds ${planTight.fundedIds.length}/${queue.length} ` +
    `(${planTight.utilizationPct}% used) vs surge ${planSurge.fundedIds.length}/${queue.length}`,
);
