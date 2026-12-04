"use client";
import { useEffect, useState } from "react";
import { seedReports, type Report } from "./domain";
import type { StreamEvent } from "./store";

export type Link = "connecting" | "live" | "offline";

/** Live reports over SSE. Starts from the local seed so the UI renders instantly even with no server. */
export function useReports() {
  const [reports, setReports] = useState<Report[]>(seedReports);
  const [link, setLink] = useState<Link>("connecting");
  const [last, setLast] = useState<{ report: Report; latencyMs: number | null } | null>(null);

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onopen = () => setLink("live");
    es.onerror = () => setLink("offline"); // EventSource retries on its own
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as StreamEvent;
      if (e.type === "snapshot") setReports(e.reports);
      else {
        setReports((rs) => {
          const i = rs.findIndex((r) => r.id === e.report.id);
          return i < 0 ? [e.report, ...rs] : rs.map((r, j) => (j === i ? e.report : r));
        });
        if (!e.created) return;
        // sender and viewer clocks differ across devices; only trust same-ballpark values
        const lat = e.report.sentAt ? Date.now() - e.report.sentAt : null;
        setLast({ report: e.report, latencyMs: lat !== null && lat >= 0 && lat < 60_000 ? lat : null });
      }
    };
    return () => es.close();
  }, []);

  return { reports, setReports, link, last };
}

export async function patchReport(body: { id: string; status?: Report["status"]; verified?: boolean; corroborate?: boolean }) {
  const res = await fetch("/api/reports", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.ok;
}
