// Action-state input layer (P.7): keyboard, pointer/touch drag, gamepad and
// on-screen touch buttons. The engine reads *actions*, never raw keys. Each
// source is kept separately and combined on every change (max for pedals,
// clamped sum for steering), so a touch button never cancels a held key.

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
const EDGE_ACTIONS = new Set(["camera", "reset", "pause", "hud", "map"]);
const DEAD_ZONE = 0.16;

export function createInput({ canvas, onAction }) {
  const actions = {
    throttle: 0, brake: 0, steer: 0, // steer in [-1,1]
    handbrake: 0, nitro: 0,
    camera: false, reset: false, pause: false,
  };
  const pressed = new Set();
  // on-screen touch buttons write here (held state, 0 or 1)
  const virtual = { throttle: 0, brake: 0, steerLeft: 0, steerRight: 0, handbrake: 0, nitro: 0 };
  const pad = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  const look = { dx: 0, dy: 0, dragging: false, active: false };
  let gamepadIndex = -1;
  let lookPointer = -1;

  function keyboardHeld(name) {
    return pressed.has(name) ? 1 : 0;
  }

  // combine every source into the public action object
  function combine() {
    const steerKey = keyboardHeld("steerRight") - keyboardHeld("steerLeft");
    const steerVirtual = virtual.steerRight - virtual.steerLeft;
    actions.throttle = Math.max(keyboardHeld("throttle"), virtual.throttle, pad.throttle);
    actions.brake = Math.max(keyboardHeld("brake"), virtual.brake, pad.brake);
    actions.steer = Math.max(-1, Math.min(1, steerKey + steerVirtual + pad.steer));
    actions.handbrake = Math.max(keyboardHeld("handbrake"), virtual.handbrake, pad.handbrake);
    actions.nitro = Math.max(keyboardHeld("nitro"), virtual.nitro);
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    const action = KEY_MAP[e.code];
    if (!action) return;
    e.preventDefault();
    if (EDGE_ACTIONS.has(action)) {
      if (!pressed.has(action)) {
        pressed.add(action);
        if (onAction) onAction(action, true);
      }
      return;
    }
    pressed.add(action);
    combine();
  }

  function onKeyUp(e) {
    const action = KEY_MAP[e.code];
    if (!action) return;
    pressed.delete(action);
    if (EDGE_ACTIONS.has(action)) {
      if (onAction) onAction(action, false);
      return;
    }
    combine();
  }

  function onPointerDown(e) {
    if (lookPointer >= 0) return; // one drag at a time
    lookPointer = e.pointerId;
    look.dragging = true;
    look.active = true;
    canvas.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e) {
    if (!look.dragging || e.pointerId !== lookPointer) return;
    look.dx += e.movementX || 0;
    look.dy += e.movementY || 0;
  }
  function onPointerUp(e) {
    if (e.pointerId !== lookPointer) return;
    look.dragging = false;
    lookPointer = -1;
  }

  function onGamepadConnected(e) {
    gamepadIndex = e.gamepad.index;
  }

  // Gamepad axes → actions with a dead-zone (P.7).
  function pollGamepad() {
    if (gamepadIndex < 0 || !navigator.getGamepads) return;
    const gp = navigator.getGamepads()[gamepadIndex];
    if (!gp) return;
    const ax = gp.axes[0] || 0;
    pad.steer = Math.abs(ax) > DEAD_ZONE ? ax : 0;
    pad.throttle = gp.buttons[7]?.value || 0; // right trigger
    pad.brake = gp.buttons[6]?.value || 0; // left trigger
    pad.handbrake = gp.buttons[0]?.pressed ? 1 : 0;
  }

  const onBlur = () => {
    pressed.clear();
    for (const k of Object.keys(virtual)) virtual[k] = 0;
    combine();
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("gamepadconnected", onGamepadConnected);

  return {
    actions,
    look,
    update() {
      pollGamepad();
      combine();
    },
    consumeLook() {
      const out = { dx: look.dx, dy: look.dy };
      look.dx = 0;
      look.dy = 0;
      return out;
    },
    /** Touch buttons: held state for driving controls (name ∈ virtual keys). */
    setVirtual(name, down) {
      if (!(name in virtual)) return;
      virtual[name] = down ? 1 : 0;
      combine();
    },
    /** Touch buttons: edge actions (camera, pause, reset, hud, map). */
    tap(name) {
      if (onAction) {
        onAction(name, true);
        onAction(name, false);
      }
    },
    // test hook: simulate a binding end-to-end (selftest t9)
    simulate(code, down) {
      (down ? onKeyDown : onKeyUp)({ code, preventDefault() {}, repeat: false });
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("gamepadconnected", onGamepadConnected);
    },
  };
}
