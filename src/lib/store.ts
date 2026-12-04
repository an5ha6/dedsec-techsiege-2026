// In-memory report store + SSE fan-out, intake hygiene and SLA auto-escalation.
// shortcut: single Node process, data resets on restart; move to SQLite/Redis if deployed beyond one box.
import { DAILY_REPORT_CAP, seedReports, type Report, type Reporter } from "./domain";
import {
  adjustTrust,
  applyAutoEscalation,
  applyPatch,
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
  | { type: "snapshot"; reports: Report[]; event?: "SIMULATION_BATCH" }
  | { type: "upsert"; report: Report; created: boolean; corroborated?: boolean };

export interface AuditEntry {
  id: string;
  reportId: string;
  action: "created" | "corroborated" | "updated" | "sla_escalated";
  actorRole: string;
  actorDeviceId: string | null;
  timestamp: number;
  summary: string;
  delta: Record<string, unknown>;
}

type Listener = (e: StreamEvent) => void;

interface Store {
  reports: Map<string, Report>;
  reporters: Map<string, Reporter>;
  listeners: Set<Listener>;
  auditLogs: AuditEntry[];
  seq: number;
}

const SWEEP_MS = 30_000;

// Survive dev hot reloads: route modules can be re-evaluated, globalThis is not.
const g = globalThis as unknown as { __mngStore?: Store };
const store: Store = (g.__mngStore ??= init());

function init(): Store {
  const s: Store = {
    // seed ages are relative to boot so SLA states look the same on every demo
    reports: new Map(seedReports(Date.now()).map((r) => [r.id, r])),
    reporters: new Map(),
    listeners: new Set(),
    auditLogs: [],
    seq: 2001,
  };
  queueMicrotask(() => sweep());
  setInterval(() => sweep(), SWEEP_MS).unref?.();
  return s;
}

export const dailyCap = () => Number(process.env.REPORT_DAILY_CAP) || DAILY_REPORT_CAP;
export const all = () => [...store.reports.values()];

export function subscribe(fn: Listener) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}

function emit(e: StreamEvent) {
  for (const fn of store.listeners) fn(e);
}

function put(r: Report, extra: { created?: boolean; corroborated?: boolean; action?: AuditEntry["action"]; actorDeviceId?: string; actorRole?: string; delta?: Record<string, unknown> } = {}) {
  store.reports.set(r.id, r);
  emit({ type: "upsert", report: r, created: extra.created ?? false, corroborated: extra.corroborated });
  if (extra.created || extra.corroborated || extra.action) {
    const action = extra.action ?? (extra.created ? "created" : "corroborated");
    const timestamp = Date.now();
    store.auditLogs.push({ id: `AUD-${timestamp}-${store.auditLogs.length + 1}`, reportId: r.id, action, actorRole: extra.actorRole ?? (action === "created" || action === "corroborated" ? "CITIZEN" : "SYSTEM"), actorDeviceId: extra.actorDeviceId ?? null, timestamp, summary: action === "created" ? "Evidence report created" : action === "corroborated" ? "Evidence corroborated existing report" : action === "sla_escalated" ? "SLA escalation applied" : "Report updated", delta: extra.delta ?? {} });
  }
}

export const auditEntries = () => [...store.auditLogs];
export function broadcastBatch(reports: Report[]) { emit({ type: "snapshot", reports, event: "SIMULATION_BATCH" }); }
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
      { corroborated: true, actorDeviceId: e.reporterId },
    );
    bumpTrust(originalReporterId, "corroborated");
    return { kind: "corroborated", report: store.reports.get(dup.id)!, reporter: reporterView(e.reporterId, now) };
  }
  const r = reportFromEvidence(e, `MNG-${store.seq++}`, now, rep.trust);
  put({ ...r, originalReporterId: e.reporterId, originalReporterTrust: rep.trust, corroborators: [], corroborations: [], effectiveEvidenceTrust: rep.trust }, { created: true, actorDeviceId: e.reporterId });
  return { kind: "created", report: store.reports.get(r.id)!, reporter: reporterView(e.reporterId, now) };
}

export function updateReport(id: string, patch: Patch, actorRole = "DISPATCHER", actorDeviceId?: string): Report | null {
  const r = store.reports.get(id);
  if (!r) return null;
  const updated = applyPatch(r, patch, Date.now());
  put(updated, { action: "updated", actorRole, actorDeviceId, delta: { before: r.status, after: updated.status } });
  const orig = r.reporterIds?.[0];
  if (patch.flag && r.status !== "rejected") bumpTrust(orig, patch.flag);
  else if (patch.status === "verified" && !r.verified) bumpTrust(orig, "verified");
  return store.reports.get(id)!;
}

/** Escalate every breached critical item that has not yet reached its required authority. */
function sweep(now = Date.now()) {
  for (const r of store.reports.values()) {
    const next = applyAutoEscalation(r, now);
    if (next) put(next, { action: "sla_escalated" });
  }
}
