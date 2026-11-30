// Packs the Vite build plus the Express server into the .amplify/ layout Amplify deploys:
//   .amplify/deployment-manifest.json   routes + compute config
//   .amplify/static/                    the Vite build (dist/)
//   .amplify/compute/default/           Lambda entrypoint + bundled Express server
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, ".amplify");
const computeDir = path.join(out, "compute", "default");

await rm(out, { recursive: true, force: true });
await mkdir(computeDir, { recursive: true });
await cp(path.join(root, "dist"), path.join(out, "static"), { recursive: true });

// The server renders the built index.html, so it ships with a copy of it.
const template = await readFile(path.join(root, "dist", "index.html"), "utf8");
if (!template.includes("<!--METEOR_NAMES-->")) throw new Error("dist/index.html lost the <!--METEOR_NAMES--> placeholder");
await writeFile(path.join(computeDir, "template.html"), template);

await build({
  entryPoints: [path.join(root, "server", "main.js")],
  outfile: path.join(computeDir, "server.cjs"),
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  logLevel: "warning",
});

// Split so the entrypoint itself stays tiny and the server starts listening fast.
await build({
  entryPoints: { index: path.join(root, "server", "entrypoint.js") },
  outdir: computeDir,
  bundle: true,
  splitting: true,
  platform: "node",
  target: "node22",
  format: "esm",
  logLevel: "warning",
});
await writeFile(path.join(computeDir, "package.json"), JSON.stringify({ type: "module" }) + "\n");

// Only the page shell goes to compute, and it falls back to the static copy if compute fails.
const page = (source) => ({ source, target: { kind: "compute", computeName: "default" }, fallback: { kind: "static" } });
const manifest = {
  version: 1,
  routes: [
    { source: "^/assets/.*$", target: { kind: "static", cacheControl: "public, max-age=31536000, immutable" }, fallback: { kind: "static" } },
    page("^/$"),
    page("^/index\\.html$"),
    page("^/api/meteors$"),
    { source: "^/.*$", target: { kind: "static" }, fallback: { kind: "static" } },
  ],
  compute: { default: { runtime: "NodeJs-24.x", directory: "compute/default", entrypoint: "index.js" } },
  staticAssets: "static",
};
await writeFile(path.join(out, "deployment-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("✓ .amplify/ ready (static + compute/default)");
