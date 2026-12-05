"use client";
import { useEffect, useState } from "react";
import { seedLedger, seedReports, T0, type LedgerEntry, type Report } from "./domain";
import type { Patch } from "./triage";
import type { StreamEvent } from "./store";

export type Link = "connecting" | "live" | "offline";
export interface Arrival {
  report: Report;
  latencyMs: number | null;
  corroborated: boolean;
}

/**
 * Live reports over SSE plus a ticking clock for SLA timers.
 * First render uses the fixed T0 anchor (matches server HTML); after mount the clock is real,
 * and if the server never answers the seed is re-anchored locally so the demo still works offline.
 */
export function useReports() {
  const [reports, setReports] = useState<Report[]>(() => seedReports(T0));
  const [now, setNow] = useState(T0);
  const [link, setLink] = useState<Link>("connecting");
  const [last, setLast] = useState<Arrival | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>(() => seedLedger(seedReports(T0)));

  useEffect(() => {
    let gotSnapshot = false;
    const boot = setTimeout(() => {
      setNow(Date.now());
      if (!gotSnapshot) {
        const seeds = seedReports(Date.now());
        setReports(seeds);
        setLedger(seedLedger(seeds));
      }
    }, 0);
    const tick = setInterval(() => setNow(Date.now()), 15_000);

    const applySnapshot = (e: Extract<StreamEvent, { type: "snapshot" }>) => {
      gotSnapshot = true;
      setReports(e.reports);
      if (e.ledger) setLedger((local) => mergeLedger(e.ledger!, local.filter((x) => x.id.startsWith("C-"))));
      setNow(Date.now());
    };

    // Some proxies (Cloudflare quick tunnels) hold event streams back, so the page never hears a word.
    // If the stream stays silent, fall back to polling a JSON snapshot every few seconds.
    let rev = -1;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const res = await fetch(`/api/stream?poll=${rev}`, { cache: "no-store" });
        if (res.status === 200) {
          const snap = (await res.json()) as Extract<StreamEvent, { type: "snapshot" }> & { rev: number };
          rev = snap.rev;
          applySnapshot(snap);
        }
        setLink(res.ok ? "live" : "offline");
      } catch {
        setLink("offline");
      }
      pollTimer = setTimeout(poll, 3000);
    };

    const es = new EventSource("/api/stream");
    const silent = setTimeout(() => {
      if (gotSnapshot) return;
      es.close();
      void poll();
    }, 5000);
    es.onopen = () => setLink("live");
    es.onerror = () => setLink("offline"); // EventSource retries on its own
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as StreamEvent;
      if (e.type === "snapshot") {
        applySnapshot(e);
        return;
      }
      if (e.type === "ledger") {
        setLedger((l) => mergeLedger(l, [e.entry]));
        return;
      }
      setReports((rs) => {
        const i = rs.findIndex((r) => r.id === e.report.id);
        return i < 0 ? [e.report, ...rs] : rs.map((r, j) => (j === i ? e.report : r));
      });
      if (!e.created && !e.corroborated) return;
      // sender and viewer clocks differ across devices; only trust same-ballpark values
      const lat = e.report.sentAt ? Date.now() - e.report.sentAt : null;
      setLast({ report: e.report, latencyMs: lat !== null && lat >= 0 && lat < 60_000 ? lat : null, corroborated: !!e.corroborated });
    };
    return () => {
      clearTimeout(boot);
      clearTimeout(silent);
      clearTimeout(pollTimer);
      clearInterval(tick);
      es.close();
    };
  }, []);

  return { reports, setReports, link, last, now, ledger, setLedger };
}

const LEDGER_KEEP = 400;
/** Merge by ID (server echo of an optimistic client entry replaces it), oldest first. */
export function mergeLedger(a: LedgerEntry[], b: LedgerEntry[]): LedgerEntry[] {
  const m = new Map(a.map((e) => [e.id, e]));
  for (const e of b) m.set(e.id, e);
  return [...m.values()].sort((x, y) => x.at - y.at).slice(-LEDGER_KEEP);
}

let clientSeq = 0;
/** Ledger entry for a browser-side action: shown at once, then confirmed over SSE (same ID). */
export function clientEntry(e: Omit<LedgerEntry, "id" | "at">): LedgerEntry {
  const entry = { ...e, id: `C-${Date.now().toString(36)}-${++clientSeq}`, at: Date.now() };
  void fetch("/api/ledger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) }).catch(() => {});
  return entry;
}

export async function patchReport(body: Patch & { id: string; actor?: string; reason?: string }) {
  const res = await fetch("/api/reports", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.ok;
}
