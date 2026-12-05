// Mangalore infrastructure domain: localities, report model, deterministic seed data.

export const CATEGORIES = ["road", "drain", "water", "lighting", "building"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  road: "Roads",
  drain: "Storm drains",
  water: "Water network",
  lighting: "Street lighting",
  building: "Public buildings",
};

export type Status = "open" | "verified" | "dispatched" | "stabilized" | "resolved" | "rejected";
export const STATUSES: Status[] = ["open", "verified", "dispatched", "stabilized", "resolved", "rejected"];
/** Statuses that take an item out of the active queue. */
export const CLOSED: Status[] = ["resolved", "rejected"];
export type RejectReason = "duplicate" | "false";
export type Source = "citizen" | "inspection" | "sensor";

export interface Locality {
  name: string;
  ward: number;
  lat: number;
  lng: number;
  /** Service gap 0–100 (historic under-investment, distance from depot). Used by the Equity-First lens. */
  gap: number;
}

// Approximate centroids, Mangaluru City Corporation area.
export const LOCALITIES: Locality[] = [
  { name: "Hampankatta", ward: 41, lat: 12.8698, lng: 74.843, gap: 10 },
  { name: "Kodialbail", ward: 29, lat: 12.8797, lng: 74.8389, gap: 20 },
  { name: "Kankanady", ward: 47, lat: 12.8724, lng: 74.8615, gap: 30 },
  { name: "Pandeshwar", ward: 44, lat: 12.8606, lng: 74.8379, gap: 35 },
  { name: "Lalbagh", ward: 27, lat: 12.8862, lng: 74.8406, gap: 15 },
  { name: "Bejai", ward: 25, lat: 12.8857, lng: 74.8517, gap: 30 },
  { name: "Kadri", ward: 31, lat: 12.8851, lng: 74.8563, gap: 25 },
  { name: "Urwa", ward: 22, lat: 12.8932, lng: 74.8347, gap: 55 },
  { name: "Bunder", ward: 43, lat: 12.8655, lng: 74.833, gap: 70 },
  { name: "Pumpwell", ward: 49, lat: 12.865, lng: 74.858, gap: 40 },
  { name: "Kottara", ward: 18, lat: 12.903, lng: 74.842, gap: 50 },
  { name: "Bondel", ward: 16, lat: 12.905, lng: 74.86, gap: 60 },
  { name: "Kulur", ward: 13, lat: 12.937, lng: 74.837, gap: 75 },
  { name: "Padil", ward: 52, lat: 12.87, lng: 74.88, gap: 70 },
  { name: "Derebail", ward: 20, lat: 12.912, lng: 74.851, gap: 55 },
  { name: "Surathkal", ward: 3, lat: 13.011, lng: 74.793, gap: 80 },
];

export const MAP_CENTER: [number, number] = [12.9141, 74.856];
export interface Depot {
  id: string;
  name: string;
  lat: number;
  lng: number;
}
// Approximate yard locations for the demo (area centroids, not surveyed addresses).
export const DEPOTS: Depot[] = [
  { id: "LBG", name: "Lalbagh MCC Central Depot", lat: 12.8862, lng: 74.8406 },
  { id: "KVR", name: "Kavoor Utility Yard", lat: 12.9258, lng: 74.8551 },
  { id: "KNK", name: "Kankanady Field Station", lat: 12.8708, lng: 74.8652 },
  { id: "BKP", name: "Baikampady Sub-Depot", lat: 12.9668, lng: 74.8148 },
];
export const DEPOT = DEPOTS[0];
export const TOTAL_CREWS = 14;

/** Max citizen reports per reporter/device per rolling 24 h (server overrides with REPORT_DAILY_CAP). */
export const DAILY_REPORT_CAP = 3;
export const SLA_HOURS = 72;
/** Escalation ladder: level 0 owns the item; each escalation moves it one rung up. */
export const AUTHORITIES = ["Ward Engineer", "Executive Engineer", "Commissioner, MCC"] as const;

export interface EscalationStep {
  at: number;
  level: number;
  reason: string;
  auto: boolean;
  /** SLA breach stage this auto step records (1 = breached, 2 = 24 h+ overdue). */
  stage?: number;
}

export interface Reporter {
  id: string;
  /** Evidence weight: 1.0 = standard; rises with verified/corroborated reports, falls when flagged. */
  trust: number;
  submissions: number[];
  verified: number;
  flagged: number;
}

export function locality(name: string): Locality {
  return LOCALITIES.find((l) => l.name === name) ?? LOCALITIES[0];
}

/** Raw factors are 0–100 where higher = more urgent. */
export interface Report {
  id: string;
  title: string;
  category: Category;
  locality: string;
  lat: number;
  lng: number;
  /** Asset condition deficit: 100 = failed, 0 = new. */
  condition: number;
  /** Usage / traffic load on the asset. */
  usage: number;
  /** Cascading risk: what else fails if this does (hospital access, flooding, supply). */
  cascade: number;
  /** Citizen-reported severity 1–5. */
  severity: number;
  /** Independent reports corroborating this issue. */
  evidenceCount: number;
  photo?: string;
  /** Bundled illustrative image for a seed case. Display only: never counted as evidence in the score. */
  snapshot?: string;
  /** Last contractor repair on this asset; a failure inside its defect liability period is the contractor's to fix. */
  lastRepair?: Repair;
  verified: boolean;
  status: Status;
  source: Source;
  note: string;
  createdAt: number;
  /** Reporter/device IDs behind this item (first = original reporter). Empty for sensor/inspection/legacy. */
  reporterIds?: string[];
  /** Original reporter's trust at last update; drives evidence weight. */
  reporterTrust?: number;
  /** Immutable identity and trust snapshot for the original report author. */
  originalReporterId?: string;
  originalReporterTrust?: number;
  corroborators?: string[];
  corroborations?: Corroboration[];
  effectiveEvidenceTrust?: number;
  rejectedAs?: RejectReason;
  /** Escalation level index into AUTHORITIES, plus the audit trail. */
  escalationLevel?: number;
  escalations?: EscalationStep[];
  /** When the item was stabilized/resolved; stops the SLA clock. */
  slaStoppedAt?: number;
  /** Client send time for field submissions, used to show end-to-end latency. */
  sentAt?: number;
  receivedAt?: number;
}

export interface Corroboration {
  deviceId: string;
  reporterTrust: number;
  timestamp: number;
  note: string;
  evidenceUrl?: string;
}

type Seed = [Category, string, string, number, number, number, number, number, boolean, Source, string];

// [category, locality, title, condition, usage, cascade, severity, evidence, verified, source, note]
const SEED: Seed[] = [
  ["drain", "Kodialbail", "Storm drain choked near Bharath Mall", 88, 70, 92, 5, 14, true, "citizen", "Monsoon backflow onto carriageway; shops flooded twice this week."],
  ["road", "Hampankatta", "Pothole cluster at Hampankatta circle", 76, 96, 60, 4, 21, true, "citizen", "Six potholes > 15 cm on bus route; two-wheeler skid reported."],
  ["water", "Kankanady", "Main line leak, Kankanady market", 82, 74, 85, 4, 9, true, "sensor", "Pressure drop 1.2 bar on DMA-7; road subsidence starting."],
  ["lighting", "Pandeshwar", "Dark stretch on Pandeshwar road", 64, 58, 48, 3, 6, false, "citizen", "11 consecutive poles out near railway underpass."],
  ["building", "Lalbagh", "Roof seepage, ward health centre", 71, 62, 80, 3, 4, true, "inspection", "Seepage over vaccine storage room; ceiling plaster loose."],
  ["road", "Bejai", "Edge collapse, Bejai–Kapikad road", 69, 66, 52, 4, 7, false, "citizen", "Shoulder washed out next to open drain."],
  ["drain", "Kadri", "Culvert blocked, Kadri park lane", 74, 45, 70, 3, 5, false, "citizen", "Silt + plastic; water stagnating, mosquito complaints."],
  ["water", "Urwa", "Low pressure, Urwa store area", 55, 52, 40, 2, 11, true, "citizen", "Taps dry after 7 am for 40+ households."],
  ["lighting", "Bunder", "Fish-market lights failed", 58, 72, 55, 3, 3, false, "citizen", "Pre-dawn loading in the dark; safety risk."],
  ["road", "Pumpwell", "Flyover approach rutting", 61, 98, 58, 3, 12, true, "inspection", "NH-66 approach; heavy vehicles, 3 cm ruts."],
  ["drain", "Kottara", "Open drain slab broken", 79, 55, 66, 4, 8, true, "citizen", "Missing slab on footpath near school gate."],
  ["building", "Hampankatta", "Corporation school toilet block", 66, 48, 44, 3, 5, false, "citizen", "Plumbing failure, block closed for students."],
  ["water", "Bondel", "Valve chamber overflow", 47, 40, 35, 2, 2, false, "sensor", "Telemetry flag; minor overflow."],
  ["road", "Kulur", "Kulur bridge expansion joint gap", 73, 90, 88, 3, 4, true, "inspection", "Joint gap 4 cm; deck drainage clogged."],
  ["lighting", "Kankanady", "Hospital junction signal lights", 52, 92, 78, 4, 6, true, "citizen", "Intermittent failure at hospital approach."],
  ["drain", "Padil", "Railway underpass flooding", 84, 68, 82, 5, 17, true, "citizen", "Underpass impassable after 30 mm rain."],
  ["road", "Derebail", "Resurfacing patch delaminated", 42, 50, 25, 2, 2, false, "citizen", "Patch from last year peeling."],
  ["building", "Kadri", "Library compound wall crack", 38, 30, 30, 2, 1, false, "inspection", "Hairline crack, monitor."],
  ["water", "Pandeshwar", "Contamination complaint", 60, 64, 90, 4, 5, false, "citizen", "Discoloured water, 3 houses; sample pending."],
  ["lighting", "Surathkal", "Highway service-road lights", 45, 60, 40, 2, 3, false, "citizen", "Every alternate pole off."],
  ["road", "Lalbagh", "Manhole cover sunk", 67, 80, 50, 3, 9, true, "citizen", "Cover 6 cm below road level at signal."],
  ["drain", "Urwa", "Coastal outfall silted", 58, 35, 74, 3, 2, false, "inspection", "Pre-monsoon desilting overdue."],
];

/** Fixed epoch: initial render anchor, so server HTML and client hydration match. */
export const T0 = Date.UTC(2026, 11, 4, 3, 30);

// Age of each seed item in hours relative to the anchor, so SLA states look the same whenever the demo runs.
// 1001 breached (escalated), 1014 breached 24 h+ (Commissioner), 1016/1003 at risk.
export interface Repair {
  contractor: string;
  workOrder: string;
  completedAt: number;
  /** Defect liability period in months (contract clause: contractor rectifies defects at own cost). */
  dlpMonths: number;
  /** What the city paid for that repair. */
  paidInr: number;
}

/** Illustrative contractor repair history for seed assets: [seed number, contractor, work order, months ago, DLP months, paid ₹]. */
const REPAIRS: [number, string, string, number, number, number][] = [
  [1002, "Coastal Roadworks", "MCC/RD/2026/118", 4, 24, 680_000],
  [1006, "Coastal Roadworks", "MCC/RD/2026/071", 9, 24, 410_000],
  [1017, "Coastal Roadworks", "MCC/RD/2025/233", 11, 12, 95_000],
  [1011, "Kudla Civil Works", "MCC/SW/2026/044", 7, 12, 180_000],
  [1021, "Kudla Civil Works", "MCC/SW/2026/102", 3, 12, 60_000],
  [1014, "Sahyadri Bridges & Structures", "MCC/BR/2025/009", 20, 36, 2_450_000],
  [1010, "Netravati Infra Projects", "MCC/RD/2025/151", 14, 12, 1_120_000],
];
export const MONTH = 30.44 * 86_400_000;

/** Seed cases with a bundled illustrative snapshot in public/evidence/. */
const SNAPSHOTS = new Set([1001, 1002, 1006, 1010, 1011, 1014, 1015, 1016, 1021]);

const AGE_H = [78, 30, 54, 20, 40, 26, 12, 9, 6, 33, 18, 22, 4, 98, 15, 60, 3, 8, 14, 5, 36, 2];

/** Seed data with ages relative to `anchor` (server: boot time; client: T0 until the live snapshot arrives). */
export function seedReports(anchor = T0): Report[] {
  return SEED.map(([category, loc, title, condition, usage, cascade, severity, evidenceCount, verified, source, note], i) => {
    const l = locality(loc);
    // deterministic small offset so co-located reports don't stack
    const jitter = ((i * 37) % 11) / 11 - 0.5;
    return {
      id: `MNG-${(1001 + i).toString()}`,
      title,
      category,
      locality: loc,
      lat: l.lat + jitter * 0.004,
      lng: l.lng - jitter * 0.004,
      condition,
      usage,
      cascade,
      severity,
      evidenceCount,
      verified,
      source,
      status: verified ? "verified" : "open",
      note,
      createdAt: anchor - AGE_H[i] * 3_600_000,
      ...(SNAPSHOTS.has(1001 + i) ? { snapshot: `/evidence/mng-${1001 + i}.jpg` } : {}),
      ...repairFor(1001 + i, anchor),
    };
  });
}

function repairFor(n: number, anchor: number): { lastRepair?: Repair } {
  const r = REPAIRS.find((x) => x[0] === n);
  return r ? { lastRepair: { contractor: r[1], workOrder: r[2], completedAt: Math.round(anchor - r[3] * MONTH), dlpMonths: r[4], paidInr: r[5] } } : {};
}

// ---- Command action ledger ----
export const LEDGER_KINDS = ["DISPATCH", "ESCALATION", "EVIDENCE", "POLICY"] as const;
export type LedgerKind = (typeof LEDGER_KINDS)[number];
/** Who acted. Client-posted entries may only use the operator-side actors. */
export const LEDGER_ACTORS = ["OPERATOR", "COMMANDER", "FIELD CREW", "CITIZEN", "SENSOR NET", "SLA TIMER", "RTI DESK", "SYSTEM"] as const;
export type LedgerActor = (typeof LEDGER_ACTORS)[number];
export const CLIENT_ACTORS: LedgerActor[] = ["OPERATOR", "COMMANDER", "FIELD CREW", "RTI DESK"];

export interface LedgerEntry {
  id: string;
  at: number;
  actor: LedgerActor;
  kind: LedgerKind;
  /** Short verb phrase, e.g. "dispatched", "auto-escalated", "lens → Safety-First". */
  action: string;
  /** Report ID (MNG-xxxx / SIM-xxx) or RTI request ID. */
  assetId?: string;
  /** Records requested by a citizen RTI application ("RTI received" entries only). */
  scope?: { localities?: string[]; categories?: Category[] };
  scoreFrom?: number;
  scoreTo?: number;
  rankFrom?: number;
  rankTo?: number;
  justification: string;
}

const SOURCE_ACTOR: Record<Source, LedgerActor> = { citizen: "CITIZEN", sensor: "SENSOR NET", inspection: "FIELD CREW" };

/** Ledger history implied by seed reports (intake + past escalations), so the audit view never starts empty. */
export function seedLedger(reports: Report[]): LedgerEntry[] {
  return reports
    .flatMap((r) => [
      { at: r.createdAt, actor: SOURCE_ACTOR[r.source], kind: "EVIDENCE" as const, action: "reported", assetId: r.id, justification: `${CATEGORY_LABEL[r.category]} · ${r.locality} · ${r.evidenceCount} report${r.evidenceCount === 1 ? "" : "s"}` },
      ...(r.escalations ?? []).map((e) => ({ at: e.at, actor: (e.auto ? "SLA TIMER" : "OPERATOR") as LedgerActor, kind: "ESCALATION" as const, action: `escalated → ${AUTHORITIES[e.level] ?? AUTHORITIES[2]}`, assetId: r.id, justification: e.reason })),
    ])
    .sort((a, b) => a.at - b.at)
    .map((e, i) => ({ ...e, id: `L-${i + 1}` }));
}
