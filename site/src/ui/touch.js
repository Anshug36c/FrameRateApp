// On-screen touch controls (M5, P.7). Shown on coarse-pointer devices, or with
// ?touch=1 (?touch=0 forces them off). Hold buttons drive the virtual input
// channel until the finger lifts; tap buttons fire edge actions.
const HOLD = [
  { id: "steer-l", label: "◀", name: "steerLeft", cls: "t-steer-l" },
  { id: "steer-r", label: "▶", name: "steerRight", cls: "t-steer-r" },
  { id: "brake", label: "BRAKE", name: "brake", cls: "t-brake" },
  { id: "throttle", label: "GAS", name: "throttle", cls: "t-gas" },
  { id: "handbrake", label: "HAND", name: "handbrake", cls: "t-hb" },
  { id: "nitro", label: "NITRO", name: "nitro", cls: "t-nitro" },
];
const TAP = [
  { id: "camera", label: "CAM", name: "camera", cls: "t-cam" },
  { id: "menu", label: "MENU", name: "pause", cls: "t-menu" },
];

export function touchWanted(search, coarse) {
  if (/[?&]touch=0\b/.test(search)) return false;
  if (/[?&]touch=1\b/.test(search)) return true;
  return !!coarse;
}

export function createTouch({ doc = document, input, search = location.search }) {
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const root = doc.createElement("div");
  root.id = "touch";
  root.setAttribute("aria-label", "Touch controls");
  root.classList.toggle("hidden", !touchWanted(search, coarse));

  const mk = (b, hold) => {
    const el = doc.createElement("button");
    el.type = "button";
    el.className = "tbtn " + b.cls;
    el.textContent = b.label;
    el.dataset.id = b.id;
    if (hold) {
      const down = (e) => {
        e.preventDefault();
        el.classList.add("on");
        el.setPointerCapture?.(e.pointerId);
        input.setVirtual(b.name, true);
      };
      const up = (e) => {
        e.preventDefault();
        el.classList.remove("on");
        input.setVirtual(b.name, false);
      };
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
      el.addEventListener("lostpointercapture", up);
    } else {
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        input.tap(b.name);
      });
    }
    return el;
  };

  const left = doc.createElement("div");
  left.className = "tgroup left";
  const right = doc.createElement("div");
  right.className = "tgroup right";
  const top = doc.createElement("div");
  top.className = "tgroup top";
  HOLD.forEach((b) => (b.name.startsWith("steer") ? left : right).appendChild(mk(b, true)));
  TAP.forEach((b) => top.appendChild(mk(b, false)));
  root.append(left, right, top);
  doc.body.appendChild(root);

  const wanted = touchWanted(search, coarse);
  return {
    el: root,
    /** Hide while menus are open; never shows when touch isn't wanted. */
    setVisible(on) {
      root.classList.toggle("hidden", !(on && wanted));
    },
    get visible() {
      return !root.classList.contains("hidden");
    },
  };
}
