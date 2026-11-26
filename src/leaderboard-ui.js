import { HAZARD_KINDS, PILOT_MAX, sanitizePilot } from "./leaderboard-api.js";

const PILOT_KEY = "voyager-run.pilot";

export const HAZARD_LOOK = {
  asteroid: { label: "Asteroids", color: "#9b8f84" },
  alien: { label: "Green aliens", color: "#5fe36a" },
  comet: { label: "Comets", color: "#a0e6ff" },
  blackhole: { label: "Black holes", color: "#b478ff" },
  pulsar: { label: "Pulsars", color: "#6fa8ff" },
};

/** Every hazard, in a fixed order, with 0% for ones nobody has died to yet. */
export function deathRows(deaths) {
  const byCause = new Map(deaths.map((d) => [d.cause, d]));
  return HAZARD_KINDS.map((cause) => ({
    cause,
    ...HAZARD_LOOK[cause],
    deaths: byCause.get(cause)?.deaths ?? 0,
    percent: byCause.get(cause)?.percent ?? 0,
  })).sort((a, b) => b.percent - a.percent);
}

/**
 * DOM overlays for the pilot-name prompt and the leaderboard panel.
 * deps: { document, api, storage }. Keys typed in the overlays never reach the game.
 */
export function createLeaderboardUi({ document, api, storage }) {
  const el = (id) => document.getElementById(id);
  const namePanel = el("name-panel");
  const nameForm = el("name-form");
  const nameInput = el("name-input");
  const nameSkip = el("name-skip");
  const nameSummary = el("name-summary");
  const boardPanel = el("board-panel");
  const boardStatus = el("board-status");
  const topList = el("board-top");
  const deathList = el("board-deaths");
  const totalRuns = el("board-total");
  let pendingRun = null;
  let lastSubmitted = null;

  for (const panel of [namePanel, boardPanel]) {
    panel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.code === "Escape") panel === namePanel ? finishName(null) : close();
    });
    panel.addEventListener("pointerdown", (e) => e.stopPropagation());
  }
  nameInput.maxLength = PILOT_MAX;
  nameInput.addEventListener("input", () => {
    const caret = nameInput.selectionStart;
    nameInput.value = nameInput.value.toUpperCase().replace(/[^A-Z0-9 ]/g, "");
    nameInput.setSelectionRange(caret, caret);
  });
  nameForm.addEventListener("submit", (e) => {
    e.preventDefault();
    finishName(nameInput.value);
  });
  nameSkip.addEventListener("click", () => finishName(null));
  el("board-close").addEventListener("click", () => close());

  async function finishName(rawPilot) {
    if (!pendingRun) return;
    const run = { ...pendingRun, pilot: sanitizePilot(rawPilot) };
    pendingRun = null;
    namePanel.hidden = true;
    if (run.pilot) safeSet(storage, PILOT_KEY, run.pilot);
    open("Sending your run to mission control…");
    try {
      await api.submitRun(run);
      lastSubmitted = run;
      await refresh();
    } catch (err) {
      boardStatus.textContent = `Could not save your run: ${err.message}`;
    }
  }

  /** Called at game over. Every run is recorded (for death stats) even if the pilot skips the name. */
  function recordRun(run) {
    if (!api.enabled) return;
    pendingRun = run;
    nameSummary.textContent = `${run.score} golden records · lost to ${HAZARD_LOOK[run.cause]?.label.toLowerCase() ?? run.cause}`;
    nameInput.value = safeGet(storage, PILOT_KEY) ?? "";
    namePanel.hidden = false;
    nameInput.focus();
    nameInput.select();
  }

  async function refresh() {
    boardStatus.textContent = "Contacting mission control…";
    try {
      renderBoard(await api.fetchBoard());
      boardStatus.textContent = "";
    } catch (err) {
      boardStatus.textContent = `Leaderboard unavailable: ${err.message}`;
    }
  }

  function renderBoard({ top, deaths, totalRuns: total }) {
    topList.replaceChildren(
      ...top.map((row, i) => {
        const li = document.createElement("li");
        const mine = lastSubmitted && row.pilot === lastSubmitted.pilot && row.score === lastSubmitted.score;
        if (mine) li.className = "mine";
        const rank = document.createElement("span");
        rank.className = "rank";
        rank.textContent = String(i + 1).padStart(2, "0");
        const pilot = document.createElement("span");
        pilot.className = "pilot";
        pilot.textContent = row.pilot;
        const score = document.createElement("span");
        score.className = "score";
        score.textContent = row.score;
        li.append(rank, pilot, score);
        return li;
      }),
    );
    if (!top.length) topList.innerHTML = '<li class="empty">No pilots yet. Be the first!</li>';

    deathList.replaceChildren(
      ...deathRows(deaths).map((row) => {
        const li = document.createElement("li");
        const label = document.createElement("span");
        label.className = "label";
        label.textContent = row.label;
        const bar = document.createElement("span");
        bar.className = "bar";
        const fill = document.createElement("span");
        fill.className = "fill";
        fill.style.width = `${row.percent}%`;
        fill.style.background = row.color;
        bar.append(fill);
        const pct = document.createElement("span");
        pct.className = "pct";
        pct.textContent = `${row.percent.toFixed(1)}%`;
        li.append(label, bar, pct);
        return li;
      }),
    );
    totalRuns.textContent = `${total.toLocaleString()} runs recorded`;
  }

  function open(status) {
    boardPanel.hidden = false;
    el("board-close").focus();
    if (!api.enabled) {
      boardStatus.textContent = "Leaderboard is offline in this build (no backend configured).";
      return;
    }
    if (status) boardStatus.textContent = status;
    else refresh();
  }

  function close() {
    boardPanel.hidden = true;
    document.getElementById("game")?.focus?.();
  }

  return {
    recordRun,
    open,
    close,
    isBusy: () => !namePanel.hidden || !boardPanel.hidden,
  };
}

function safeGet(storage, key) {
  try {
    return storage?.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage, key, value) {
  try {
    storage?.setItem(key, value);
  } catch {
    // Remembering the pilot name is a convenience only.
  }
}
