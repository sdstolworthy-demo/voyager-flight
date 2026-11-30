import builtInNames from "./data/meteor-names.json";

// Only rocks this big get a name tag, so the screen does not turn into a word cloud.
export const LABEL_MIN_RADIUS = 24;

/**
 * Names the SSR backend baked into the page, or the copy bundled with the game when the
 * page was served statically (compute down) or the payload is broken.
 */
export function readMeteorNames(doc, fallback = builtInNames) {
  try {
    const payload = JSON.parse(doc.getElementById("meteor-names")?.textContent ?? "null");
    const names = Array.isArray(payload?.names) ? payload.names.filter((n) => typeof n === "string" && n) : [];
    if (names.length) return { source: payload.source === "nasa" ? "nasa" : "fallback", names };
  } catch {
    // Fall through to the built-in list.
  }
  return { source: "built-in", names: fallback };
}

/** Stable per rock: the same asteroid keeps its name as it tumbles down the screen. */
export function meteorLabel(entity, names) {
  if (entity.kind !== "asteroid" || entity.r < LABEL_MIN_RADIUS || !names?.length) return null;
  return names[Math.abs(entity.id ?? entity.shapeSeed ?? 0) % names.length];
}

export const SOURCE_LABELS = {
  nasa: "NASA live",
  fallback: "SSR backup",
  "built-in": "built-in",
};
