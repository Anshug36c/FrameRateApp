// Action-state input layer (P.7): keyboard, pointer drag, gamepad.
// The engine reads *actions*, never raw keys, so bindings can be remapped later.
// Touch UI ships in M5; the action object already has its slots.

const KEY_MAP = {
  KeyW: "throttle", ArrowUp: "throttle",
  KeyS: "brake", ArrowDown: "brake",
  KeyA: "steerLeft", ArrowLeft: "steerLeft",
  KeyD: "steerRight", ArrowRight: "steerRight",
  Space: "handbrake",
  ShiftLeft: "nitro", ShiftRight: "nitro",
  KeyE: "ignition", KeyF: "enterExit",
  KeyC: "camera", KeyM: "map", KeyR: "reset",
  KeyH: "hud", Escape: "pause",
};

export function createInput({ canvas, onAction }) {
  const actions = {
    throttle: 0, brake: 0, steer: 0, // steer in [-1,1]
    handbrake: 0, nitro: 0,
    camera: false, reset: false, pause: false,
  };
  const pressed = new Set();
  const look = { dx: 0, dy: 0, dragging: false, active: false };
  let gamepadIndex = -1;

  function refresh() {
    actions.throttle = pressed.has("throttle") ? 1 : 0;
    actions.brake = pressed.has("brake") ? 1 : 0;
    actions.steer =
      (pressed.has("steerRight") ? 1 : 0) - (pressed.has("steerLeft") ? 1 : 0);
    actions.handbrake = pressed.has("handbrake") ? 1 : 0;
    actions.nitro = pressed.has("nitro") ? 1 : 0;
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    const action = KEY_MAP[e.code];
    if (!action) return;
    e.preventDefault();
    if (action in actions && typeof actions[action] === "boolean") {
      if (!pressed.has(action)) {
        pressed.add(action);
        if (onAction) onAction(action, true);
      }
      return;
    }
    pressed.add(action);
    refresh();
  }

  function onKeyUp(e) {
    const action = KEY_MAP[e.code];
    if (!action) return;
    if (action in actions && typeof actions[action] === "boolean") {
      pressed.delete(action);
      if (onAction) onAction(action, false);
      return;
    }
    pressed.delete(action);
    refresh();
  }

  function onPointerDown(e) {
    if (e.pointerType === "touch") return; // touch UI in M5
    look.dragging = true;
    look.active = true;
    canvas.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e) {
    if (!look.dragging) return;
    look.dx += e.movementX || 0;
    look.dy += e.movementY || 0;
  }
  function onPointerUp() {
    look.dragging = false;
  }

  function onGamepadConnected(e) {
    gamepadIndex = e.gamepad.index;
  }

  // Gamepad axes → actions with a dead-zone (P.7).
  function pollGamepad() {
    if (gamepadIndex < 0 || !navigator.getGamepads) return;
    const gp = navigator.getGamepads()[gamepadIndex];
    if (!gp) return;
    const dz = 0.16;
    const ax = gp.axes[0] || 0;
    actions.steer = Math.abs(ax) > dz ? ax : 0;
    const rt = gp.buttons[7]?.value || 0; // right trigger
    const lt = gp.buttons[6]?.value || 0; // left trigger
    actions.throttle = Math.max(actions.throttle, rt);
    actions.brake = Math.max(actions.brake, lt);
    if (gp.buttons[0]?.pressed) actions.handbrake = 1;
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => { pressed.clear(); refresh(); });
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("gamepadconnected", onGamepadConnected);

  return {
    actions,
    look,
    update() {
      pollGamepad();
    },
    consumeLook() {
      const out = { dx: look.dx, dy: look.dy };
      look.dx = 0;
      look.dy = 0;
      return out;
    },
    // test hook: simulate a binding end-to-end (selftest t9)
    simulate(code, down) {
      (down ? onKeyDown : onKeyUp)({ code, preventDefault() {}, repeat: false });
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("gamepadconnected", onGamepadConnected);
    },
  };
}
