import { FORECAST_URL, offlineForecast, parseOpenMeteo, type Forecast } from "@/lib/forecast";

const TTL_MS = 30 * 60_000;
const g = globalThis as unknown as { __mngForecast?: Forecast };

/** GET → 48 h rainfall forecast for Mangaluru (Open-Meteo, cached 30 min). Never fails: offline returns a labelled empty forecast. */
export async function GET() {
  const now = Date.now();
  const cached = g.__mngForecast;
  if (cached && now - cached.fetchedAt < TTL_MS) return Response.json(cached);
  try {
    const res = await fetch(FORECAST_URL, { signal: AbortSignal.timeout(2500), cache: "no-store" });
    const f = res.ok ? parseOpenMeteo(await res.json(), now) : null;
    if (f) {
      g.__mngForecast = f;
      return Response.json(f);
    }
  } catch {
    // Network down or slow: fall through to the last good forecast, else an offline one.
  }
  return Response.json(cached ? { ...cached, source: "offline" } : offlineForecast(now));
}
