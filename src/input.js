const KEYS = {
  ArrowLeft: ["x", -1],
  KeyA: ["x", -1],
  ArrowRight: ["x", 1],
  KeyD: ["x", 1],
  ArrowUp: ["y", -1],
  KeyW: ["y", -1],
  ArrowDown: ["y", 1],
  KeyS: ["y", 1],
};
const ACTION_KEYS = new Set(["Enter", "Space"]);
const PAUSE_KEYS = new Set(["KeyP", "Escape"]);
const MUTE_KEYS = new Set(["KeyM"]);
const LEADERBOARD_KEYS = new Set(["KeyL"]);
// Touch steers to a point above the finger so the probe stays visible.
const TOUCH_LIFT = 70;

/**
 * Keyboard axes plus press-and-drag steering on `canvas`.
 * `toWorld(clientX, clientY)` maps a pointer to world coordinates.
 */
export function createInput(keyTarget, canvas, toWorld) {
  const held = new Set();
  let target = null;
  let actionHandler = () => {};
  let pauseHandler = () => {};
  let muteHandler = () => {};
  let leaderboardHandler = () => {};

  keyTarget.addEventListener("keydown", (e) => {
    if (KEYS[e.code] || ACTION_KEYS.has(e.code)) e.preventDefault();
    if (KEYS[e.code]) held.add(e.code);
    if (e.repeat) return;
    if (ACTION_KEYS.has(e.code)) actionHandler();
    if (PAUSE_KEYS.has(e.code)) pauseHandler();
    if (MUTE_KEYS.has(e.code)) muteHandler();
    if (LEADERBOARD_KEYS.has(e.code)) leaderboardHandler();
  });
  keyTarget.addEventListener("keyup", (e) => held.delete(e.code));
  keyTarget.addEventListener("blur", () => held.clear());

  const aim = (e) => {
    const point = toWorld(e.clientX, e.clientY);
    target = { x: point.x, y: point.y - (e.pointerType === "touch" ? TOUCH_LIFT : 0) };
  };
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    actionHandler();
    aim(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (target) aim(e);
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => (target = null));

  return {
    read() {
      const axes = { x: 0, y: 0 };
      for (const code of held) {
        const [axis, sign] = KEYS[code];
        axes[axis] += sign;
      }
      return { x: Math.sign(axes.x), y: Math.sign(axes.y), target };
    },
    onAction(handler) {
      actionHandler = handler;
    },
    onPause(handler) {
      pauseHandler = handler;
    },
    onMute(handler) {
      muteHandler = handler;
    },
    onLeaderboard(handler) {
      leaderboardHandler = handler;
    },
  };
}
