// VALEMOOR entry point: boot sequence, scene wiring, camera, main loop.
// M4 scope: + vehicle (procedural body, 240 Hz physics, chase cam, audio).
import * as THREE from "three";
import { createLoop } from "./core/loop.js";
import { createInput } from "./core/input.js";
import { createDiag } from "./core/diag.js";
import { createCameraRig } from "./core/camera.js";
import { detectTier, createRenderer } from "./render/renderer.js";
import { createSky } from "./render/sky.js";
import { createShadows } from "./render/shadows.js";
import { initTerrain, heightAt, getTerrainSeed } from "./world/terrain.js";
import { createChunks } from "./world/chunks.js";
import { buildRoads } from "./world/roads.js";
import { createProps } from "./world/props.js";
import { createCar, stepCar, alignCar, resetCar } from "./vehicle/physics.js";
import { buildCar, syncCarMesh } from "./vehicle/body.js";
import { DEFAULT_CAR } from "./vehicle/fleet.js";
import { createAttract } from "./vehicle/attract.js";
import { createEngineAudio } from "./audio/engine.js";
import { runSelfTests } from "./core/selftest.js";

const BUILD = "m4.1";
const SEED = 20261224;
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0 };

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

  // road meshes
  const roadMat = new THREE.MeshStandardMaterial({
    color: "#2e3134", roughness: 0.72, metalness: 0.02, envMapIntensity: 0.7,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const markMat = new THREE.MeshStandardMaterial({
    color: "#e8e4d8", roughness: 0.6, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const kerbMat = new THREE.MeshStandardMaterial({
    color: "#9a958a", roughness: 0.9, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const roadMeshes = [];
  const names = ["road", "edgeL", "edgeR", "dash", "kerbR", "kerbL"];
  roads.geometries.forEach((g, i) => {
    const mat = i === 0 ? roadMat : i === 4 || i === 5 ? kerbMat : markMat;
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false; // ground-level geometry never casts
    mesh.name = names[i];
    scene.add(mesh);
    roadMeshes.push(mesh);
  });

  // ---- vehicle (M4) -------------------------------------------------------
  stage("Assembling vehicle…", 74);
  const profile = DEFAULT_CAR;
  const assembly = buildCar(profile);
  scene.add(assembly.group);
  const spawnT = 0.08;
  const sp = roads.curve.getPointAt(spawnT);
  const sp2 = roads.curve.getPointAt((spawnT + 0.01) % 1);
  const spawn = { x: sp.x, z: sp.z, h: Math.atan2(sp2.z - sp.z, sp2.x - sp.x) };
  const car = createCar(profile, spawn.x, spawn.z, spawn.h);
  alignCar(car, heightAt);
  syncCarMesh(car, assembly);
  const attract = createAttract(roads.centreline);

  // ---- camera rig (chase + free-fly) -------------------------------------
  const storedMode = localStorage.getItem("valemoor.cam");
  const startMode = window.__SELFTEST__ ? "drive" : params.get("cam") ||
    (storedMode === "free" || storedMode === "drive" || storedMode === "cinematic"
      ? storedMode : "drive");
  const rig = createCameraRig({ camera, startMode });
  const camState = rig.camState;

  // ---- input --------------------------------------------------------------
  const input = createInput({
    canvas: document.getElementById("view"),
    onAction(action) {
      if (action === "camera") rig.toggleMode();
      if (action === "reset") {
        resetCar(car, spawn.x, spawn.z, spawn.h);
        alignCar(car, heightAt);
        rig.reSnap();
      }
      if (action === "hud") document.getElementById("hud")?.classList.toggle("hidden");
    },
  });

  // ---- audio (starts on first gesture — autoplay policy) ------------------
  const audio = createEngineAudio({ enabled: params.get("audio") !== "0" });
  const startAudio = () => {
    audio.start();
    window.removeEventListener("pointerdown", startAudio);
    window.removeEventListener("keydown", startAudio);
  };
  window.addEventListener("pointerdown", startAudio);
  window.addEventListener("keydown", startAudio);

  // ---- diagnostics --------------------------------------------------------
  const diag = createDiag({ renderer, scene, tier, build: BUILD });
  diag.set("seed", getTerrainSeed());
  diag.set("vehicles", 1);
  diag.set("flags", {
    cam: camState.mode, q: params.get("q") || "auto",
    auto: params.get("auto") !== "0" ? "on" : "off",
  });

  // ---- loop ---------------------------------------------------------------
  const alphaPos = new THREE.Vector3();
  let prevPos = camState.pos.clone();

  const _target = new THREE.Vector3();
  const _carPos = new THREE.Vector3();
  const autoOn = params.get("auto") !== "0";

  function update(dt) {
    input.update();
    const look = input.consumeLook();
    const a = input.actions;
    const human = a.throttle > 0 || a.brake > 0 || a.steer !== 0 || a.handbrake > 0;

    let drive = a;
    if (camState.mode === "drive") {
      attract.noteInput(human, dt);
      if (autoOn && !human && attract.idle > 4) {
        drive = attract.compute(car);
        if (drive.lost) { // wandered off the network: respawn on the centreline
          const p = attract.poseAt();
          resetCar(car, p.x, p.z, p.h);
          drive = IDLE;
        }
      }
      stepCar(car, drive, dt);
    } else {
      stepCar(car, IDLE, dt); // parked while free-flying
    }
    alignCar(car, heightAt);
    syncCarMesh(car, assembly);

    rig.update(dt, look, a, car);
    chunks.update(car.x, car.z, 6); // ≤6 ms per frame
    sky.update();
    _carPos.set(car.x, car.y, car.z);
    shadows.follow(_carPos);
    audio.update(car.rpm, drive.throttle, car.speed, car.slip, profile.cylinders);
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
    renderer.render(scene, camera);
    diag.set("chunks", chunks.stats());
    diag.set("player", {
      x: car.x, y: car.y, z: car.z,
      kmh: car.kmh, gear: car.gear,
    });
  }

  let tFrame = performance.now();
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
  chunks.update(car.x, car.z, 1500);
  rig.reSnap();
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);

  stage("Ready", 100);
  document.getElementById("loading")?.classList.add("hidden");
  loop.start();

  // expose hooks for the self-test and console debugging
  window.__game = {
    BUILD, tier, scene, camera, renderer, loop, chunks, roads, props,
    sky, input, diag, camState, car, assembly, attract, audio, profile,
    spawn,
    phys: { createCar, stepCar, resetCar, alignCar },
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
      resetCar(car, x, z, car.heading);
      alignCar(car, heightAt);
      syncCarMesh(car, assembly);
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
