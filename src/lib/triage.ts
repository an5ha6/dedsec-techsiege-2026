// Explainable priority engine. Pure functions only, so client and server score identically.
import {
  AUTHORITIES,
  CATEGORIES,
  CLOSED,
  DEPOTS,
  LOCALITIES,
  MONTH,
  SLA_HOURS,
  T0,
  locality,
  type Category,
  type Depot,
  type RejectReason,
  type Report,
  type Source,
  type Status,
} from "./domain";
import { monsoonBoost } from "./forecast";

export const FACTORS = ["condition", "usage", "cascade", "evidence"] as const;
export type Factor = (typeof FACTORS)[number];
export type Weights = Record<Factor, number>;

export const FACTOR_LABEL: Record<Factor, string> = {
  condition: "Asset condition",
  usage: "Usage / traffic load",
  cascade: "Cascading risk",
  evidence: "Citizen evidence",
};

export const DEFAULT_WEIGHTS: Weights = { condition: 35, usage: 25, cascade: 25, evidence: 15 };

// ---- Policy lenses: named weightings so trade-offs are explicit, not hidden in the code ----

export type PolicyId = "balanced" | "safety" | "equity";
export interface Policy {
  id: PolicyId;
  label: string;
  blurb: string;
  weights: Weights;
  /** Max bonus points for wards with a high service gap. */
  equity: number;
}
export const POLICIES: Policy[] = [
  { id: "balanced", label: "Balanced", blurb: "Default weights across all four factors", weights: DEFAULT_WEIGHTS, equity: 0 },
  { id: "safety", label: "Safety-First", blurb: "Cascading risk dominates; traffic matters less", weights: { condition: 30, usage: 15, cascade: 45, evidence: 10 }, equity: 0 },
  { id: "equity", label: "Equity-First", blurb: "Down-weights traffic (favours centre); boosts under-served wards", weights: { condition: 35, usage: 10, cascade: 25, evidence: 15 }, equity: 15 },
];

export interface ScoreCtx {
  weights: Weights;
  /** Equity lens bonus (0 = off). */
  equity: number;
  /** Clock for SLA maths. Passed in so scoring stays deterministic. */
  now: number;
  /** Forecast rainfall over the next 48 h (mm); boosts drains at flood risk. */
  rain48: number;
}

export type Band = "critical" | "high" | "medium" | "low";
export type SlaState = "none" | "ok" | "at-risk" | "breached" | "met" | "missed";

export interface Sla {
  applies: boolean;
  deadline: number;
  remainingMs: number;
  state: SlaState;
}

export interface Flag {
  tone: "good" | "warn" | "bad";
  text: string;
}

export interface Triaged extends Report {
  score: number;
  /** Weighted factor sum before adjustments. */
  raw: number;
  band: Band;
  /** Points each factor contributes; breakdown + adjustments = score (±rounding, clamped 0–100). */
  breakdown: Record<Factor, number>;
  adjustments: { label: string; pts: number }[];
  factors: Record<Factor, number>;
  confidence: number;
  trust: number;
  trustLabel: string;
  flags: Flag[];
  sla: Sla;
  /** Set when the asset has a contractor repair on record. */
  liability?: Liability;
  authority: string;
  costInr: number;
  effortHours: number;
  etaMin: number;
  /** Yard the crew rolls from. */
  depot: Depot;
  dispatchReady: boolean;
  reasons: string[];
}

const H = 3_600_000;

/** Corroboration: severity, number of independent reports, photo, verification. */
export function evidenceScore(r: Pick<Report, "severity" | "evidenceCount" | "photo" | "verified" | "source">): number {
  const s =
    r.severity * 10 +
    Math.min(r.evidenceCount, 15) * 2.5 +
    (r.photo ? 8 : 0) +
    (r.verified ? 12 : 0) +
    (r.source !== "citizen" ? 5 : 0);
  return clamp(Math.round(s));
}

// ---- Reporter trust & intake hygiene ----

export type TrustEvent = "verified" | "corroborated" | RejectReason;
const TRUST_DELTA: Record<TrustEvent, number> = { verified: 0.1, corroborated: 0.05, duplicate: -0.2, false: -0.35 };

export function adjustTrust(trust: number, e: TrustEvent): number {
  return Math.round(Math.min(1.5, Math.max(0.2, trust + TRUST_DELTA[e])) * 100) / 100;
}

export function trustLabel(t: number): string {
  return t >= 1.2 ? "Trusted" : t >= 0.8 ? "Standard" : t >= 0.5 ? "Probation" : "Restricted";
}

const trustOf = (r: Report) => r.effectiveEvidenceTrust ?? r.reporterTrust ?? 1;

export interface Quota {
  cap: number;
  used: number;
  remaining: number;
  /** When the oldest counted report drops out of the 24 h window. */
  resetAt: number | null;
}

/** Rolling 24 h cap per reporter/device. */
export function quotaStatus(submissions: number[], now: number, cap: number): Quota {
  const recent = submissions.filter((t) => t > now - 24 * H);
  return { cap, used: recent.length, remaining: Math.max(0, cap - recent.length), resetAt: recent.length ? Math.min(...recent) + 24 * H : null };
}

/**
 * Nearest active report of the same category within `radiusM` (doubled inside the same locality, since
 * field reports are placed at the locality centroid): new evidence there corroborates instead of duplicating.
 */
export function findDuplicate(reports: Report[], c: Pick<Report, "category" | "lat" | "lng"> & { locality?: string }, radiusM = 300): Report | null {
  let best: Report | null = null;
  let bestD = Infinity;
  for (const r of reports) {
    if (r.category !== c.category || CLOSED.includes(r.status)) continue;
    const d = haversineKm(r.lat, r.lng, c.lat, c.lng);
    const limit = radiusM / 1000;
    if (d <= limit && d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

/** 0–1 confidence that the report reflects a real, correctly sized problem. */
export function confidence(r: Report): number {
  if (r.status === "rejected") return 0;
  if (r.verified) return 1;
  if (r.source !== "citizen") return 0.9;
  const corroborations = Math.min(Math.max(r.evidenceCount - 1, 0), 4);
  return Math.round(Math.min(1, (0.45 + 0.12 * corroborations) * Math.min(trustOf(r), 1.2)) * 100) / 100;
}

// ---- 72 h SLA & escalation ----

/** Critical-class incidents carry the 72 h resolution SLA. */
export function slaApplies(r: Report): boolean {
  return r.severity >= 4 || r.cascade >= 75 || r.condition >= 80;
}

export function slaOf(r: Report, now: number): Sla {
  const deadline = r.createdAt + SLA_HOURS * H;
  const applies = slaApplies(r) && r.status !== "rejected";
  if (!applies) return { applies, deadline, remainingMs: 0, state: "none" };
  if (r.slaStoppedAt) return { applies, deadline, remainingMs: deadline - r.slaStoppedAt, state: r.slaStoppedAt <= deadline ? "met" : "missed" };
  const remainingMs = deadline - now;
  return { applies, deadline, remainingMs, state: remainingMs < 0 ? "breached" : remainingMs < 24 * H ? "at-risk" : "ok" };
}

/**
 * Breach escalates one rung (Executive Engineer); 24 h further overdue goes to the Commissioner.
 * Each breach stage is logged once, even when a manual escalation already reached that level,
 * so the breach record never depends on who escalated first.
 */
export function autoEscalation(r: Report, now: number): { level: number; stage: number; reason: string } | null {
  const sla = slaOf(r, now);
  if (sla.state !== "breached") return null;
  const stage = -sla.remainingMs >= 24 * H ? 2 : 1;
  const logged = Math.max(0, ...(r.escalations ?? []).map((e) => e.stage ?? 0));
  if (logged >= stage) return null;
  const current = r.escalationLevel ?? 0;
  const base = stage === 2 ? "Auto: 72 h SLA overdue by 24 h+, still open" : "Auto: 72 h critical SLA breached";
  return {
    level: Math.max(current, stage),
    stage,
    reason: current >= stage ? `${base}; already with ${AUTHORITIES[current]}, breach logged` : base,
  };
}

export function formatSla(s: Sla): string {
  const h = Math.abs(s.remainingMs) / H;
  const t = h >= 24 ? `${Math.floor(h / 24)}d ${Math.floor(h % 24)}h` : `${Math.floor(h)}h ${Math.floor((h % 1) * 60)}m`;
  return {
    none: "No SLA",
    ok: `${t} left`,
    "at-risk": `AT RISK · ${t} left`,
    breached: `SLA BREACHED — ESCALATED · ${t} over`,
    met: "SLA met",
    missed: "SLA missed",
  }[s.state];
}

export interface Patch {
  status?: Status;
  flag?: RejectReason;
  escalate?: string;
}

/** Status / flag / escalation transition. Shared by the server store and optimistic client updates. */
export function applyPatch(r: Report, p: Patch, now: number): Report {
  const next: Report = { ...r };
  if (p.flag) {
    next.status = "rejected";
    next.rejectedAs = p.flag;
  } else if (p.status) {
    next.status = p.status;
    if (p.status === "verified") next.verified = true;
    if (p.status === "stabilized" || p.status === "resolved") next.slaStoppedAt ??= now;
    else next.slaStoppedAt = undefined; // reopened: the clock runs again
    if (p.status !== "rejected") next.rejectedAs = undefined;
  }
  if (p.escalate !== undefined) {
    const level = Math.min((r.escalationLevel ?? 0) + 1, AUTHORITIES.length - 1);
    next.escalationLevel = level;
    next.escalations = [...(r.escalations ?? []), { at: now, level, reason: p.escalate.slice(0, 140) || "Manual escalation", auto: false }];
  }
  return next;
}

/** Record an automatic escalation if the SLA requires one. */
export function applyAutoEscalation(r: Report, now: number): Report | null {
  const a = autoEscalation(r, now);
  return a && { ...r, escalationLevel: a.level, escalations: [...(r.escalations ?? []), { at: now, level: a.level, reason: a.reason, auto: true, stage: a.stage }] };
}

// ---- Contractor defect liability ----

export interface Liability {
  contractor: string;
  workOrder: string;
  completedAt: number;
  dlpEnd: number;
  /** Failure falls inside the defect liability period: the contractor rectifies at own cost. */
  active: boolean;
  paidInr: number;
}

export function liabilityOf(r: Report, now: number): Liability | undefined {
  const x = r.lastRepair;
  if (!x) return undefined;
  const dlpEnd = x.completedAt + x.dlpMonths * MONTH;
  // The defect counts from when it was reported, not from today.
  return { contractor: x.contractor, workOrder: x.workOrder, completedAt: x.completedAt, dlpEnd, active: Math.min(r.createdAt, now) < dlpEnd, paidInr: x.paidInr };
}

// ---- Scoring ----

export const COST_BASE: Record<Category, number> = { road: 85_000, drain: 120_000, water: 65_000, lighting: 18_000, building: 150_000 };
export const EFFORT_BASE: Record<Category, number> = { road: 6, drain: 10, water: 8, lighting: 2, building: 16 };

export function bandOf(score: number): Band {
  return score >= 75 ? "critical" : score >= 58 ? "high" : score >= 40 ? "medium" : "low";
}

export function triage(r: Report, ctx: Partial<ScoreCtx> = {}): Triaged {
  const w = ctx.weights ?? DEFAULT_WEIGHTS;
  const now = ctx.now ?? r.createdAt;
  const trust = trustOf(r);
  const factors: Record<Factor, number> = {
    condition: clamp(r.condition),
    usage: clamp(r.usage),
    cascade: clamp(r.cascade),
    // reporter trust scales how much citizen evidence counts
    evidence: clamp(Math.round(evidenceScore(r) * (r.source === "citizen" ? trust : 1))),
  };
  const safeWeights = Object.fromEntries(FACTORS.map((f) => [f, Number.isFinite(w[f]) ? Math.max(0, w[f]) : 0])) as Weights;
  const total = FACTORS.reduce((s, f) => s + safeWeights[f], 0) || 1;
  const breakdown = {} as Record<Factor, number>;
  let raw = 0;
  for (const f of FACTORS) {
    const pts = (factors[f] * safeWeights[f]) / total;
    breakdown[f] = Math.round(pts * 10) / 10;
    raw += pts;
  }

  const conf = confidence(r);
  const sla = slaOf(r, now);
  const level = r.escalationLevel ?? 0;
  const gap = locality(r.locality).gap;
  const adjustments: { label: string; pts: number }[] = [];
  // Anti-gaming: unconfirmed reports cannot ride self-reported severity to the top.
  if (conf < 1) adjustments.push({ label: `Source confidence ${Math.round(conf * 100)}%`, pts: -raw * (1 - conf) * 0.4 });
  if (level > 0) adjustments.push({ label: `Escalated to ${AUTHORITIES[level]}`, pts: level * 6 });
  if (sla.state === "breached") adjustments.push({ label: "72 h SLA breached", pts: 8 });
  else if (sla.state === "at-risk") adjustments.push({ label: "72 h SLA at risk", pts: 4 });
  if (ctx.equity) adjustments.push({ label: `Ward service gap ${gap}/100`, pts: (ctx.equity * gap) / 100 });
  const rain = monsoonBoost(r.category, r.cascade, ctx.rain48 ?? 0);
  if (rain) adjustments.push({ label: `Monsoon forecast ${Math.round(ctx.rain48!)} mm / 48 h`, pts: rain });
  for (const a of adjustments) a.pts = Math.round(a.pts * 10) / 10;

  const score = clamp(Math.round(raw + adjustments.reduce((s, a) => s + a.pts, 0)));
  const scale = 0.5 + r.condition / 66; // worse condition = bigger job
  const depot = nearestDepot(r.lat, r.lng);
  const distKm = haversineKm(depot.lat, depot.lng, r.lat, r.lng);
  const dispatchReady = r.status !== "rejected" && (r.verified || r.evidenceCount >= 3 || r.source !== "citizen");

  const flags: Flag[] = [];
  if (r.status === "rejected") flags.push({ tone: "bad", text: `Flagged ${r.rejectedAs === "false" ? "false/malicious" : "duplicate"}, excluded from queue` });
  if (r.source === "citizen" && !r.verified && r.evidenceCount <= 1) flags.push({ tone: "warn", text: "Single uncorroborated report" });
  if (r.source === "citizen" && trust < 0.8) flags.push({ tone: "bad", text: `Low-trust reporter (${trust.toFixed(2)}× weight)` });
  if ((r.reporterIds?.length ?? 0) > 1) flags.push({ tone: "good", text: `${r.reporterIds!.length} distinct reporters corroborate` });
  else if (r.evidenceCount >= 3) flags.push({ tone: "good", text: `Corroborated by ${r.evidenceCount} reports` });
  if (r.verified) flags.push({ tone: "good", text: "Field-verified by crew" });
  if (r.source !== "citizen") flags.push({ tone: "good", text: `${r.source === "sensor" ? "Sensor telemetry" : "Engineer inspection"} source` });
  const liability = liabilityOf(r, now);
  if (liability?.active) flags.push({ tone: "warn", text: `Under defect liability: ${liability.contractor} rectifies at own cost` });

  const reasons: string[] = [];
  const top = [...FACTORS].sort((a, b) => breakdown[b] - breakdown[a]);
  reasons.push(`${FACTOR_LABEL[top[0]]} drives ${Math.round((breakdown[top[0]] / Math.max(raw, 1)) * 100)}% of base score`);
  if (r.cascade >= 75) reasons.push("Failure cascades to critical services");
  if (r.usage >= 85) reasons.push("High-load corridor");
  if (!dispatchReady && r.status !== "rejected") reasons.push("Needs 1 more corroboration or field verification");

  return {
    ...r,
    score,
    raw: Math.round(raw * 10) / 10,
    band: bandOf(score),
    breakdown,
    adjustments,
    factors,
    confidence: conf,
    trust,
    trustLabel: trustLabel(trust),
    flags,
    sla,
    liability,
    authority: AUTHORITIES[Math.min(level, AUTHORITIES.length - 1)],
    costInr: Math.round((COST_BASE[r.category] * scale) / 500) * 500,
    effortHours: Math.round(EFFORT_BASE[r.category] * scale * 10) / 10,
    etaMin: Math.round(12 + (distKm / 22) * 60), // 12 min mobilisation + 22 km/h city average
    depot,
    dispatchReady,
    reasons,
  };
}

/** Maintenance queue: active work first, then score, then dispatch readiness, then ETA. */
export function buildQueue(reports: Report[], ctx: Partial<ScoreCtx> = {}): Triaged[] {
  return reports
    .map((r) => triage(r, ctx))
    .sort(
      (a, b) =>
        Number(CLOSED.includes(a.status)) - Number(CLOSED.includes(b.status)) ||
        b.score - a.score ||
        Number(b.dispatchReady) - Number(a.dispatchReady) ||
        a.etaMin - b.etaMin,
    );
}

/** Rank of one item under every policy lens, so the trade-off is visible. */
export function lensRanks(reports: Report[], id: string, now: number): Record<PolicyId, number> {
  const out = {} as Record<PolicyId, number>;
  for (const p of POLICIES) out[p.id] = buildQueue(reports, { weights: p.weights, equity: p.equity, now }).findIndex((t) => t.id === id) + 1;
  return out;
}

export interface Cluster {
  key: string;
  category: Category;
  lat: number;
  lng: number;
  count: number;
  maxScore: number;
}

/** Grid clustering (~550 m cells) per category: O(n). */
export function cluster(items: Triaged[], cell = 0.005): Cluster[] {
  const m = new Map<string, Cluster & { sLat: number; sLng: number }>();
  for (const it of items) {
    const key = `${it.category}:${Math.floor(it.lat / cell)}:${Math.floor(it.lng / cell)}`;
    const c = m.get(key);
    if (c) {
      c.count++;
      c.sLat += it.lat;
      c.sLng += it.lng;
      c.maxScore = Math.max(c.maxScore, it.score);
    } else {
      m.set(key, { key, category: it.category, lat: 0, lng: 0, count: 1, maxScore: it.score, sLat: it.lat, sLng: it.lng });
    }
  }
  return [...m.values()].map(({ sLat, sLng, ...c }) => ({ ...c, lat: sLat / c.count, lng: sLng / c.count }));
}

/** Seeded PRNG so the 500-alert stress test is identical on every run. */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic alerts aged up to 80 h before `anchor`, so some land in each SLA state. */
export function generateAlerts(n: number, seed = 2026, anchor = T0): Report[] {
  const rnd = mulberry32(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const sources: Source[] = ["citizen", "citizen", "citizen", "sensor", "inspection"];
  return Array.from({ length: n }, (_, i) => {
    const l = pick(LOCALITIES);
    const category = pick(CATEGORIES);
    const severity = 1 + Math.floor(rnd() * 5);
    return {
      id: `SIM-${(i + 1).toString().padStart(3, "0")}`,
      title: `Simulated ${category} alert`,
      category,
      locality: l.name,
      lat: l.lat + (rnd() - 0.5) * 0.02,
      lng: l.lng + (rnd() - 0.5) * 0.02,
      condition: Math.round(20 + rnd() * 80),
      usage: Math.round(20 + rnd() * 80),
      cascade: Math.round(10 + rnd() * 90),
      severity,
      evidenceCount: Math.floor(rnd() * 12),
      verified: rnd() < 0.3,
      source: pick(sources),
      status: "open",
      note: "Stress-test alert",
      createdAt: anchor - Math.floor(rnd() * 80 * H),
    };
  });
}

// Central, high-footfall localities carry more traffic load.
const LOAD: Record<string, number> = {
  Hampankatta: 95, Pumpwell: 92, Kankanady: 85, Lalbagh: 80, Kodialbail: 78, Bunder: 70, Pandeshwar: 68, Kadri: 62, Bejai: 60, Surathkal: 60,
};
const CASCADE_BASE: Record<Category, number> = { road: 50, drain: 72, water: 68, lighting: 45, building: 55 };

export interface EvidenceInput {
  category: Category;
  locality: string;
  severity: number;
  note: string;
  photo?: string;
  sentAt?: number;
  reporterId: string;
  lat?: number;
  lng?: number;
}

/** Placement of a field report: locality centroid plus a small deterministic offset. */
export function evidencePoint(e: Pick<EvidenceInput, "locality" | "lat" | "lng">, now: number) {
  if (typeof e.lat === "number" && typeof e.lng === "number") return { lat: e.lat, lng: e.lng };
  const l = locality(e.locality);
  return { lat: l.lat + ((now % 97) / 97 - 0.5) * 0.003, lng: l.lng + ((now % 89) / 89 - 0.5) * 0.003 };
}

/** Field evidence becomes a scored report: condition is a capped estimate until an inspector confirms. */
export function reportFromEvidence(e: EvidenceInput, id: string, now: number, trust = 1): Report {
  const l = locality(e.locality);
  const sev = Math.min(5, Math.max(1, Math.round(e.severity)));
  return {
    id,
    title: `${e.category[0].toUpperCase()}${e.category.slice(1)} issue reported in ${l.name}`,
    category: e.category,
    locality: l.name,
    ...evidencePoint(e, now),
    condition: 30 + sev * 8, // self-reported severity alone caps at 70
    usage: LOAD[l.name] ?? 50,
    cascade: CASCADE_BASE[e.category],
    severity: sev,
    evidenceCount: 1,
    photo: e.photo,
    verified: false,
    status: "open",
    source: "citizen",
    note: e.note.slice(0, 280),
    createdAt: now,
    sentAt: e.sentAt,
    receivedAt: now,
    reporterIds: [e.reporterId],
    reporterTrust: trust,
  };
}

// ---- AI Commander: deterministic local intent parser (works offline) ----

export type Command =
  | { kind: "category"; category: Category }
  | { kind: "focus"; locality: string }
  | { kind: "dispatch"; count: number }
  | { kind: "weight"; factor: Factor }
  | { kind: "lens"; policy: PolicyId }
  | { kind: "escalate" }
  | { kind: "reset" }
  | { kind: "unknown" };

export function parseCommand(input: string): Command {
  const t = input.toLowerCase().trim();
  if (/^(reset|clear|show all)/.test(t)) return { kind: "reset" };
  if (/safety/.test(t)) return { kind: "lens", policy: "safety" };
  if (/equity|fair|underserved/.test(t)) return { kind: "lens", policy: "equity" };
  if (/balanced/.test(t)) return { kind: "lens", policy: "balanced" };
  if (/escalat|overdue|breach/.test(t)) return { kind: "escalate" };
  const loc = LOCALITIES.find((l) => t.includes(l.name.toLowerCase()));
  if (/\bdispatch\b/.test(t)) {
    const n = Number(t.match(/\d+/)?.[0] ?? (/(top|all) critical/.test(t) ? 3 : 1));
    return { kind: "dispatch", count: Math.min(Math.max(n, 1), 20) };
  }
  if (loc) return { kind: "focus", locality: loc.name };
  const syn: Record<string, Category> = {
    road: "road", pothole: "road", drain: "drain", flood: "drain", water: "water", leak: "water", pipe: "water",
    light: "lighting", lamp: "lighting", building: "building", school: "building",
  };
  for (const [k, c] of Object.entries(syn)) if (t.includes(k)) return { kind: "category", category: c };
  if (/evidence|citizen/.test(t)) return { kind: "weight", factor: "evidence" };
  if (/cascad|risk/.test(t)) return { kind: "weight", factor: "cascade" };
  if (/traffic|usage|load/.test(t)) return { kind: "weight", factor: "usage" };
  if (/condition|age|deteriorat/.test(t)) return { kind: "weight", factor: "condition" };
  return { kind: "unknown" };
}

export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function clamp(n: number) {
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

/** Crews roll from the closest municipal yard. */
export function nearestDepot(lat: number, lng: number): Depot {
  return DEPOTS.reduce((best, d) => (haversineKm(lat, lng, d.lat, d.lng) < haversineKm(lat, lng, best.lat, best.lng) ? d : best));
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
