// Sound routing (M5): engine audio on/off, muted while the menu is open, and
// started on the first user gesture (browser autoplay policy).
import { createEngineAudio } from "../audio/engine.js";

export function createSound({ enabled }) {
  const engine = createEngineAudio({ enabled });
  let on = !!enabled;
  let paused = false;
  const apply = () => engine.setEnabled(on && !paused);
  const start = () => {
    engine.start();
    window.removeEventListener("pointerdown", start);
    window.removeEventListener("keydown", start);
  };
  window.addEventListener("pointerdown", start);
  window.addEventListener("keydown", start);
  return {
    engine,
    get on() { return on; },
    set(v) { on = !!v; apply(); },
    setPaused(p) { paused = !!p; apply(); },
  };
}
