// Audit & compliance: RTI packets and ledger exports built from live data, plus illustrative
// business-model placeholders (sample RTI requests, risk-feed subscribers). Placeholders are labelled in the UI.
import { CLOSED, type Category, type LedgerEntry } from "./domain";
import { anonymizedRiskFeed, auditLogCsv } from "./analytics";
import type { Triaged } from "./triage";

const DAY = 86_400_000;
/** RTI Act 2005, s.7(1): reply within 30 days. */
export const RTI_DAYS = 30;

export interface RtiRequest {
  id: string;
  subject: string;
  /** Days before "now" the request arrived (illustrative). */
  receivedDaysAgo: number;
  localities?: string[];
  categories?: Category[];
  /** Only cases that were escalated above the Ward Engineer. */
  escalatedOnly?: boolean;
  /** Set on citizen-filed requests: when the application arrived. */
  receivedAt?: number;
}

/** Illustrative sample requests: no real applicants. */
export const RTI_REQUESTS: RtiRequest[] = [
  { id: "RTI/MCC/2026/0412", subject: "Ward 29 Kodialbail storm-drain repair spend", receivedDaysAgo: 24, localities: ["Kodialbail"], categories: ["drain"] },
  { id: "RTI/MCC/2026/0431", subject: "Padil underpass flooding: action timeline", receivedDaysAgo: 13, localities: ["Padil"], categories: ["drain", "road"] },
  { id: "RTI/MCC/2026/0447", subject: "Street-light outage response times", receivedDaysAgo: 6, localities: ["Pandeshwar", "Kankanady"], categories: ["lighting"] },
  { id: "RTI/MCC/2026/0455", subject: "City-wide SLA breaches and escalations", receivedDaysAgo: 2, escalatedOnly: true },
];

export const RTI_RECEIVED = "RTI received";

const receivedAt = (r: RtiRequest, now: number) => r.receivedAt ?? now - r.receivedDaysAgo * DAY;
export const rtiDaysLeft = (r: RtiRequest, now: number) => RTI_DAYS - Math.floor((now - receivedAt(r, now)) / DAY);

/** Citizen-filed applications, newest first, rebuilt from the ledger (which already streams to every screen). */
export function citizenRtiRequests(ledger: LedgerEntry[]): RtiRequest[] {
  return ledger
    .filter((e) => e.action === RTI_RECEIVED && e.assetId)
    .map((e) => ({ id: e.assetId!, subject: e.justification, receivedDaysAgo: 0, receivedAt: e.at, localities: e.scope?.localities, categories: e.scope?.categories }))
    .reverse();
}

export function rtiScope(r: RtiRequest, queue: Triaged[]): Triaged[] {
  return queue.filter(
    (t) =>
      !t.id.startsWith("SIM-") &&
      (!r.localities || r.localities.includes(t.locality)) &&
      (!r.categories || r.categories.includes(t.category)) &&
      (!r.escalatedOnly || (t.escalationLevel ?? 0) > 0),
  );
}

export const isFulfilled = (id: string, ledger: LedgerEntry[]) => ledger.some((e) => e.assetId === id && e.action === "RTI fulfilled");

/** Audit packet for one RTI request: anonymized case records, the matching ledger trail and an RTI CSV. No reporter or device identifiers. */
export function rtiPacket(r: RtiRequest, queue: Triaged[], ledger: LedgerEntry[], now: number) {
  const cases = rtiScope(r, queue);
  const ids = new Set(cases.map((t) => t.id));
  const feed = anonymizedRiskFeed(cases, now);
  const trail = ledger.filter((e) => e.assetId && ids.has(e.assetId));
  return {
    json: {
      schema: "mng-infra.rti-packet/v1",
      request: { id: r.id, subject: r.subject, receivedAt: new Date(receivedAt(r, now)).toISOString().slice(0, 10), statutoryDays: RTI_DAYS },
      generatedAt: new Date(now).toISOString(),
      notice: r.receivedAt ? "Prepared from live triage records for a citizen-filed request. Anonymized: no applicant, reporter or device identifiers, photos or free-text notes." : "Prepared from live triage records. Anonymized: no reporter or device identifiers, photos or free-text notes. Sample request is illustrative.",
      summary: {
        cases: cases.length,
        open: cases.filter((t) => !CLOSED.includes(t.status) && t.status !== "rejected").length,
        slaBreached: cases.filter((t) => t.sla.state === "breached").length,
        escalated: cases.filter((t) => (t.escalationLevel ?? 0) > 0).length,
        estimatedCostInr: cases.reduce((s, t) => s + t.costInr, 0),
      },
      cases: feed.incidents,
      wards: feed.wards,
      actionTrail: trail.map(({ id, at, actor, kind, action, assetId, scoreFrom, scoreTo, rankFrom, rankTo, justification }) => ({ id, at: new Date(at).toISOString(), actor, kind, action, assetId, scoreFrom, scoreTo, rankFrom, rankTo, justification })),
    },
    csv: auditLogCsv(cases),
    cases: cases.length,
    events: trail.length,
  };
}

const cell = (v: unknown) => {
  const s = v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const ist = (t: number) => new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour12: false }).replace(",", "");

export function ledgerCsv(entries: LedgerEntry[]): string {
  const head = ["time_ist", "actor", "type", "action", "asset_id", "score_from", "score_to", "rank_from", "rank_to", "justification"];
  return [head, ...entries.map((e) => [ist(e.at), e.actor, e.kind, e.action, e.assetId, e.scoreFrom, e.scoreTo, e.rankFrom, e.rankTo, e.justification])].map((r) => r.map(cell).join(",")).join("\n");
}

// ---- Contractor accountability (defect liability period) ----
export const DLP_NOTICE = "DLP notice issued";
export const noticeIssued = (id: string, ledger: LedgerEntry[]) => ledger.some((e) => e.assetId === id && e.action === DLP_NOTICE);

export interface ContractorRow {
  contractor: string;
  /** Open cases on assets this contractor repaired, inside the defect liability period. */
  underDlp: Triaged[];
  /** Repair cost the city avoids by enforcing the DLP (estimated). */
  recoverableInr: number;
  noticed: number;
  /** Failures after the DLP ran out: the city pays. */
  expired: number;
}

/** Contractors ranked by repair cost the city can recover. */
export function contractorScorecard(queue: Triaged[], ledger: LedgerEntry[]): ContractorRow[] {
  const rows = new Map<string, ContractorRow>();
  for (const t of queue) {
    if (!t.liability || CLOSED.includes(t.status) || t.status === "rejected") continue;
    const r = rows.get(t.liability.contractor) ?? { contractor: t.liability.contractor, underDlp: [], recoverableInr: 0, noticed: 0, expired: 0 };
    if (t.liability.active) {
      r.underDlp.push(t);
      r.recoverableInr += t.costInr;
      if (noticeIssued(t.id, ledger)) r.noticed++;
    } else r.expired++;
    rows.set(r.contractor, r);
  }
  return [...rows.values()].sort((a, b) => b.recoverableInr - a.recoverableInr);
}

export interface Subscriber {
  segment: string;
  orgs: number;
  use: string;
  cadence: string;
  callsPerDay: number;
}

/** Illustrative B2B model for the anonymized ward-level risk feed: placeholder segments and volumes, not contracts. */
export const SUBSCRIBERS: Subscriber[] = [
  { segment: "Property & Motor Insurers", orgs: 3, use: "Flood and accident exposure by ward", cadence: "hourly", callsPerDay: 72 },
  { segment: "Emergency & Logistics Fleets", orgs: 5, use: "Route around live road and drain hazards", cadence: "5 min", callsPerDay: 1440 },
  { segment: "Utility Contractors", orgs: 4, use: "Backlog and cost signal before tenders", cadence: "daily", callsPerDay: 4 },
];

export const ZERO_PII = ["No reporter or device IDs", "No photos or free-text notes", "Coordinates rounded to ~100 m", "Allow-listed schema mng-infra.risk-feed/v1"];
