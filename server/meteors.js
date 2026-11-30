// Meteor names for the game. Asks NASA's NeoWs feed for today's near-Earth objects,
// but never waits more than `timeoutMs`: past that, the prefetched list answers instead.
// Everything external (fetch, clock) is injected so this is testable offline.

export const NASA_TIMEOUT_MS = 400;
export const CACHE_MS = 10 * 60 * 1000;
const NASA_FEED = "https://api.nasa.gov/neo/rest/v1/feed";

/** "(2010 TC47)" -> "2010 TC47", "504680 (2009 EO2)" -> "504680 2009 EO2". */
export function cleanName(raw) {
  return String(raw ?? "")
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function namesFromFeed(body) {
  const days = Object.values(body?.near_earth_objects ?? {});
  const names = days.flat().map((neo) => cleanName(neo?.name)).filter(Boolean);
  return [...new Set(names)];
}

/**
 * deps: { fetch, now, fallbackNames, apiKey, timeoutMs, feedUrl, log }
 * Returns getNames() -> { source: "nasa" | "fallback", names }.
 */
export function createMeteorSource({
  fetch,
  now,
  fallbackNames,
  apiKey = "DEMO_KEY",
  timeoutMs = NASA_TIMEOUT_MS,
  feedUrl = NASA_FEED,
  log = () => {},
}) {
  let cached = null;

  async function askNasa() {
    const day = new Date(now()).toISOString().slice(0, 10);
    const url = `${feedUrl}?start_date=${day}&end_date=${day}&api_key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        log(`NASA answered ${response.status}; using the backup list`);
        return null;
      }
      const names = namesFromFeed(await response.json());
      if (!names.length) log("NASA sent no names; using the backup list");
      return names.length ? names : null;
    } catch (err) {
      // Timeout, network error or bad JSON: all mean "use the backup list".
      log(controller.signal.aborted ? `NASA took over ${timeoutMs} ms; using the backup list` : `NASA failed (${err?.cause?.code ?? err?.message}); using the backup list`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async getNames() {
      // Cache NASA answers so DEMO_KEY's hourly limit survives a busy stream.
      if (cached && now() - cached.at < CACHE_MS) return { source: "nasa", names: cached.names };
      const names = await askNasa();
      if (names) {
        cached = { at: now(), names };
        return { source: "nasa", names };
      }
      return { source: "fallback", names: fallbackNames };
    },
  };
}
