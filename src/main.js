import { createAudio } from "./audio.js";
import { createGame } from "./game.js";
import { createInput } from "./input.js";
import { WORLD } from "./world.js";

const canvas = document.getElementById("game");

function toWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * WORLD.width,
    y: ((clientY - rect.top) / rect.height) * WORLD.height,
  };
}

const game = createGame({
  canvas,
  input: createInput(window, canvas, toWorld),
  audio: createAudio(),
  storage: window.localStorage,
  now: () => performance.now(),
  requestFrame: (cb) => window.requestAnimationFrame(cb),
});

game.start();
