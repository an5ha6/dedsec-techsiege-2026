// Depot-to-incident crew routes: road route from OSRM when online, deterministic local path otherwise.
import { haversineKm } from "./triage";

export type LatLng = [number, number];

/**
 * Offline route: a street-grid dog-leg (north-south, then east-west, then north-south) with a small
 * deterministic bend, so it reads like a road path instead of a straight line. Same input, same path.
 */
export function fallbackRoute(from: LatLng, to: LatLng): LatLng[] {
  const [aLat, aLng] = from;
  const [bLat, bLng] = to;
  const bend = ((Math.abs(Math.round((aLat + bLng) * 1e4)) % 7) - 3) * 0.0004;
  const midLat = aLat + (bLat - aLat) * 0.45 + bend;
  const midLng = aLng + (bLng - aLng) * 0.55 - bend;
  return [from, [midLat, aLng], [midLat, midLng], [bLat - (bLat - midLat) * 0.15, midLng], [bLat - (bLat - midLat) * 0.15, bLng], to];
}

/** Point at fraction t (0..1) of the path length, for moving the crew marker. */
export function pointAlong(path: LatLng[], t: number): LatLng {
  if (path.length < 2) return path[0];
  const seg = path.slice(1).map((p, i) => haversineKm(path[i][0], path[i][1], p[0], p[1]));
  let left = Math.min(1, Math.max(0, t)) * seg.reduce((s, d) => s + d, 0);
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? Math.min(1, left / seg[i]) : 1;
      const [a, b] = [path[i], path[i + 1]];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    left -= seg[i];
  }
  return path[path.length - 1];
}

/** Road-following route from the public OSRM demo server; null on any failure so callers keep the fallback. */
export async function roadRoute(from: LatLng, to: LatLng, timeoutMs = 2500): Promise<LatLng[] | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const data = (await res.json()) as { routes?: { geometry: { coordinates: [number, number][] } }[] };
    const coords = data.routes?.[0]?.geometry.coordinates;
    return coords && coords.length > 1 ? coords.map(([lng, lat]) => [lat, lng] as LatLng) : null;
  } catch {
    return null;
  }
}
