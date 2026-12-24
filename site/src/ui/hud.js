// Driving HUD (M5): speed, gear, rpm bar, credits, autopilot badge and toasts.
// DOM is written only when a value changes, so per-frame calls stay cheap.
// Formatters are pure and exported for node tests.

export function fmtKmh(v) {
  return String(Math.max(0, Math.round(Number.isFinite(v) ? v : 0)));
}

export function fmtGear(g, reverse = false) {
  if (reverse) return "R";
  return Number.isFinite(g) ? String(Math.max(1, Math.min(6, Math.round(g)))) : "1";
}

export function fmtCredits(n) {
  const v = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
  return v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") + " cr";
}

/** rpm → 0..1 bar fill (800–11 000 rpm range from physics.js). */
export function rpmFrac(rpm) {
  if (!Number.isFinite(rpm)) return 0;
  return Math.max(0, Math.min(1, (rpm - 800) / 10200));
}

const MAX_TOASTS = 4;
const TOAST_MS = 2200;

export function createHud(doc = document) {
  const root = doc.createElement("div");
  root.id = "drive-hud";
  root.setAttribute("aria-live", "off");
  root.innerHTML =
    '<div class="speed"><span data-k="kmh">0</span><small>km/h</small></div>' +
    '<div class="row"><span class="gear" data-k="gear">1</span>' +
    '<div class="rpm"><i data-k="rpm"></i></div></div>' +
    '<div class="row meta"><span data-k="mode">drive</span>' +
    '<span data-k="cash">0 cr</span></div>';
  doc.body.appendChild(root);

  const toastRoot = doc.createElement("div");
  toastRoot.id = "toasts";
  toastRoot.setAttribute("role", "status");
  doc.body.appendChild(toastRoot);

  const el = {
    kmh: root.querySelector('[data-k="kmh"]'),
    gear: root.querySelector('[data-k="gear"]'),
    rpm: root.querySelector('[data-k="rpm"]'),
    mode: root.querySelector('[data-k="mode"]'),
    cash: root.querySelector('[data-k="cash"]'),
  };
  const last = {};
  function put(key, text) {
    if (last[key] === text) return;
    last[key] = text;
    el[key].textContent = text;
  }

  return {
    el: root,
    /** state: { kmh, gear, reverse, rpm, mode, credits } */
    update(s) {
      put("kmh", fmtKmh(s.kmh));
      put("gear", fmtGear(s.gear, s.reverse));
      const pct = Math.round(rpmFrac(s.rpm) * 100) + "%";
      if (last.rpm !== pct) {
        last.rpm = pct;
        el.rpm.style.width = pct;
      }
      put("mode", s.mode);
      put("cash", fmtCredits(s.credits));
    },
    toast(text, kind = "info") {
      const t = doc.createElement("div");
      t.className = "toast " + kind;
      t.textContent = text;
      toastRoot.appendChild(t);
      while (toastRoot.childElementCount > MAX_TOASTS) toastRoot.firstElementChild.remove();
      setTimeout(() => t.remove(), TOAST_MS);
    },
    setVisible(on) {
      root.classList.toggle("hidden", !on);
      toastRoot.classList.toggle("hidden", !on);
    },
  };
}
