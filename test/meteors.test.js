import { afterEach, describe, expect, it, vi } from "vitest";
import { NAMES_PLACEHOLDER, renderPage, scriptJson } from "../server/app.js";
import { CACHE_MS, NASA_TIMEOUT_MS, cleanName, createMeteorSource, namesFromFeed } from "../server/meteors.js";
import { LABEL_MIN_RADIUS, meteorLabel, readMeteorNames } from "../src/meteor-names.js";
import builtIn from "../src/data/meteor-names.json";

const FALLBACK = ["1P/Halley", "Eros"];
const FEED = { near_earth_objects: { "2026-11-30": [{ name: "(2010 TC47)" }, { name: "504680 (2009 EO2)" }] } };

function okFetch(body = FEED) {
  return vi.fn(async () => ({ ok: true, json: async () => body }));
}

// A fetch that never answers on its own, only rejects when the caller aborts.
function hangingFetch() {
  return vi.fn((_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))));
}

function source(fetch, clock = { t: Date.UTC(2026, 10, 30) }) {
  return createMeteorSource({ fetch, now: () => clock.t, fallbackNames: FALLBACK, apiKey: "KEY" });
}

afterEach(() => vi.useRealTimers());

describe("cleanName", () => {
  it.each([
    ["(2010 TC47)", "2010 TC47"],
    ["504680 (2009 EO2)", "504680 2009 EO2"],
    ["  433   Eros ", "433 Eros"],
    [null, ""],
  ])("%o -> %o", (raw, clean) => {
    expect(cleanName(raw)).toBe(clean);
  });
});

describe("namesFromFeed", () => {
  it.each([
    [FEED, ["2010 TC47", "504680 2009 EO2"]],
    [{ near_earth_objects: { a: [{ name: "X" }], b: [{ name: "X" }] } }, ["X"]],
    [{}, []],
    [null, []],
  ])("%o -> %o", (body, names) => {
    expect(namesFromFeed(body)).toEqual(names);
  });
});

describe("createMeteorSource", () => {
  it("returns NASA's names when NASA answers", async () => {
    expect(await source(okFetch()).getNames()).toEqual({ source: "nasa", names: ["2010 TC47", "504680 2009 EO2"] });
  });

  it("asks NASA for today only, with the API key", async () => {
    const fetch = okFetch();
    await source(fetch).getNames();
    expect(fetch.mock.calls[0][0]).toBe("https://api.nasa.gov/neo/rest/v1/feed?start_date=2026-11-30&end_date=2026-11-30&api_key=KEY");
  });

  it(`falls back when NASA takes longer than ${NASA_TIMEOUT_MS} ms`, async () => {
    vi.useFakeTimers();
    const pending = source(hangingFetch()).getNames();
    await vi.advanceTimersByTimeAsync(NASA_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ source: "fallback", names: FALLBACK });
  });

  it.each([
    ["an HTTP error", vi.fn(async () => ({ ok: false, json: async () => ({}) }))],
    ["a network error", vi.fn(async () => Promise.reject(new Error("ECONNRESET")))],
    ["bad JSON", vi.fn(async () => ({ ok: true, json: async () => Promise.reject(new SyntaxError("x")) }))],
    ["an empty feed", okFetch({ near_earth_objects: {} })],
  ])("falls back on %s", async (_label, fetch) => {
    expect((await source(fetch).getNames()).source).toBe("fallback");
  });

  it("caches NASA's answer", async () => {
    const fetch = okFetch();
    const meteors = source(fetch);
    await meteors.getNames();
    await meteors.getNames();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("asks again once the cache is stale", async () => {
    const fetch = okFetch();
    const clock = { t: Date.UTC(2026, 10, 30) };
    const meteors = source(fetch, clock);
    await meteors.getNames();
    clock.t += CACHE_MS + 1;
    await meteors.getNames();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not cache a fallback, so NASA gets another try", async () => {
    const fetch = vi.fn(async () => ({ ok: false }));
    const meteors = source(fetch);
    await meteors.getNames();
    await meteors.getNames();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("server rendering", () => {
  it("swaps the placeholder for the names script", () => {
    const html = renderPage(`<body>${NAMES_PLACEHOLDER}</body>`, { source: "nasa", names: ["Eros"] });
    expect(html).toBe('<body><script id="meteor-names" type="application/json">{"source":"nasa","names":["Eros"]}</script></body>');
  });

  it("cannot be broken out of with a hostile name", () => {
    expect(scriptJson({ names: ["</script><script>alert(1)</script>"] })).not.toContain("<");
  });
});

describe("readMeteorNames (browser side)", () => {
  const doc = (text) => ({ getElementById: () => (text === undefined ? null : { textContent: text }) });

  it.each([
    ["the server's NASA names", doc('{"source":"nasa","names":["Eros"]}'), { source: "nasa", names: ["Eros"] }],
    ["the server's backup names", doc('{"source":"fallback","names":["Halley"]}'), { source: "fallback", names: ["Halley"] }],
    ["built-in names on a static page", doc(undefined), { source: "built-in", names: FALLBACK }],
    ["built-in names on broken JSON", doc("{oops"), { source: "built-in", names: FALLBACK }],
    ["built-in names on an empty list", doc('{"source":"nasa","names":[]}'), { source: "built-in", names: FALLBACK }],
  ])("uses %s", (_label, document, expected) => {
    expect(readMeteorNames(document, FALLBACK)).toEqual(expected);
  });

  it("ships a few hundred built-in names", () => {
    expect(builtIn.length).toBeGreaterThanOrEqual(300);
  });
});

describe("meteorLabel", () => {
  const rock = (overrides) => ({ kind: "asteroid", r: LABEL_MIN_RADIUS, shapeSeed: 7, ...overrides });

  it.each([
    ["a big asteroid", rock(), "Eros"],
    ["a small asteroid", rock({ r: LABEL_MIN_RADIUS - 1 }), null],
    ["an alien", rock({ kind: "alien" }), null],
  ])("%s gets %o", (_label, entity, name) => {
    expect(meteorLabel(entity, ["Halley", "Eros"])).toBe(name);
  });

  it("keeps the same name for the same rock", () => {
    expect(meteorLabel(rock(), builtIn)).toBe(meteorLabel(rock(), builtIn));
  });
});
