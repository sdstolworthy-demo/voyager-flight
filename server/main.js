// Compute server entry. The Amplify runtime proxy sets HOST and PORT, then loads this file.
import { readFileSync } from "node:fs";
import path from "node:path";
import fallbackNames from "../src/data/meteor-names.json";
import { createApp } from "./app.js";
import { createMeteorSource } from "./meteors.js";

const template = readFileSync(path.join(__dirname, "template.html"), "utf8");

const app = createApp({
  template,
  meteors: createMeteorSource({
    fetch: globalThis.fetch,
    now: Date.now,
    fallbackNames,
    apiKey: process.env.NASA_API_KEY || "DEMO_KEY",
    // Demo switch: point this at an address that never answers to show the 400 ms fallback.
    feedUrl: process.env.NASA_FEED_URL || undefined,
    log: (message) => console.warn(`[voyager-ssr] ${message}`),
  }),
});

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT) || 3000;
app.listen(port, host, () => console.log(`[voyager-ssr] listening on http://${host}:${port}`));
