// VALEMOOR entry point: boot sequence, scene wiring, camera, main loop.
// M1–M3 scope: renderer + sky/IBL + terrain streaming + road network + props.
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
import { runSelfTests } from "./core/selftest.js";

const BUILD = "m3.1";
const SEED = 20261224;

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

  // ---- camera rig (cinematic spline + free-fly) ---------------------------
  const storedMode = localStorage.getItem("valemoor.cam");
  const startMode = params.get("cam") ||
    (storedMode === "free" || storedMode === "cinematic" ? storedMode : "cinematic");
  const rig = createCameraRig({ roads, startMode });
  const camState = rig.camState;

  // ---- input --------------------------------------------------------------
  const input = createInput({
    canvas: document.getElementById("view"),
    onAction(action) {
      if (action === "camera") rig.toggleMode();
      if (action === "reset") {
        camState.t = 0.08;
        camState.speed = 16;
      }
      if (action === "hud") document.getElementById("hud")?.classList.toggle("hidden");
    },
  });

  // ---- diagnostics --------------------------------------------------------
  const diag = createDiag({ renderer, scene, tier, build: BUILD });
  diag.set("seed", getTerrainSeed());
  diag.set("flags", { cam: camState.mode, q: params.get("q") || "auto" });

  // ---- loop ---------------------------------------------------------------
  const alphaPos = new THREE.Vector3();
  let prevPos = camState.pos.clone();

  const _target = new THREE.Vector3();

  function update(dt) {
    input.update();
    rig.update(dt, input.consumeLook(), input.actions);
    chunks.update(camState.pos.x, camState.pos.z, 6); // ≤6 ms per frame
    sky.update();
    shadows.follow(camState.pos);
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
      x: camera.position.x, y: camera.position.y, z: camera.position.z,
      kmh: camState.kmh, gear: 0,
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

  // warm the world around the camera before the first frame
  stage("Compiling shaders…", 92);
  chunks.update(camState.pos.x, camState.pos.z, 1500);
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);

  stage("Ready", 100);
  document.getElementById("loading")?.classList.add("hidden");
  loop.start();

  // expose hooks for the self-test and console debugging
  window.__game = {
    BUILD, tier, scene, camera, renderer, loop, chunks, roads, props,
    sky, input, diag, camState,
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
      camState.pos.set(x, heightAt(x, z) + 30, z);
      prevPos.copy(camState.pos);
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
