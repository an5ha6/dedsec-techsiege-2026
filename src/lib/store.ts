// In-memory report store + SSE fan-out, intake hygiene and SLA auto-escalation.
// shortcut: single Node process, data resets on restart; move to SQLite/Redis if deployed beyond one box.
import { AUTHORITIES, CATEGORY_LABEL, DAILY_REPORT_CAP, seedLedger, seedReports, type Category, type LedgerActor, type LedgerEntry, type LedgerKind, type Report, type Reporter } from "./domain";
import { RTI_DAYS, RTI_RECEIVED } from "./compliance";
import {
  adjustTrust,
  applyAutoEscalation,
  applyPatch,
  buildQueue,
  evidencePoint,
  findDuplicate,
  quotaStatus,
  reportFromEvidence,
  trustLabel,
  type EvidenceInput,
  type Patch,
  type Quota,
  type TrustEvent,
} from "./triage";

export type StreamEvent =
  | { type: "snapshot"; reports: Report[]; ledger?: LedgerEntry[]; event?: "SIMULATION_BATCH" }
  | { type: "upsert"; report: Report; created: boolean; corroborated?: boolean }
  | { type: "ledger"; entry: LedgerEntry };

type Listener = (e: StreamEvent) => void;

interface Store {
  reports: Map<string, Report>;
  reporters: Map<string, Reporter>;
  listeners: Set<Listener>;
  ledger: LedgerEntry[];
  ledgerSeq: number;
  seq: number;
  rtiSeq: number;
  /** Device ID → filing times, for the RTI quota only; never written to the ledger. */
  rtiByDevice: Map<string, number[]>;
  /** Bumped on every broadcast so pollers can skip unchanged snapshots. */
  rev?: number;
}

const SWEEP_MS = 30_000;
const LEDGER_CAP = 400;

// Survive dev hot reloads: route modules can be re-evaluated, globalThis is not.
const g = globalThis as unknown as { __mngStore?: Store };
const store: Store = (g.__mngStore ??= init());

function init(): Store {
  const s = fresh();
  queueMicrotask(() => sweep());
  setInterval(() => sweep(), SWEEP_MS).unref?.();
  return s;
}

function fresh(): Store {
  // seed ages are relative to boot so SLA states look the same on every demo
  const seeds = seedReports(Date.now());
  const s: Store = {
    reports: new Map(seeds.map((r) => [r.id, r])),
    reporters: new Map(),
    listeners: new Set(),
    ledger: [],
    ledgerSeq: 1,
    seq: 2001,
    rtiSeq: 456,
    rtiByDevice: new Map(),
  };
  s.ledger = seedLedger(seeds);
  s.ledgerSeq = s.ledger.length + 1;
  return s;
}

export const dailyCap = () => Number(process.env.REPORT_DAILY_CAP) || DAILY_REPORT_CAP;
export const all = () => [...store.reports.values()];

export function subscribe(fn: Listener) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}

function emit(e: StreamEvent) {
  store.rev = (store.rev ?? 0) + 1;
  for (const fn of store.listeners) fn(e);
}

export const revision = () => store.rev ?? 0;

function put(r: Report, extra: { created?: boolean; corroborated?: boolean } = {}) {
  store.reports.set(r.id, r);
  emit({ type: "upsert", report: r, created: extra.created ?? false, corroborated: extra.corroborated });
}

export const ledger = () => [...store.ledger];

/** Append to the action ledger and broadcast it. Entries keep their client ID when one is given, so optimistic copies merge. */
export function record(e: Omit<LedgerEntry, "id"> & { id?: string }): LedgerEntry {
  const entry: LedgerEntry = { ...e, id: e.id ?? `L-${store.ledgerSeq++}` };
  if (store.ledger.some((x) => x.id === entry.id)) return entry;
  store.ledger.push(entry);
  if (store.ledger.length > LEDGER_CAP) store.ledger.splice(0, store.ledger.length - LEDGER_CAP);
  emit({ type: "ledger", entry });
  return entry;
}

/** Score and rank of one report in the default (Balanced) queue, for before/after deltas in the ledger. */
function position(id: string, now = Date.now()) {
  const q = buildQueue(all(), { now });
  const i = q.findIndex((t) => t.id === id);
  return i < 0 ? {} : { score: q[i].score, rank: i + 1 };
}

const delta = (a: { score?: number; rank?: number }, b: { score?: number; rank?: number }) => ({ scoreFrom: a.score, scoreTo: b.score, rankFrom: a.rank, rankTo: b.rank });

// ---- Citizen RTI applications ----
const DAY = 86_400_000;
export const RTI_DAILY_CAP = 3;

export type RtiFiling =
  | { kind: "filed"; id: string; receivedAt: number; dueAt: number }
  | { kind: "quota"; resetAt: number };

/** File an RTI application. Only the subject and record scope reach the ledger; the device ID stays here for the quota. */
export function fileRti(input: { deviceId: string; subject: string; localities?: string[]; categories?: Category[] }, now = Date.now()): RtiFiling {
  const recent = (store.rtiByDevice.get(input.deviceId) ?? []).filter((t) => now - t < DAY);
  if (recent.length >= RTI_DAILY_CAP) return { kind: "quota", resetAt: recent[0] + DAY };
  store.rtiByDevice.set(input.deviceId, [...recent, now]);
  const id = `RTI/MCC/${new Date(now).getFullYear()}/${String(store.rtiSeq++).padStart(4, "0")}`;
  const scope = { ...(input.localities?.length ? { localities: input.localities } : {}), ...(input.categories?.length ? { categories: input.categories } : {}) };
  record({ at: now, actor: "CITIZEN", kind: "POLICY", action: RTI_RECEIVED, assetId: id, justification: input.subject, scope });
  return { kind: "filed", id, receivedAt: now, dueAt: now + RTI_DAYS * DAY };
}

export function broadcastBatch(reports: Report[]) { emit({ type: "snapshot", reports, event: "SIMULATION_BATCH" }); }
/** Back to a fresh demo: seed reports and their ledger history, no reporters, quotas or RTI filings. */
export function resetDemo() {
  const { listeners, rev } = store; // keep open live connections
  Object.assign(store, fresh(), { listeners, rev });
  emit({ type: "snapshot", reports: all(), ledger: ledger() });
}

export function replaceReports(reports: Report[]) {
  store.reports.clear();
  for (const report of reports) store.reports.set(report.id, report);
  broadcastBatch(reports);
}

function reporter(id: string): Reporter {
  let r = store.reporters.get(id);
  if (!r) store.reporters.set(id, (r = { id, trust: 1, submissions: [], verified: 0, flagged: 0 }));
  return r;
}

export interface ReporterView {
  id: string;
  trust: number;
  trustLabel: string;
  verified: number;
  flagged: number;
  quota: Quota;
}

export function reporterView(id: string, now = Date.now()): ReporterView {
  const r = reporter(id);
  return { id, trust: r.trust, trustLabel: trustLabel(r.trust), verified: r.verified, flagged: r.flagged, quota: quotaStatus(r.submissions, now, dailyCap()) };
}

/** Apply a trust event to a reporter and refresh the evidence weight on every report they originated. */
function bumpTrust(id: string | undefined, e: TrustEvent) {
  if (!id) return;
  const rep = reporter(id);
  rep.trust = adjustTrust(rep.trust, e);
  if (e === "verified") rep.verified++;
  if (e === "duplicate" || e === "false") rep.flagged++;
  for (const r of store.reports.values())
    if (r.reporterIds?.[0] === id) put({ ...r, reporterTrust: rep.trust, effectiveEvidenceTrust: evidenceTrust(rep.trust, r.corroborations) });
}

/** Author's current trust plus a diminishing bonus per corroborating device, capped at the trust ceiling. */
function evidenceTrust(authorTrust: number, corroborations: Report["corroborations"] = []) {
  const bonus = corroborations.reduce((sum, c, i) => sum + (0.15 * c.reporterTrust) / Math.sqrt(i + 1), 0);
  return Math.round(Math.min(1.5, authorTrust + bonus) * 100) / 100;
}

export type IntakeResult =
  | { kind: "created" | "corroborated"; report: Report; reporter: ReporterView }
  | { kind: "self-repeat"; report: Report; reporter: ReporterView }
  | { kind: "quota"; reporter: ReporterView };

export function addEvidence(e: EvidenceInput): IntakeResult {
  const now = Date.now();
  const rep = reporter(e.reporterId);
  if (quotaStatus(rep.submissions, now, dailyCap()).remaining <= 0) return { kind: "quota", reporter: reporterView(e.reporterId, now) };

  const dup = findDuplicate(all(), { category: e.category, locality: e.locality, ...evidencePoint(e, now) });
  // Same device re-reporting the same issue: not counted, not corroboration.
  if (dup && (dup.reporterIds?.includes(e.reporterId) || dup.originalReporterId === e.reporterId || dup.corroborators?.includes(e.reporterId)))
    return { kind: "self-repeat", report: dup, reporter: reporterView(e.reporterId, now) };

  rep.submissions.push(now);
  if (dup) {
    const before = position(dup.id, now);
    const originalReporterId = dup.originalReporterId ?? dup.reporterIds?.[0];
    const corroborations = [...(dup.corroborations ?? []), { deviceId: e.reporterId, reporterTrust: rep.trust, timestamp: now, note: e.note.slice(0, 280), evidenceUrl: e.photo }];
    const effectiveEvidenceTrust = evidenceTrust(dup.reporterTrust ?? 1, corroborations);
    put(
      {
        ...dup,
        evidenceCount: dup.evidenceCount + 1,
        reporterIds: [...(dup.reporterIds ?? []), e.reporterId],
        originalReporterId,
        originalReporterTrust: dup.originalReporterTrust ?? dup.reporterTrust ?? 1,
        corroborators: [...(dup.corroborators ?? []), e.reporterId],
        corroborations,
        effectiveEvidenceTrust,
        photo: dup.photo ?? e.photo,
        sentAt: e.sentAt,
        receivedAt: now,
      },
      { corroborated: true },
    );
    bumpTrust(originalReporterId, "corroborated");
    record({ at: now, actor: "CITIZEN", kind: "EVIDENCE", action: "corroborated", assetId: dup.id, ...delta(before, position(dup.id, now)), justification: `Independent report merged · ${dup.evidenceCount + 1} reports now${e.photo ? " · photo attached" : ""}` });
    return { kind: "corroborated", report: store.reports.get(dup.id)!, reporter: reporterView(e.reporterId, now) };
  }
  const r = reportFromEvidence(e, `MNG-${store.seq++}`, now, rep.trust);
  put({ ...r, originalReporterId: e.reporterId, originalReporterTrust: rep.trust, corroborators: [], corroborations: [], effectiveEvidenceTrust: rep.trust }, { created: true });
  record({ at: now, actor: "CITIZEN", kind: "EVIDENCE", action: "reported", assetId: r.id, ...delta({}, position(r.id, now)), justification: `${CATEGORY_LABEL[r.category]} · ${r.locality} · severity ${r.severity}${e.photo ? " · photo attached" : ""}` });
  return { kind: "created", report: store.reports.get(r.id)!, reporter: reporterView(e.reporterId, now) };
}

export function updateReport(id: string, patch: Patch, actor: LedgerActor = "OPERATOR", reason?: string): Report | null {
  const r = store.reports.get(id);
  if (!r) return null;
  const now = Date.now();
  const before = position(id, now);
  const updated = applyPatch(r, patch, now);
  put(updated);
  const orig = r.reporterIds?.[0];
  if (patch.flag && r.status !== "rejected") bumpTrust(orig, patch.flag);
  else if (patch.status === "verified" && !r.verified) bumpTrust(orig, "verified");
  const kind: LedgerKind = patch.escalate ? "ESCALATION" : patch.flag || patch.status === "verified" ? "EVIDENCE" : "DISPATCH";
  const action = patch.flag ? `flagged ${patch.flag}` : patch.escalate ? `escalated → ${AUTHORITIES[updated.escalationLevel ?? 0]}` : `status → ${updated.status}`;
  record({ at: now, actor, kind, action, assetId: id, ...delta(before, position(id, now)), justification: (reason ?? patch.escalate ?? `${r.status} → ${updated.status}`).slice(0, 200) });
  return store.reports.get(id)!;
}

/** Escalate every breached critical item that has not yet reached its required authority. */
function sweep(now = Date.now()) {
  for (const r of store.reports.values()) {
    const next = applyAutoEscalation(r, now);
    if (!next) continue;
    const before = position(r.id, now);
    put(next);
    const step = next.escalations?.at(-1);
    record({ at: now, actor: "SLA TIMER", kind: "ESCALATION", action: `auto-escalated → ${AUTHORITIES[next.escalationLevel ?? 0]}`, assetId: r.id, ...delta(before, position(r.id, now)), justification: step?.reason ?? "72 h critical SLA breached" });
  }
}
