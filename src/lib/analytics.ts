// Analytics & intel: pure aggregations over the live queue, plus anonymized exports.
import { AUTHORITIES, CATEGORIES, CLOSED, locality, type Category, type Report } from "./domain";
import { planBudgetAllocation } from "./feasibility";
import { buildQueue, POLICIES, type PolicyId, type Triaged } from "./triage";

/** High-accident / flood corridors called out on the hazard chart. */
export const CORRIDORS = ["Kodialbail", "Padil", "Kankanady", "Hampankatta"];

const open = (t: Triaged) => !CLOSED.includes(t.status) && t.status !== "rejected";

// ---- 1. Hazard frequency by ward & category ----
export interface WardHazard {
  locality: string;
  ward: number;
  total: number;
  byCategory: Record<Category, number>;
  meanScore: number;
  critical: number;
  corridor: boolean;
}

export function hazardByWard(queue: Triaged[], limit = 12): WardHazard[] {
  const rows = new Map<string, WardHazard>();
  for (const t of queue.filter(open)) {
    const row = rows.get(t.locality) ?? {
      locality: t.locality,
      ward: locality(t.locality).ward,
      total: 0,
      byCategory: Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>,
      meanScore: 0,
      critical: 0,
      corridor: CORRIDORS.includes(t.locality),
    };
    row.meanScore = (row.meanScore * row.total + t.score) / (row.total + 1);
    row.total++;
    row.byCategory[t.category]++;
    if (t.band === "critical") row.critical++;
    rows.set(t.locality, row);
  }
  const ranked = [...rows.values()]
    .map((r) => ({ ...r, meanScore: Math.round(r.meanScore) }))
    .sort((a, b) => b.total * b.meanScore - a.total * a.meanScore);
  // Corridors always stay on the chart, even when a stress test floods the top ranks.
  const pinned = ranked.filter((r, i) => r.corridor && i >= limit);
  const keep = new Set([...ranked.slice(0, limit - pinned.length), ...pinned]);
  return ranked.filter((r) => keep.has(r));
}

// ---- 2. 72 h SLA & escalation breakdown ----
export interface SlaRow {
  authority: string;
  ok: number;
  atRisk: number;
  breached: number;
}

export function slaBreakdown(queue: Triaged[]): { rows: SlaRow[]; met: number; missed: number; noSla: number } {
  const rows: SlaRow[] = AUTHORITIES.map((a) => ({ authority: a, ok: 0, atRisk: 0, breached: 0 }));
  let met = 0;
  let missed = 0;
  let noSla = 0;
  for (const t of queue) {
    if (t.status === "rejected") continue;
    const s = t.sla.state;
    if (s === "met") met++;
    else if (s === "missed") missed++;
    else if (s === "none") noSla += open(t) ? 1 : 0;
    else {
      const row = rows[Math.min(t.escalationLevel ?? 0, rows.length - 1)];
      if (s === "ok") row.ok++;
      else if (s === "at-risk") row.atRisk++;
      else row.breached++;
    }
  }
  return { rows, met, missed, noSla };
}

// ---- 2b. The 72 h rule: who holds each critical case, and which case is forwarded next ----
const HOUR = 3_600_000;
/** Escalation windows per rung: Ward Engineer until 72 h, Executive Engineer for the next 24 h, then the Commissioner. */
export const LADDER = [
  { authority: AUTHORITIES[0], window: "0–72 h" },
  { authority: AUTHORITIES[1], window: "72–96 h" },
  { authority: AUTHORITIES[2], window: "96 h +" },
];

const slaOpen = (t: Triaged) => open(t) && t.sla.applies && t.sla.state !== "met" && t.sla.state !== "missed";

/** Open critical-class cases grouped by the authority that currently holds them. */
export function escalationLadder(queue: Triaged[]): Triaged[][] {
  const rungs: Triaged[][] = LADDER.map(() => []);
  for (const t of queue.filter(slaOpen)) rungs[Math.min(t.escalationLevel ?? 0, rungs.length - 1)].push(t);
  return rungs;
}

export interface Forward {
  item: Triaged;
  /** Time until the 72 h clock forwards the case one rung up (ms, may be negative while the sweep catches up). */
  inMs: number;
  to: string;
}

/** Cases the SLA clock will forward next, soonest first. */
export function nextForwards(queue: Triaged[], limit = 3): Forward[] {
  const out: Forward[] = [];
  for (const t of queue.filter(slaOpen)) {
    const level = t.escalationLevel ?? 0;
    if (t.sla.state !== "breached" && level < 1) out.push({ item: t, inMs: t.sla.remainingMs, to: AUTHORITIES[1] });
    else if (level < 2) out.push({ item: t, inMs: t.sla.remainingMs + 24 * HOUR, to: AUTHORITIES[2] });
  }
  return out.sort((a, b) => a.inMs - b.inMs).slice(0, limit);
}

export function formatIn(ms: number): string {
  if (ms <= 0) return "now";
  const h = ms / HOUR;
  return h >= 24 ? `${Math.floor(h / 24)}d ${Math.floor(h % 24)}h` : `${Math.floor(h)}h ${String(Math.floor((h % 1) * 60)).padStart(2, "0")}m`;
}

// ---- 3. Policy lens budget & risk trade-off ----
export interface LensPlan {
  id: PolicyId;
  label: string;
  funded: number;
  open: number;
  fundedCostInr: number;
  utilizationPct: number;
  criticalFunded: number;
  criticalOpen: number;
  /** Sum of cascade-risk index across funded items, as a share of all open cascade risk. */
  riskCoveredPct: number;
  top: string[];
  /** Funded items as scored under this lens, in funding order. */
  fundedItems: Triaged[];
}

export function lensComparison(reports: Report[], now: number, budgetInr: number, rain48 = 0): LensPlan[] {
  return POLICIES.map((p) => {
    const q = buildQueue(reports, { weights: p.weights, equity: p.equity, now, rain48 }).filter(open);
    const plan = planBudgetAllocation(q, budgetInr);
    const funded = new Set(plan.fundedIds);
    const risk = (xs: Triaged[]) => xs.reduce((s, t) => s + t.cascade, 0);
    const crit = q.filter((t) => t.band === "critical");
    return {
      id: p.id,
      label: p.label,
      funded: funded.size,
      open: q.length,
      fundedCostInr: plan.fundedCostInr,
      utilizationPct: plan.utilizationPct,
      criticalFunded: crit.filter((t) => funded.has(t.id)).length,
      criticalOpen: crit.length,
      riskCoveredPct: Math.round((risk(q.filter((t) => funded.has(t.id))) / Math.max(1, risk(q))) * 100),
      top: q.filter((t) => funded.has(t.id)).slice(0, 3).map((t) => t.id),
      fundedItems: q.filter((t) => funded.has(t.id)),
    };
  });
}

// ---- 4. Evidence integrity & anti-gaming ----
export interface Integrity {
  verified: number;
  corroborated: number;
  single: number;
  mergedSubmissions: number;
  flaggedDuplicate: number;
  flaggedFalse: number;
  lowTrust: number;
}

export function evidenceIntegrity(reports: Report[]): Integrity {
  const out: Integrity = { verified: 0, corroborated: 0, single: 0, mergedSubmissions: 0, flaggedDuplicate: 0, flaggedFalse: 0, lowTrust: 0 };
  for (const r of reports) {
    out.mergedSubmissions += Math.max(0, (r.reporterIds?.length ?? 1) - 1);
    if (r.status === "rejected") {
      if (r.rejectedAs === "false") out.flaggedFalse++;
      else out.flaggedDuplicate++;
      continue;
    }
    if (r.source === "citizen" && (r.effectiveEvidenceTrust ?? r.reporterTrust ?? 1) < 0.8) out.lowTrust++;
    if (r.verified) out.verified++;
    else if (r.evidenceCount >= 2) out.corroborated++;
    else out.single++;
  }
  return out;
}

// ---- 5. Resolution trend, last 7 days ----
export interface TrendDay {
  label: string;
  /** Start of the IST day, ms. */
  start: number;
  reported: number;
  resolved: number;
  slaPct: number;
}

const DAY = 86_400_000;
const IST = 19_800_000;

/**
 * Daily reported / resolved / SLA compliance for the last 7 IST days. The store only holds the live
 * session, so each day starts from a deterministic illustrative baseline (same date, same numbers)
 * and live reports are added on top; today's SLA figure is the live one.
 */
export function resolutionTrend(queue: Triaged[], now: number): TrendDay[] {
  const today = Math.floor((now + IST) / DAY);
  const live = queue.filter((t) => ["ok", "at-risk", "breached", "met", "missed"].includes(t.sla.state));
  const liveSla = live.length ? Math.round((live.filter((t) => t.sla.state !== "breached" && t.sla.state !== "missed").length / live.length) * 100) : 100;
  return Array.from({ length: 7 }, (_, i) => {
    const day = today - 6 + i;
    const h = Math.imul(day ^ 0x9e3779b9, 2654435761) >>> 0;
    const base = 12 + (h % 11);
    // Stress-test alerts are left out of the daily counts so 500 synthetic items don't flatten the week.
    const mine = queue.filter((t) => !t.id.startsWith("SIM-") && Math.floor((t.createdAt + IST) / DAY) === day);
    return {
      label: new Date(day * DAY).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
      start: day * DAY - IST,
      reported: base + mine.length,
      resolved: Math.round(base * (0.5 + ((h >>> 8) % 30) / 100)) + mine.filter((t) => t.status === "resolved").length,
      slaPct: i === 6 ? liveSla : 86 + ((h >>> 16) % 11),
    };
  });
}

// ---- Exports ----
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : 0);

/**
 * Ward-level risk feed for audits, insurers and logistics risk APIs. Built from an allow-list of fields,
 * so reporter/device IDs, corroborator lists, photos and free-text notes can never leak into it.
 * Incident points are rounded to 3 decimals (about 100 m).
 */
export function anonymizedRiskFeed(queue: Triaged[], now: number) {
  const active = queue.filter(open);
  const wards = [...new Set(active.map((t) => t.locality))].map((name) => {
    const xs = active.filter((t) => t.locality === name);
    return {
      ward: locality(name).ward,
      locality: name,
      openCases: xs.length,
      criticalCases: xs.filter((t) => t.band === "critical").length,
      hazardScoreMean: mean(xs.map((t) => t.score)),
      hazardScoreMax: Math.max(...xs.map((t) => t.score)),
      cascadingRiskIndex: mean(xs.map((t) => t.cascade)),
      conditionDeficitMean: mean(xs.map((t) => t.condition)),
      slaBreached: xs.filter((t) => t.sla.state === "breached").length,
      slaAtRisk: xs.filter((t) => t.sla.state === "at-risk").length,
      byCategory: Object.fromEntries(CATEGORIES.map((c) => [c, xs.filter((t) => t.category === c).length])),
      backlogInr: xs.reduce((s, t) => s + t.costInr, 0),
    };
  });
  return {
    schema: "mng-infra.risk-feed/v1",
    generatedAt: new Date(now).toISOString(),
    notice: "Anonymized: no reporter or device identifiers, photos or free-text notes. Demo data uses illustrative seed and ward metrics.",
    wards: wards.sort((a, b) => b.hazardScoreMean * b.openCases - a.hazardScoreMean * a.openCases),
    incidents: active.map((t) => ({
      ref: t.id,
      category: t.category,
      ward: locality(t.locality).ward,
      locality: t.locality,
      lat: round3(t.lat),
      lng: round3(t.lng),
      priorityScore: t.score,
      band: t.band,
      cascadingRisk: t.cascade,
      condition: t.condition,
      slaState: t.sla.state,
      escalationLevel: t.escalationLevel ?? 0,
      evidenceCount: t.evidenceCount,
      verified: t.verified,
      estCostInr: t.costInr,
      crewEtaMin: t.etaMin,
    })),
  };
}

const csvCell = (v: string | number | boolean) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const istTime = (t: number) => new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour12: false }).replace(",", "");

/** RTI / audit log: one row per report creation and per escalation step. No reporter or device identifiers. */
export function auditLogCsv(queue: Triaged[]): string {
  const head = ["time_ist", "event", "report_id", "ward", "locality", "category", "authority", "reason", "mode", "current_status", "priority_score", "sla_state", "evidence_count", "verified"];
  const rows: [number, ...(string | number | boolean)[]][] = [];
  for (const t of queue) {
    const base = [t.id, locality(t.locality).ward, t.locality, t.category];
    const tail = [t.status, t.score, t.sla.state, t.evidenceCount, t.verified];
    rows.push([t.createdAt, "reported", ...base, AUTHORITIES[0], t.source === "citizen" ? "citizen evidence" : `${t.source} source`, "intake", ...tail]);
    for (const e of t.escalations ?? []) rows.push([e.at, "escalated", ...base, AUTHORITIES[e.level] ?? AUTHORITIES.at(-1)!, e.reason, e.auto ? "auto" : "manual", ...tail]);
    if (t.status === "rejected") rows.push([t.createdAt, `flagged ${t.rejectedAs ?? "duplicate"}`, ...base, t.authority, "excluded from queue", "manual", ...tail]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  return [head, ...rows.map(([at, ...rest]) => [istTime(at), ...rest])].map((r) => r.map(csvCell).join(",")).join("\n");
}
