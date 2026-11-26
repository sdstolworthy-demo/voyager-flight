// Talks to the Harbor backend's PostgREST data API with the publishable (anonymous-role) key.
// The schema (migrations/) lets this role insert runs and call leaderboard(), nothing else.

export const PILOT_MAX = 10;
export const HAZARD_KINDS = ["asteroid", "alien", "comet", "blackhole", "pulsar"];

/** Uppercase A-Z, 0-9 and spaces, at most PILOT_MAX; empty means "no name". Mirrors the DB check. */
export function sanitizePilot(raw) {
  const cleaned = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PILOT_MAX)
    .trim();
  return cleaned || null;
}

export function buildRun({ pilot, score, cause, seconds }) {
  return {
    pilot: sanitizePilot(pilot),
    score: Math.max(0, Math.floor(score)),
    cause,
    survived_seconds: Math.max(0.1, Math.round(seconds * 10) / 10),
  };
}

function normalizeBoard(body) {
  return {
    top: Array.isArray(body?.top) ? body.top : [],
    deaths: Array.isArray(body?.deaths) ? body.deaths : [],
    totalRuns: Number(body?.total_runs) || 0,
  };
}

/** deps: { baseUrl, publishableKey, fetch }. With no URL or key the API reports itself disabled. */
export function createLeaderboardApi({ baseUrl, publishableKey, fetch }) {
  const enabled = Boolean(baseUrl && publishableKey && fetch);
  const root = enabled ? `${baseUrl.replace(/\/+$/, "")}/rest/` : "";
  // The publishable key rides only in `apikey`; an Authorization header would be refused.
  const headers = { apikey: publishableKey, "content-type": "application/json" };

  async function post(path, body, extraHeaders = {}) {
    if (!enabled) throw new Error("Leaderboard is offline");
    const response = await fetch(root + path, { method: "POST", headers: { ...headers, ...extraHeaders }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`Leaderboard request failed (${response.status})`);
    return response;
  }

  return {
    enabled,
    async submitRun(run) {
      // return=minimal: the anon role cannot read rows back, by design.
      await post("runs", buildRun(run), { Prefer: "return=minimal" });
    },
    async fetchBoard() {
      const response = await post("rpc/leaderboard", {});
      return normalizeBoard(await response.json());
    },
  };
}
