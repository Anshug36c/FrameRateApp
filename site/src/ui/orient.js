// Rotation handling (M7): tracks orientation on resize, orientationchange and
// screen.orientation, sets <html data-orient>, and shows a rotate prompt on
// touch devices held upright. Calls onChange(w, h) after every change.
import { orientationOf, shouldShowRotate } from "../core/screen.js";

export function createOrient({ doc = document, win = window, onChange }) {
  const coarse = typeof win.matchMedia === "function" && win.matchMedia("(pointer: coarse)").matches;
  const rotate = doc.getElementById("rotate");
  let dismissed = false;

  function sync() {
    const w = win.innerWidth, h = win.innerHeight;
    const kind = orientationOf(w, h);
    doc.documentElement.dataset.orient = kind;
    rotate?.classList.toggle("show", shouldShowRotate({ portrait: kind === "portrait", coarse, dismissed }));
    onChange?.(w, h);
  }

  // iOS reports the new size a moment after orientationchange, so re-sync late too.
  const late = () => setTimeout(sync, 150);
  win.addEventListener("resize", sync);
  win.addEventListener("orientationchange", late);
  win.screen?.orientation?.addEventListener?.("change", late);
  rotate?.addEventListener("click", () => {
    dismissed = true;
    rotate.classList.remove("show");
  });
  sync();
  return { sync, dismiss: () => { dismissed = true; sync(); } };
}
