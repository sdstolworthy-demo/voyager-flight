import { createAudio } from "./audio.js";
import { createGame } from "./game.js";
import { createInput } from "./input.js";
import { createLeaderboardApi } from "./leaderboard-api.js";
import { createLeaderboardUi } from "./leaderboard-ui.js";
import { readMeteorNames } from "./meteor-names.js";
import { WORLD } from "./world.js";

const canvas = document.getElementById("game");

function toWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * WORLD.width,
    y: ((clientY - rect.top) / rect.height) * WORLD.height,
  };
}

const leaderboard = createLeaderboardUi({
  document,
  storage: window.localStorage,
  api: createLeaderboardApi({
    baseUrl: import.meta.env.AMPLIFY_BACKEND_URL,
    publishableKey: import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
    fetch: window.fetch.bind(window),
  }),
});
document.getElementById("open-board").addEventListener("click", () => game.handleLeaderboard());

const game = createGame({
  leaderboard,
  meteorNames: readMeteorNames(document),
  canvas,
  input: createInput(window, canvas, toWorld),
  audio: createAudio(),
  storage: window.localStorage,
  now: () => performance.now(),
  requestFrame: (cb) => window.requestAnimationFrame(cb),
});

game.start();
