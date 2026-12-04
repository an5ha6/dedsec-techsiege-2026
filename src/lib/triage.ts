// Explainable priority engine. Pure functions only, so client and server score identically.
import {
  CATEGORIES,
  DEPOT,
  LOCALITIES,
  locality,
  type Category,
  type Report,
  type Source,
} from "./domain";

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

export type Band = "critical" | "high" | "medium" | "low";

export interface Triaged extends Report {
  score: number;
  band: Band;
  /** Points each factor contributes to the score; sums to `score` (±rounding). */
  breakdown: Record<Factor, number>;
  factors: Record<Factor, number>;
  costInr: number;
  effortHours: number;
  etaMin: number;
  dispatchReady: boolean;
  reasons: string[];
}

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

const COST_BASE: Record<Category, number> = { road: 85_000, drain: 120_000, water: 65_000, lighting: 18_000, building: 150_000 };
const EFFORT_BASE: Record<Category, number> = { road: 6, drain: 10, water: 8, lighting: 2, building: 16 };

export function bandOf(score: number): Band {
  return score >= 75 ? "critical" : score >= 58 ? "high" : score >= 40 ? "medium" : "low";
}

export function triage(r: Report, w: Weights = DEFAULT_WEIGHTS): Triaged {
  const factors: Record<Factor, number> = {
    condition: r.condition,
    usage: r.usage,
    cascade: r.cascade,
    evidence: evidenceScore(r),
  };
  const total = FACTORS.reduce((s, f) => s + Math.max(0, w[f]), 0) || 1;
  const breakdown = {} as Record<Factor, number>;
  let raw = 0;
  for (const f of FACTORS) {
    const pts = (factors[f] * Math.max(0, w[f])) / total;
    breakdown[f] = Math.round(pts * 10) / 10;
    raw += pts;
  }
  const score = Math.round(raw);
  const scale = 0.5 + r.condition / 66; // worse condition = bigger job
  const distKm = haversineKm(DEPOT.lat, DEPOT.lng, r.lat, r.lng);
  const dispatchReady = r.verified || r.evidenceCount >= 3 || r.source !== "citizen";

  const reasons: string[] = [];
  const top = [...FACTORS].sort((a, b) => breakdown[b] - breakdown[a]);
  reasons.push(`${FACTOR_LABEL[top[0]]} drives ${Math.round((breakdown[top[0]] / Math.max(raw, 1)) * 100)}% of score`);
  if (r.cascade >= 75) reasons.push("Failure cascades to critical services");
  if (r.usage >= 85) reasons.push("High-load corridor");
  if (r.evidenceCount >= 10) reasons.push(`${r.evidenceCount} independent citizen reports`);
  if (!dispatchReady) reasons.push("Needs 1 more corroboration or field verification");

  return {
    ...r,
    score,
    band: bandOf(score),
    breakdown,
    factors,
    costInr: Math.round((COST_BASE[r.category] * scale) / 500) * 500,
    effortHours: Math.round(EFFORT_BASE[r.category] * scale * 10) / 10,
    etaMin: Math.round(12 + (distKm / 22) * 60), // 12 min mobilisation + 22 km/h city average
    dispatchReady,
    reasons,
  };
}

/** Maintenance queue: open work first, then score, then dispatch readiness, then ETA. */
export function buildQueue(reports: Report[], w: Weights = DEFAULT_WEIGHTS): Triaged[] {
  return reports
    .map((r) => triage(r, w))
    .sort(
      (a, b) =>
        Number(a.status === "resolved") - Number(b.status === "resolved") ||
        b.score - a.score ||
        Number(b.dispatchReady) - Number(a.dispatchReady) ||
        a.etaMin - b.etaMin,
    );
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

export function generateAlerts(n: number, seed = 2026): Report[] {
  const rnd = mulberry32(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const sources: Source[] = ["citizen", "citizen", "citizen", "sensor", "inspection"];
  const now = Date.UTC(2026, 11, 4, 4, 0);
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
      createdAt: now - Math.floor(rnd() * 3_600_000),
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
}

/** Field evidence becomes a scored report: factors are estimated until an inspector confirms. */
export function reportFromEvidence(e: EvidenceInput, id: string, now: number): Report {
  const l = locality(e.locality);
  const sev = Math.min(5, Math.max(1, Math.round(e.severity)));
  return {
    id,
    title: `${e.category[0].toUpperCase()}${e.category.slice(1)} issue reported in ${l.name}`,
    category: e.category,
    locality: l.name,
    lat: l.lat + (((now % 97) / 97) - 0.5) * 0.003,
    lng: l.lng + (((now % 89) / 89) - 0.5) * 0.003,
    condition: 20 + sev * 15,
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
  };
}

// ---- AI Commander: deterministic local intent parser (works offline) ----

export type Command =
  | { kind: "category"; category: Category }
  | { kind: "focus"; locality: string }
  | { kind: "dispatch"; count: number }
  | { kind: "weight"; factor: Factor }
  | { kind: "reset" }
  | { kind: "unknown" };

export function parseCommand(input: string): Command {
  const t = input.toLowerCase().trim();
  if (/^(reset|clear|show all)/.test(t)) return { kind: "reset" };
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
  return Math.min(100, Math.max(0, n));
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
