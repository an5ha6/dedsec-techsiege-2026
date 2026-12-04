"use client";
import { useEffect, useState } from "react";
import { seedReports, T0, type Report } from "./domain";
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

  useEffect(() => {
    let gotSnapshot = false;
    const boot = setTimeout(() => {
      setNow(Date.now());
      if (!gotSnapshot) setReports(seedReports(Date.now()));
    }, 0);
    const tick = setInterval(() => setNow(Date.now()), 15_000);

    const es = new EventSource("/api/stream");
    es.onopen = () => setLink("live");
    es.onerror = () => setLink("offline"); // EventSource retries on its own
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as StreamEvent;
      if (e.type === "snapshot") {
        gotSnapshot = true;
        setReports(e.reports);
        setNow(Date.now());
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
      clearInterval(tick);
      es.close();
    };
  }, []);

  return { reports, setReports, link, last, now };
}

export async function patchReport(body: Patch & { id: string }) {
  const res = await fetch("/api/reports", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.ok;
}
