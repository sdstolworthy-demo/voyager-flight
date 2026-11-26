import { describe, expect, it, vi } from "vitest";
import { HAZARD_KINDS, buildRun, createLeaderboardApi, sanitizePilot } from "../src/leaderboard-api.js";
import { deathRows } from "../src/leaderboard-ui.js";

const BASE = "https://backend.example/";
const KEY = "pk_test";

function fakeFetch(body = {}, status = 200) {
  return vi.fn(async () => ({ ok: status < 400, status, json: async () => body }));
}

function api(fetch = fakeFetch()) {
  return { client: createLeaderboardApi({ baseUrl: BASE, publishableKey: KEY, fetch }), fetch };
}

describe("sanitizePilot", () => {
  it.each([
    ["ace", "ACE"],
    ["  Neil  Armstrong  ", "NEIL ARMST"],
    ["<script>", "SCRIPT"],
    ["🚀🚀", null],
    ["", null],
    [null, null],
    ["r2-d2", "R2D2"],
  ])("%o -> %o", (raw, expected) => {
    expect(sanitizePilot(raw)).toBe(expected);
  });

  it.each(["ACE", "NEIL ARMST", "R2D2", "A"])("output %o matches the database check", (name) => {
    expect(/^[A-Z0-9 ]{1,10}$/.test(sanitizePilot(name))).toBe(true);
  });
});

describe("buildRun", () => {
  it.each([
    [{ score: 12.7, seconds: 61.26 }, { score: 12, survived_seconds: 61.3 }],
    [{ score: -3, seconds: 0 }, { score: 0, survived_seconds: 0.1 }],
  ])("%o is clamped to %o", (input, expected) => {
    expect(buildRun({ pilot: "x", cause: "alien", ...input })).toMatchObject(expected);
  });
});

describe("createLeaderboardApi", () => {
  it.each([
    [{ baseUrl: "", publishableKey: KEY }, false],
    [{ baseUrl: BASE, publishableKey: "" }, false],
    [{ baseUrl: BASE, publishableKey: KEY }, true],
  ])("%o enabled: %s", (cfg, enabled) => {
    expect(createLeaderboardApi({ ...cfg, fetch: fakeFetch() }).enabled).toBe(enabled);
  });

  it("posts a run to /rest/runs", async () => {
    const { client, fetch } = api();
    await client.submitRun({ pilot: "ace", score: 9, cause: "pulsar", seconds: 30 });
    expect(fetch.mock.calls[0][0]).toBe("https://backend.example/rest/runs");
  });

  it("sends the run body the schema expects", async () => {
    const { client, fetch } = api();
    await client.submitRun({ pilot: "ace", score: 9, cause: "pulsar", seconds: 30 });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ pilot: "ACE", score: 9, cause: "pulsar", survived_seconds: 30 });
  });

  it("asks for no rows back, since anon cannot read them", async () => {
    const { client, fetch } = api();
    await client.submitRun({ pilot: null, score: 1, cause: "alien", seconds: 5 });
    expect(fetch.mock.calls[0][1].headers.Prefer).toBe("return=minimal");
  });

  it("sends the publishable key as apikey and never as a bearer token", async () => {
    const { client, fetch } = api();
    await client.fetchBoard();
    const { headers } = fetch.mock.calls[0][1];
    expect({ apikey: headers.apikey, auth: headers.Authorization }).toEqual({ apikey: KEY, auth: undefined });
  });

  it("reads the board from the leaderboard() function", async () => {
    const { client, fetch } = api();
    await client.fetchBoard();
    expect(fetch.mock.calls[0][0]).toBe("https://backend.example/rest/rpc/leaderboard");
  });

  it("normalizes the board", async () => {
    const body = { top: [{ pilot: "ACE", score: 40 }], deaths: [{ cause: "alien", deaths: 1, percent: 100 }], total_runs: 1 };
    const { client } = api(fakeFetch(body));
    expect(await client.fetchBoard()).toEqual({ top: body.top, deaths: body.deaths, totalRuns: 1 });
  });

  it("treats a malformed body as an empty board", async () => {
    const { client } = api(fakeFetch(null));
    expect(await client.fetchBoard()).toEqual({ top: [], deaths: [], totalRuns: 0 });
  });

  it("throws on an HTTP error", async () => {
    const { client } = api(fakeFetch({}, 401));
    await expect(client.fetchBoard()).rejects.toThrow("401");
  });

  it("refuses to call out when offline", async () => {
    const fetch = fakeFetch();
    const client = createLeaderboardApi({ baseUrl: "", publishableKey: "", fetch });
    await expect(client.submitRun({ score: 1, cause: "alien", seconds: 5 })).rejects.toThrow("offline");
  });
});

describe("deathRows", () => {
  it("lists every hazard even with no deaths", () => {
    expect(deathRows([]).map((r) => r.cause).sort()).toEqual([...HAZARD_KINDS].sort());
  });

  it("sorts by share of deaths", () => {
    const rows = deathRows([
      { cause: "pulsar", deaths: 1, percent: 25 },
      { cause: "alien", deaths: 3, percent: 75 },
    ]);
    expect(rows.slice(0, 2).map((r) => r.cause)).toEqual(["alien", "pulsar"]);
  });
});
