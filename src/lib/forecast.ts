// Monsoon watch: 48 h rainfall forecast for Mangaluru and the drain-priority boost it drives.
import type { Category } from "./domain";

export const MANGALURU = { lat: 12.87, lng: 74.88 };
export const FORECAST_URL = `https://api.open-meteo.com/v1/forecast?latitude=${MANGALURU.lat}&longitude=${MANGALURU.lng}&hourly=precipitation&forecast_days=3&timezone=Asia%2FKolkata`;

export type ForecastSource = "live" | "drill" | "offline";

export interface Forecast {
  source: ForecastSource;
  /** Hourly rainfall (mm) for the next 48 hours. */
  hourly: number[];
  /** Total rainfall over the next 48 hours (mm). */
  rain48: number;
  /** Wettest single hour (mm). */
  peak: number;
  fetchedAt: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarize(hourly: number[], source: ForecastSource, fetchedAt: number): Forecast {
  const h = hourly.slice(0, 48).map((v) => (Number.isFinite(v) && v > 0 ? round1(v) : 0));
  return { source, hourly: h, rain48: round1(h.reduce((s, v) => s + v, 0)), peak: Math.max(0, ...h), fetchedAt };
}

/** Open-Meteo hourly response → next 48 h starting at the current IST hour. */
export function parseOpenMeteo(json: unknown, now: number): Forecast | null {
  const h = (json as { hourly?: { time?: string[]; precipitation?: (number | null)[] } })?.hourly;
  if (!h?.time?.length || !h.precipitation?.length) return null;
  // Times are IST wall-clock without offset; compare as IST.
  const nowIst = new Date(now + 19_800_000).toISOString().slice(0, 13);
  const start = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) >= nowIst));
  return summarize(h.precipitation.slice(start).map((v) => v ?? 0), "live", now);
}

/**
 * Illustrative monsoon drill: a heavy-rain spell shaped like a July depression over coastal Karnataka
 * (~170 mm in 48 h, peaks of ~14 mm/h). Deterministic, used to rehearse the response.
 */
export const DRILL_HOURLY = Array.from({ length: 48 }, (_, i) => {
  const wave = Math.max(0, Math.sin(((i - 4) / 24) * Math.PI * 2)) ** 2;
  return round1(1 + wave * 6 + (i % 7 === 3 ? 7 : 0));
});

export const drillForecast = (now: number) => summarize(DRILL_HOURLY, "drill", now);
export const offlineForecast = (now: number) => summarize([], "offline", now);

/** Below this 48 h total the forecast changes nothing. */
export const RAIN_THRESHOLD_MM = 10;
const MONSOON_CATEGORIES: Category[] = ["drain"];

/** Priority points a rainfall forecast adds to a case: drains only, scaled by how far a failure would cascade. Max 12. */
export function monsoonBoost(category: Category, cascade: number, rain48: number): number {
  if (!MONSOON_CATEGORIES.includes(category) || rain48 < RAIN_THRESHOLD_MM) return 0;
  return round1(Math.min(12, rain48 / 10) * (cascade / 100));
}

/** IMD-style wording for the 48 h total. */
export function rainLabel(rain48: number): string {
  return rain48 >= 115 ? "Very heavy rain" : rain48 >= 65 ? "Heavy rain" : rain48 >= 15 ? "Moderate rain" : rain48 >= 2.5 ? "Light rain" : "Dry";
}
