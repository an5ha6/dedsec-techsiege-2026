// Municipal resource feasibility, repair cost breakdown, crew capacity, and budget trade-off helpers.
import { CLOSED, TOTAL_CREWS, locality, type Category, type Report } from "./domain";
import { COST_BASE, EFFORT_BASE, haversineKm, inr, nearestDepot, slaApplies, type Triaged } from "./triage";

export const DEFAULT_WARD_BUDGET_INR = 1_500_000;
export const SHIFT_HOURS_PER_CREW = 8;

export const BUDGET_PRESETS_INR = [
  { id: "tight", label: "₹10L Tight", amount: 1_000_000 },
  { id: "standard", label: "₹15L Standard", amount: 1_500_000 },
  { id: "surge", label: "₹25L Monsoon", amount: 2_500_000 },
] as const;

const COST_SHARES: Record<Category, { material: number; labor: number; equipment: number }> = {
  road: { material: 0.52, labor: 0.28, equipment: 0.2 },
  drain: { material: 0.3, labor: 0.42, equipment: 0.28 },
  water: { material: 0.45, labor: 0.35, equipment: 0.2 },
  lighting: { material: 0.58, labor: 0.27, equipment: 0.15 },
  building: { material: 0.5, labor: 0.38, equipment: 0.12 },
};

const BASE_CREW_SIZE: Record<Category, number> = {
  road: 4,
  drain: 4,
  water: 3,
  lighting: 2,
  building: 4,
};

export interface RepairEstimate {
  costInr: number;
  materialInr: number;
  laborInr: number;
  equipmentInr: number;
  effortHours: number;
  etaMin: number;
  distanceKm: number;
  crewSize: number;
  slaEligible: boolean;
}

export interface ResourcePool {
  totalCrews: number;
  deployedCrews: number;
  availableCrews: number;
  shiftHoursPerCrew: number;
  availableShiftHours: number;
}

export interface MunicipalBudget {
  totalInr: number;
  committedInr: number;
  activeBacklogInr: number;
  remainingInr: number;
  utilizationPct: number;
}

export type FeasibilityStatus =
  | "feasible"
  | "verification-needed"
  | "crew-constrained"
  | "budget-constrained"
  | "closed";

export interface FeasibilityCheck {
  status: FeasibilityStatus;
  canDispatch: boolean;
  withinBudget: boolean;
  withinCrewCapacity: boolean;
  withinSingleShift: boolean;
  budgetSharePct: number;
  remainingAfterInr: number;
  reasons: string[];
  tradeoffNote: string;
}

export interface BudgetAllocationPlan {
  budgetInr: number;
  totalBacklogInr: number;
  fundedCostInr: number;
  remainingBudgetInr: number;
  fundedIds: string[];
  deferredIds: string[];
  totalEffortHours: number;
  crewsRequired: number;
  crewsAvailable: number;
  utilizationPct: number;
}

/**
 * Estimate itemized repair cost, crew travel ETA from MCC Depot, repair hours, and crew size.
 * Matches triage.ts cost/effort/ETA formulas so command center and field views stay consistent.
 */
export function estimateRepair(
  input: Pick<Report, "category" | "condition" | "lat" | "lng"> & Partial<Pick<Report, "severity" | "cascade">>,
): RepairEstimate {
  const scale = 0.5 + input.condition / 66;
  const costInr = Math.round((COST_BASE[input.category] * scale) / 500) * 500;
  const shares = COST_SHARES[input.category];
  const materialInr = Math.round((costInr * shares.material) / 100) * 100;
  const laborInr = Math.round((costInr * shares.labor) / 100) * 100;
  const equipmentInr = Math.max(0, costInr - materialInr - laborInr);
  const effortHours = Math.round(EFFORT_BASE[input.category] * scale * 10) / 10;
  const depot = nearestDepot(input.lat, input.lng);
  const rawDistKm = haversineKm(depot.lat, depot.lng, input.lat, input.lng);
  const distanceKm = Math.round(rawDistKm * 10) / 10;
  const etaMin = Math.round(12 + (rawDistKm / 22) * 60);
  const severeJob = input.condition >= 80 || (input.severity ?? 3) >= 5;
  const crewSize = BASE_CREW_SIZE[input.category] + (severeJob ? 1 : 0);
  const slaEligible = slaApplies({
    severity: input.severity ?? 3,
    cascade: input.cascade ?? 50,
    condition: input.condition,
  } as Report);

  return {
    costInr,
    materialInr,
    laborInr,
    equipmentInr,
    effortHours,
    etaMin,
    distanceKm,
    crewSize,
    slaEligible,
  };
}

/** Estimate repair cost, ETA, and hours for an unsubmitted mobile field draft. */
export function estimateDraftRepair(input: { category: Category; locality: string; severity: number }): RepairEstimate {
  const l = locality(input.locality);
  const sev = Math.min(5, Math.max(1, Math.round(input.severity)));
  const condition = 30 + sev * 8;
  const cascadeByCategory: Record<Category, number> = { road: 50, drain: 72, water: 68, lighting: 45, building: 55 };
  return estimateRepair({
    category: input.category,
    condition,
    severity: sev,
    cascade: cascadeByCategory[input.category],
    lat: l.lat,
    lng: l.lng,
  });
}

/** Summarize active field crew deployment against total municipal crew strength. */
export function computeResourcePool(reports: Report[], totalCrews = TOTAL_CREWS): ResourcePool {
  const dispatched = reports.filter((r) => r.status === "dispatched").length;
  const deployedCrews = Math.min(totalCrews, dispatched);
  const availableCrews = Math.max(0, totalCrews - deployedCrews);
  return {
    totalCrews,
    deployedCrews,
    availableCrews,
    shiftHoursPerCrew: SHIFT_HOURS_PER_CREW,
    availableShiftHours: availableCrews * SHIFT_HOURS_PER_CREW,
  };
}

/** Compute committed municipal budget (dispatched + stabilized) and open backlog exposure. */
export function computeMunicipalBudget(reports: Report[], totalBudgetInr = DEFAULT_WARD_BUDGET_INR): MunicipalBudget {
  let committedInr = 0;
  let activeBacklogInr = 0;

  for (const r of reports) {
    if (CLOSED.includes(r.status)) continue;
    const cost = estimateRepair(r).costInr;
    activeBacklogInr += cost;
    if (r.status === "dispatched" || r.status === "stabilized") committedInr += cost;
  }

  const remainingInr = Math.max(0, totalBudgetInr - committedInr);
  const utilizationPct = totalBudgetInr > 0 ? Math.min(100, Math.round((committedInr / totalBudgetInr) * 100)) : 100;

  return {
    totalInr: totalBudgetInr,
    committedInr,
    activeBacklogInr,
    remainingInr,
    utilizationPct,
  };
}

/** Evaluate whether a single triaged item can be dispatched immediately given crew & budget constraints. */
export function checkDispatchFeasibility(item: Triaged, pool: ResourcePool, budget: MunicipalBudget): FeasibilityCheck {
  if (CLOSED.includes(item.status)) {
    return {
      status: "closed",
      canDispatch: false,
      withinBudget: true,
      withinCrewCapacity: true,
      withinSingleShift: true,
      budgetSharePct: 0,
      remainingAfterInr: budget.remainingInr,
      reasons: [`Item is ${item.status}`],
      tradeoffNote: "Closed out of active dispatch pool",
    };
  }

  const alreadyCommitted = item.status === "dispatched" || item.status === "stabilized";
  const withinBudget = alreadyCommitted || item.costInr <= budget.remainingInr;
  const withinCrewCapacity = alreadyCommitted || pool.availableCrews > 0;
  const withinSingleShift = item.effortHours <= pool.shiftHoursPerCrew;
  const budgetSharePct = budget.totalInr > 0 ? Math.round((item.costInr / budget.totalInr) * 1000) / 10 : 0;
  const remainingAfterInr = alreadyCommitted ? budget.remainingInr : budget.remainingInr - item.costInr;

  const reasons: string[] = [];
  let status: FeasibilityStatus = "feasible";

  if (!item.dispatchReady) {
    status = "verification-needed";
    reasons.push("Needs field verification or 3+ corroborating reports");
  } else if (!withinCrewCapacity) {
    status = "crew-constrained";
    reasons.push(`All ${pool.totalCrews} MCC crews are currently deployed`);
  } else if (!withinBudget) {
    status = "budget-constrained";
    reasons.push(`Needs ${inr(item.costInr)} vs ${inr(budget.remainingInr)} remaining`);
  }

  if (!withinSingleShift) {
    reasons.push(`${item.effortHours}h repair exceeds ${pool.shiftHoursPerCrew}h single shift`);
  }

  const canDispatch = status === "feasible" && item.status !== "dispatched" && item.status !== "stabilized";

  const tradeoffNote =
    status === "verification-needed"
      ? "Verify on site to unlock crew dispatch"
      : status === "crew-constrained"
        ? "Stabilize an active job to free a crew"
        : status === "budget-constrained"
          ? "Defer lower-priority repair or raise emergency cap"
          : withinSingleShift
            ? `Fits 1 shift · leaves ${inr(Math.max(0, remainingAfterInr))}`
            : `Multi-shift (${item.effortHours}h) · leaves ${inr(Math.max(0, remainingAfterInr))}`;

  return {
    status,
    canDispatch,
    withinBudget,
    withinCrewCapacity,
    withinSingleShift,
    budgetSharePct,
    remainingAfterInr,
    reasons,
    tradeoffNote,
  };
}

/**
 * Greedily allocate the priority-sorted active queue against a municipal budget cap
 * to show which items can be funded now vs deferred.
 */
export function planBudgetAllocation(
  queue: Triaged[],
  totalBudgetInr = DEFAULT_WARD_BUDGET_INR,
  totalCrews = TOTAL_CREWS,
): BudgetAllocationPlan {
  const active = queue.filter((t) => !CLOSED.includes(t.status));
  const totalBacklogInr = active.reduce((sum, t) => sum + t.costInr, 0);

  let remaining = totalBudgetInr;
  let fundedCostInr = 0;
  let totalEffortHours = 0;
  const fundedSet = new Set<string>();

  // Reserve budget for already-dispatched/stabilized work first so active field jobs stay funded.
  for (const t of active) {
    if (t.status === "dispatched" || t.status === "stabilized") {
      fundedSet.add(t.id);
      fundedCostInr += t.costInr;
      totalEffortHours += t.effortHours;
      remaining -= t.costInr;
    }
  }

  for (const t of active) {
    if (fundedSet.has(t.id)) continue;
    if (t.costInr <= remaining) {
      fundedSet.add(t.id);
      fundedCostInr += t.costInr;
      totalEffortHours += t.effortHours;
      remaining -= t.costInr;
    }
  }

  const fundedIds = active.filter((t) => fundedSet.has(t.id)).map((t) => t.id);
  const deferredIds = active.filter((t) => !fundedSet.has(t.id)).map((t) => t.id);
  const crewsDeployed = active.filter((t) => t.status === "dispatched").length;
  const crewsRequired = active.filter((t) => fundedSet.has(t.id) && t.status !== "stabilized").length;

  return {
    budgetInr: totalBudgetInr,
    totalBacklogInr,
    fundedCostInr,
    remainingBudgetInr: Math.max(0, remaining),
    fundedIds,
    deferredIds,
    totalEffortHours: Math.round(totalEffortHours * 10) / 10,
    crewsRequired,
    crewsAvailable: Math.max(0, totalCrews - Math.min(totalCrews, crewsDeployed)),
    utilizationPct: totalBudgetInr > 0 ? Math.min(100, Math.round((fundedCostInr / totalBudgetInr) * 100)) : 100,
  };
}
