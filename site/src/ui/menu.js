// Pause menu + garage (M5). Esc toggles. While open the simulation is paused
// (main loop checks isOpen) and engine audio is muted. Built as DOM so the
// selftest can drive it like a user would.
import { FLEET } from "../vehicle/fleet.js";
import { priceOf } from "../core/economy.js";
import { fmtCredits } from "./hud.js";

const CLS_LABEL = { super: "Supercar", gt: "GT", muscle: "Muscle", truck: "Pickup", van: "Van", suv: "SUV" };

export function createMenu({ doc = document, economy, driver, options }) {
  const root = doc.createElement("div");
  root.id = "menu";
  root.className = "overlay hidden";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "menu-title");
  root.innerHTML =
    '<div class="panel">' +
    '<h2 id="menu-title">Paused</h2>' +
    '<div class="menu-main">' +
    '<button type="button" data-act="resume">Resume <kbd>Esc</kbd></button>' +
    '<button type="button" data-act="garage">Garage</button>' +
    '<button type="button" data-act="camera"></button>' +
    '<button type="button" data-act="autopilot"></button>' +
    '<button type="button" data-act="audio"></button>' +
    '</div>' +
    '<div class="garage hidden"><div class="garage-head"><h3>Garage</h3>' +
    '<button type="button" data-act="back">Back</button></div>' +
    '<p class="wallet" data-k="wallet"></p><div class="cars"></div>' +
    '<p class="status" data-k="status" role="status"></p></div>' +
    '</div>';
  doc.body.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const garage = q(".garage");
  const mainBtns = q(".menu-main");
  const carsEl = q(".cars");
  const walletEl = q('[data-k="wallet"]');
  const statusEl = q('[data-k="status"]');
  let open = false;
  let lastFocus = null;

  function setStatus(msg) {
    statusEl.textContent = msg;
  }

  function labelToggles() {
    const o = options();
    q('[data-act="camera"]').textContent = "Camera: " + (o.camMode === "drive" ? "chase" : "free-fly") + " (C)";
    q('[data-act="autopilot"]').textContent = "Autopilot: " + (o.autopilot ? "on" : "off");
    q('[data-act="audio"]').textContent = "Engine sound: " + (o.audio ? "on" : "off");
  }

  function renderGarage() {
    walletEl.textContent = "Credits: " + fmtCredits(economy.credits);
    carsEl.innerHTML = "";
    for (const p of FLEET) {
      const owned = economy.owns(p.id);
      const selected = economy.selected === p.id;
      const price = priceOf(p);
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "car" + (selected ? " selected" : "");
      b.dataset.id = p.id;
      const state = selected ? "Selected" : owned ? "Owned" : fmtCredits(price);
      b.innerHTML = '<span class="car-name"></span><span class="car-meta"></span>';
      b.querySelector(".car-name").textContent = p.name;
      b.querySelector(".car-meta").textContent = (CLS_LABEL[p.cls] || p.cls) + " · " + state;
      if (!owned && economy.credits < price) b.classList.add("locked");
      carsEl.appendChild(b);
    }
  }

  function showMain() {
    garage.classList.add("hidden");
    mainBtns.classList.remove("hidden");
    labelToggles();
    setStatus("");
    q('[data-act="resume"]').focus();
  }

  function showGarage() {
    mainBtns.classList.add("hidden");
    garage.classList.remove("hidden");
    renderGarage();
    setStatus("");
    carsEl.querySelector(".selected, .car")?.focus();
  }

  function pickCar(id) {
    const p = FLEET.find((f) => f.id === id);
    if (!p) return;
    if (!economy.owns(id)) {
      const r = economy.buy(p);
      if (!r.ok) {
        setStatus(r.reason === "owned" ? "Already owned." : "Not enough credits — need " + r.reason.replace("need ", "") + ".");
        return;
      }
      setStatus("Bought " + p.name + ".");
    }
    economy.select(id);
    driver.setProfile(id);
    renderGarage();
    setStatus(p.name + " is now your car.");
  }

  root.addEventListener("click", (e) => {
    const carBtn = e.target.closest?.(".car");
    if (carBtn) return pickCar(carBtn.dataset.id);
    const act = e.target.closest?.("[data-act]")?.dataset.act;
    if (!act) return;
    if (act === "resume") return api.close();
    if (act === "garage") return showGarage();
    if (act === "back") return showMain();
    if (act === "camera") options().onCamera();
    if (act === "autopilot") options().onAutopilot();
    if (act === "audio") options().onAudio();
    labelToggles();
  });

  const api = {
    el: root,
    get isOpen() { return open; },
    open() {
      if (open) return;
      open = true;
      lastFocus = doc.activeElement;
      root.classList.remove("hidden");
      showMain();
    },
    close() {
      if (!open) return;
      open = false;
      root.classList.add("hidden");
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    },
    toggle() {
      if (open) api.close();
      else api.open();
    },
    /** Esc: back out of the garage first, otherwise toggle the menu. */
    escape() {
      if (open && !garage.classList.contains("hidden")) showMain();
      else api.toggle();
    },
    /** Test hook: open the garage view directly. */
    _garage: showGarage,
    _pick: pickCar,
  };
  return api;
}
