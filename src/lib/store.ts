// In-memory report store + SSE fan-out.
// shortcut: single Node process, data resets on restart; move to SQLite/Redis if deployed beyond one box.
import { seedReports, type Report, type Status } from "./domain";
import { reportFromEvidence, type EvidenceInput } from "./triage";

export type StreamEvent =
  | { type: "snapshot"; reports: Report[] }
  | { type: "upsert"; report: Report; created: boolean };

type Listener = (e: StreamEvent) => void;

interface Store {
  reports: Map<string, Report>;
  listeners: Set<Listener>;
  seq: number;
}

// Survive dev hot reloads: route modules can be re-evaluated, globalThis is not.
const g = globalThis as unknown as { __mngStore?: Store };
const store: Store = (g.__mngStore ??= {
  reports: new Map(seedReports().map((r) => [r.id, r])),
  listeners: new Set(),
  seq: 2001,
});

export const all = () => [...store.reports.values()];

export function subscribe(fn: Listener) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}

function emit(e: StreamEvent) {
  for (const fn of store.listeners) fn(e);
}

export function addEvidence(e: EvidenceInput): Report {
  const r = reportFromEvidence(e, `MNG-${store.seq++}`, Date.now());
  store.reports.set(r.id, r);
  emit({ type: "upsert", report: r, created: true });
  return r;
}

export function updateReport(id: string, patch: { status?: Status; verified?: boolean; corroborate?: boolean }): Report | null {
  const r = store.reports.get(id);
  if (!r) return null;
  const next: Report = {
    ...r,
    ...(patch.status && { status: patch.status }),
    ...(patch.verified !== undefined && { verified: patch.verified }),
    ...(patch.corroborate && { evidenceCount: r.evidenceCount + 1 }),
  };
  if (patch.status === "verified") next.verified = true;
  store.reports.set(id, next);
  emit({ type: "upsert", report: next, created: false });
  return next;
}
