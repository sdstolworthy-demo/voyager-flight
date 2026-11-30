import express from "express";

export const NAMES_PLACEHOLDER = "<!--METEOR_NAMES-->";

/** JSON that is safe inside a <script> tag: no "</script>" or "<!--" can break out. */
export function scriptJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function renderPage(template, payload) {
  const tag = `<script id="meteor-names" type="application/json">${scriptJson(payload)}</script>`;
  return template.replace(NAMES_PLACEHOLDER, tag);
}

/** deps: { template, meteors } where meteors.getNames() resolves to { source, names }. */
export function createApp({ template, meteors }) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/healthz", (_req, res) => res.type("text").send("ok"));

  // The one server-rendered page: the game shell with today's meteor names baked in.
  app.get(["/", "/index.html"], async (_req, res) => {
    const payload = await meteors.getNames();
    res.set("cache-control", "no-store").type("html").send(renderPage(template, payload));
  });

  app.get("/api/meteors", async (_req, res) => {
    res.set("cache-control", "no-store").json(await meteors.getNames());
  });

  return app;
}
