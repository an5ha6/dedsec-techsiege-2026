// Maps the /citizen portal's report shape to the backend evidence API and back.
import { LOCALITIES, type Category, type Report, type Status } from "./domain";
import { haversineKm, type EvidenceInput } from "./triage";
import type { CitizenReport, CitizenStatus, IssueType } from "@/types/citizen-report";

// Garbage is a waste-collection job, not an infrastructure asset, so it has no backend category.
const TO_CATEGORY: Record<IssueType, Category | null> = {
  Pothole: "road",
  Garbage: null,
  Streetlight: "lighting",
  Drain: "drain",
  Water: "water",
  Building: "building",
};

const TO_TYPE: Record<Category, IssueType> = {
  road: "Pothole",
  drain: "Drain",
  water: "Water",
  lighting: "Streetlight",
  building: "Building",
};

export const STATUS_RANK: Record<CitizenStatus, number> = { reported: 0, verified: 1, "in-progress": 2, resolved: 3 };

export function citizenStatus(s: Status): CitizenStatus {
  if (s === "resolved") return "resolved";
  if (s === "dispatched" || s === "stabilized") return "in-progress";
  return s === "verified" ? "verified" : "reported";
}

export function nearestLocality(lat: number, lng: number): string {
  return LOCALITIES.reduce((best, l) => (haversineKm(lat, lng, l.lat, l.lng) < haversineKm(lat, lng, best.lat, best.lng) ? l : best)).name;
}

/** Same bounds the reports API accepts; outside them the backend places the report at the locality centre. */
const inBounds = (lat: number, lng: number) => lat >= 12.75 && lat <= 13.15 && lng >= 74.75 && lng <= 75.05;

/** Evidence payload for POST /api/reports, or null when the issue type is not handled by the command centre. */
export function toEvidence(r: CitizenReport, reporterId: string, sentAt: number): EvidenceInput | null {
  const category = TO_CATEGORY[r.type];
  if (!category) return null;
  const pin = inBounds(r.latitude, r.longitude) ? { lat: r.latitude, lng: r.longitude } : {};
  return {
    category,
    locality: nearestLocality(r.latitude, r.longitude),
    severity: Math.min(5, Math.max(1, Math.round(r.severity))),
    note: `${r.title}: ${r.description}`.slice(0, 280),
    photo: r.photoDataUrl,
    sentAt,
    reporterId,
    ...pin,
  };
}

/** A command-centre report shown in the citizen tracker. */
export function fromServer(s: Report): CitizenReport {
  return {
    id: s.id,
    type: TO_TYPE[s.category],
    title: s.title,
    description: s.note,
    severity: s.severity,
    locationName: `${s.locality}, Mangaluru`,
    latitude: s.lat,
    longitude: s.lng,
    ...(s.photo ? { photoDataUrl: s.photo } : {}),
    status: citizenStatus(s.status),
    reportedAt: new Date(s.createdAt).toISOString(),
  };
}
