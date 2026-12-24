// VALEMOOR entry point: boot sequence, scene wiring, main loop.
// M5: traffic, HUD, menu/garage, economy, touch. M6: post FX (?fx=, lazy). M7: rotation, grade.
import * as THREE from "three";
import { createLoop } from "./core/loop.js";
import { createInput } from "./core/input.js";
import { createDiag } from "./core/diag.js";
import { createCameraRig } from "./core/camera.js";
import { createEconomy } from "./core/economy.js";
import { detectTier, createRenderer } from "./render/renderer.js";
import { createSky } from "./render/sky.js";
import { createShadows } from "./render/shadows.js";
import { initTerrain, heightAt, getTerrainSeed } from "./world/terrain.js";
import { createChunks } from "./world/chunks.js";
import { buildRoads } from "./world/roads.js";
import { createProps } from "./world/props.js";
import { addRoadMeshes } from "./world/roadmesh.js";
import { parseFx, createPost, FX, NEEDS_COMPOSER } from "./render/post.js";
import { createOrient } from "./ui/orient.js";
import { createDriver } from "./game/driver.js";
import { createTraffic } from "./vehicle/traffic.js";
import { createSound } from "./game/sound.js";
import { createHud } from "./ui/hud.js";
import { reportTraffic } from "./game/events.js";
import { createMenu } from "./ui/menu.js";
import { createTouch } from "./ui/touch.js";
import { runSelfTests } from "./core/selftest.js";

const BUILD = "m7.0";
const SEED = 20261224;
const TRAFFIC_BY_TIER = { high: 10, mid: 7, low: 4 };

const stageEl = document.getElementById("load-stage");
const barEl = document.getElementById("load-bar");
const fatalEl = document.getElementById("fatal");
const fatalMsg = document.getElementById("fatal-msg");

function stage(text, pct) {
  if (stageEl) stageEl.textContent = text;
  if (barEl) barEl.style.width = pct + "%";
}

function fatal(err) {
  console.error(err);
  if (fatalEl) {
    fatalEl.classList.remove("hidden");
    fatalMsg.textContent = String(err && err.message ? err.message : err);
  }
  document.getElementById("loading")?.classList.add("hidden");
}

window.addEventListener("error", (e) => fatal(e.error || e.message));
window.addEventListener("unhandledrejection", (e) => fatal(e.reason));

async function boot() {
  const params = new URLSearchParams(location.search);
  stage("Checking WebGL 2…", 6);
  const probe = document.createElement("canvas");
  if (!probe.getContext("webgl2")) {
    fatal(new Error("WebGL 2 is not available in this browser."));
    return;
  }

  const tier = detectTier();
  stage(`Renderer [${tier}]…`, 14);
  const { renderer } = createRenderer(document.getElementById("view"), tier);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xcbb995, 0.00135); // sun-tinted distance haze

  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 5200);
  camera.position.set(0, 60, 260);

  stage("Baking sky lighting…", 26);
  const sky = createSky(renderer, scene);

  // lights: hemisphere fill + the sun (shadow-casting)
  const hemi = new THREE.HemisphereLight(0x9dbbe0, 0x50603c, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd9a0, 3.1);
  sun.position.copy(sky.sunDir).multiplyScalar(420);
  scene.add(sun, sun.target);
  const shadows = createShadows(sun, sky.sunDir, tier);

  stage("Building terrain…", 40);
  initTerrain(SEED);

  stage("Laying roads…", 55);
  const roads = buildRoads(SEED);

  stage("Growing forests…", 68);
  const props = createProps({ scene, tier });

  stage("Streaming world…", 80);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.96, metalness: 0, envMapIntensity: 0.35,
  });
  const chunks = createChunks({ scene, material: terrainMat, tier, seed: SEED });

  const fxBits = parseFx(location.search, tier);
  addRoadMeshes(scene, roads, { wet: !!(fxBits & FX.WET) });

  // ---- economy, player car, traffic (M4–M5) -------------------------------
  stage("Assembling vehicle…", 74);
  const economy = createEconomy();
  const driver = createDriver({
    scene, roads, heightAt, economy,
    autoOn: params.get("auto") !== "0" && !window.__SELFTEST__,
    profileId: economy.selected,
  });
  const trafficCount = params.get("traffic") === "0" ? 0 : TRAFFIC_BY_TIER[tier] || 4;
  const traffic = createTraffic({
    scene, centreline: roads.centreline, count: trafficCount, seed: SEED, start: driver.spawn,
  });

  // ---- camera rig (chase + free-fly) -------------------------------------
  const storedMode = localStorage.getItem("valemoor.cam");
  const startMode = window.__SELFTEST__ ? "drive" : params.get("cam") ||
    (storedMode === "free" || storedMode === "drive" || storedMode === "cinematic"
      ? storedMode : "drive");
  const rig = createCameraRig({ camera, startMode });
  const camState = rig.camState;
  createOrient({ onChange: (w, h) => rig.setAspect(w / h) }); // rotation: aspect + FOV fit

  // ---- UI: HUD, pause menu/garage, touch ----------------------------------
  const hud = createHud();
  let driveHudOn = true;
  hud.setVisible(true);

  // ---- input --------------------------------------------------------------
  const input = createInput({
    canvas: document.getElementById("view"),
    // edge actions fire on press (true) and release (false); act on press only
    onAction(action, down) {
      if (!down) return;
      if (action === "camera") rig.toggleMode();
      if (action === "reset") {
        driver.reset(() => rig.reSnap());
        hud.toast("Respawned on the road", "info");
      }
      if (action === "hud") {
        driveHudOn = !driveHudOn;
        hud.setVisible(driveHudOn);
        document.getElementById("hud")?.classList.toggle("hidden", !driveHudOn);
      }
      if (action === "pause") menu.escape();
    },
  });

  const sound = createSound({ enabled: params.get("audio") !== "0" });
  const menu = createMenu({
    economy, driver,
    options: () => ({
      camMode: camState.mode,
      autopilot: driver.autopilotEnabled,
      audio: sound.on,
      onCamera: () => rig.toggleMode(),
      onAutopilot: () => driver.setAutopilot(!driver.autopilotEnabled),
      onAudio: () => sound.set(!sound.on),
    }),
  });
  const touch = createTouch({ input });

  // ---- diagnostics --------------------------------------------------------
  const diag = createDiag({ renderer, scene, tier, build: BUILD });
  diag.set("seed", getTerrainSeed());
  diag.set("vehicles", 1 + traffic.count);
  diag.set("flags", {
    cam: camState.mode, q: params.get("q") || "auto", fx: fxBits,
    auto: params.get("auto") !== "0" ? "on" : "off",
  });

  // ---- loop ---------------------------------------------------------------
  const alphaPos = new THREE.Vector3();
  let prevPos = camState.pos.clone();
  const _target = new THREE.Vector3();
  const _carPos = new THREE.Vector3();
  let saveTimer = 0;
  let tFrame = performance.now();

  function update(dt) {
    input.update();
    const look = input.consumeLook();
    const a = input.actions;
    const paused = menu.isOpen;
    sound.setPaused(paused);
    touch.setVisible(!paused);
    if (paused) {
      rig.update(0, look, a, driver.car); // keeps camera responsive while paused
      return;
    }

    const human = a.throttle > 0 || a.brake > 0 || a.steer !== 0 || a.handbrake > 0;
    const drive = driver.step(dt, a, human, camState.mode);
    const car = driver.car;
    const humanDriving = human && camState.mode === "drive";

    reportTraffic(traffic.update(dt, car, humanDriving), humanDriving, economy, hud);

    rig.update(dt, look, a, car);
    chunks.update(car.x, car.z, 6); // ≤6 ms per frame
    sky.update();
    _carPos.set(car.x, car.y, car.z);
    shadows.follow(_carPos);
    sound.engine.update(car.rpm, drive.throttle, car.speed, car.slip, driver.profile.cylinders);

    saveTimer += dt;
    if (saveTimer > 3) {
      saveTimer = 0;
      economy.save();
    }
    if (driveHudOn) {
      hud.update({
        kmh: car.kmh, gear: car.gear, reverse: car.speed < -0.5, rpm: car.rpm,
        mode: driver.autopilot ? "autopilot" : camState.mode === "drive" ? "drive" : "free-fly",
        credits: economy.credits,
      });
    }
  }

  function render(alpha) {
    // critically-damped style smoothing between fixed updates
    alphaPos.copy(prevPos).lerp(camState.pos, alpha);
    camera.position.copy(alphaPos);
    _target.copy(camState.look);
    camera.lookAt(_target);
    prevPos.copy(camState.pos);

    diag.frame(performance.now() - tFrame);
    tFrame = performance.now();
    post ? post.render() : renderer.render(scene, camera);
    diag.set("chunks", chunks.stats());
    const car = driver.car;
    diag.set("player", { x: car.x, y: car.y, z: car.z, kmh: car.kmh, gear: car.gear });
  }

  let post = null; // composer, attached after the first frame
  const loop = createLoop({
    fixedStep: 1 / 60,
    update,
    render,
    onError: (err) => {
      diag.reportError(err);
      fatal(err);
    },
  });

  // warm the world around the car before the first frame
  stage("Compiling shaders…", 92);
  chunks.update(driver.car.x, driver.car.z, 1500);
  rig.reSnap();
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);

  stage("Ready", 100);
  document.getElementById("loading")?.classList.add("hidden");
  loop.start();
  if (fxBits & NEEDS_COMPOSER) {
    createPost({ renderer, scene, camera, tier, bits: fxBits })
      .then((p) => { post = p; diag.set("fx", { bits: fxBits, ...p.info }); }, (err) => console.warn("post FX unavailable:", err));
  }

  // expose hooks for the self-test and console debugging
  window.__game = {
    BUILD, tier, scene, camera, renderer, loop, chunks, roads, props,
    sky, input, diag, camState, sound, economy, traffic, hud, menu, touch, fxBits,
    get post() { return post; },
    get driver() { return driver; },
    get car() { return driver.car; },
    get assembly() { return driver.assembly; },
    get profile() { return driver.profile; },
    get attract() { return driver.attract; },
    spawn: driver.spawn,
    step(n) {
      for (let i = 0; i < n; i++) {
        update(1 / 60);
        render(1);
      }
    },
    tick(n) {
      for (let i = 0; i < n; i++) update(1 / 60);
    },
    teleport(x, z) {
      driver.placeAt(x, z);
      camState.pos.set(x, heightAt(x, z) + 30, z);
      prevPos.copy(camState.pos);
      rig.reSnap();
      chunks.update(x, z, 1500);
    },
  };

  if (window.__SELFTEST__) {
    const report = await runSelfTests(window.__game);
    const out = document.getElementById("out");
    if (out) out.textContent = JSON.stringify(report, null, 2);
    document.title = (report.pass ? "PASS" : "FAIL") + " — selftest";
    window.__SELFTEST_RESULT__ = report;
  }
}

boot().catch(fatal);
