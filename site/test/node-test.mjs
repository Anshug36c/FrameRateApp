// Node unit tests for VALEMOOR's pure-JS world modules (no WebGL needed).
// Run: node site/test/node-test.mjs   (bootstraps node_modules/three → vendor)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, "..");
const repo = path.resolve(site, "..");

// Make the bare specifier "three" resolve to the vendored build.
const nmDir = path.join(repo, "node_modules");
const nmThree = path.join(nmDir, "three");
if (!fs.existsSync(nmThree)) {
  fs.mkdirSync(nmDir, { recursive: true });
  const target = path.relative(nmDir, path.join(site, "vendor", "three"));
  fs.symlinkSync(target, nmThree, "dir");
}

const THREE = await import("three");
const terrain = await import("../src/world/terrain.js");
const roads = await import("../src/world/roads.js");
const chunksMod = await import("../src/world/chunks.js");
const propsMod = await import("../src/world/props.js");

let pass = 0;
let fail = 0;
function ok(cond, label) {
  if (cond) {
    pass++;
    console.log("  PASS " + label);
  } else {
    fail++;
    console.log("  FAIL " + label);
  }
}

// deterministic pseudo-random points
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

console.log("\n[1] terrain");
terrain.initTerrain(20261224);
{
  const rng = lcg(7);
  let finite = 0, rangeOk = 0, normOk = 0;
  const N = 600;
  const v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const x = (rng() - 0.5) * 5800;
    const z = (rng() - 0.5) * 5800;
    const h = terrain.heightAt(x, z);
    if (Number.isFinite(h)) finite++;
    if (h > -60 && h < 420) rangeOk++;
    terrain.normalAt(x, z, v);
    if (Math.abs(v.length() - 1) < 1e-3 && Number.isFinite(v.y)) normOk++;
  }
  ok(finite === N, `heightAt finite at ${N}/${N} samples`);
  ok(rangeOk === N, `heights within [-60, 420] m (${rangeOk})`);
  ok(normOk === N, `normalAt unit length (${normOk})`);

  const h1 = terrain.heightHash();
  const h2 = terrain.heightHash();
  ok(h1 === h2, `heightHash stable (${h1})`);

  const a = terrain.buildHeightfield(20261224);
  const b = terrain.buildHeightfield(20261224);
  let same = a.length === b.length;
  for (let i = 0; same && i < a.length; i++) if (a[i] !== b[i]) same = false;
  ok(same, `buildHeightfield deterministic (${a.length} cells)`);
}

console.log("\n[2] roads");
let road;
{
  road = roads.buildRoads(20261224);
  ok(road.geometries.length === 7, "7 geometry layers (road/edges/dash/kerbs/shoulders)");
  ok(road.length > 4000 && road.length < 12000, `network length ${road.length.toFixed(0)} m`);

  let allFinite = true;
  let totalTris = 0;
  for (const g of road.geometries) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    if (!p || p.count === 0) { allFinite = false; continue; }
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) allFinite = false;
    for (let i = 0; i < n.array.length; i++) if (!Number.isFinite(n.array[i])) allFinite = false;
    const idx = g.getIndex();
    let maxIdx = 0;
    for (let i = 0; i < idx.count; i++) maxIdx = Math.max(maxIdx, idx.getX(i));
    if (maxIdx >= p.count) allFinite = false;
    totalTris += idx.count / 3;
  }
  ok(allFinite, "all road vertices/normals finite, indices in range");
  ok(totalTris < 80000, `road total triangles ${totalTris} < 80k`);

  // road surface normals must point up (winding check)
  const rp = road.geometries[0].getAttribute("position");
  const rn = road.geometries[0].getAttribute("normal");
  let up = 0;
  for (let i = 0; i < Math.min(rp.count, 500); i++) if (rn.getY(i) > 0.6) up++;
  ok(up > Math.min(rp.count, 500) * 0.9, `road normals up (${up} sampled)`);

  // centre dashes exist but are shorter than the solid edge lines
  const dashCount = road.geometries[3].getAttribute("position").count;
  const edgeCount = road.geometries[1].getAttribute("position").count;
  ok(dashCount > 0 && dashCount < edgeCount, `dashes ${dashCount} < edge ${edgeCount} verts`);

  // terrain blends to the road surface: heightAt on the centreline ≈ road y
  let maxDev = 0;
  const cl = road.centreline;
  for (let i = 0; i < cl.length; i += Math.max(1, Math.floor(cl.length / 30))) {
    const dev = Math.abs(terrain.heightAt(cl[i].x, cl[i].z) - cl[i].y);
    maxDev = Math.max(maxDev, dev);
  }
  ok(maxDev < 0.9, `centreline blend deviation ${maxDev.toFixed(3)} m < 0.9`);
}

console.log("\n[3] chunk streaming");
{
  const scene = new THREE.Scene();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const ch = chunksMod.createChunks({ scene, material: mat, tier: "low", seed: 1 });
  const maxLoaded = (2 * 3 + 1) ** 2 + 6;
  ok(ch.count() > 0 && ch.count() <= maxLoaded, `initial ring ${ch.count()} ≤ ${maxLoaded}`);
  ok(new Set(ch.keys()).size === ch.keys().length, "chunk keys unique");

  const geo = ch.getGeometry("0,0");
  ok(!!geo, "chunk 0,0 exists at origin");
  if (geo) {
    const n = geo.getAttribute("normal");
    let sum = 0;
    for (let i = 0; i < n.count; i++) sum += n.getY(i);
    ok(sum / n.count > 0.5, `terrain normals up (avg ${(sum / n.count).toFixed(2)})`);
  }

  // hop far away and drain the queue
  ch.update(2100, 2100, 1500);
  let iters = 0;
  while (ch.stats().queue > 0 && iters < 60) {
    ch.update(2100, 2100, 40);
    iters++;
  }
  ok(ch.stats().queue === 0, `queue drained after ${iters} budgets`);
  ok(ch.stats().loaded <= maxLoaded, `loaded ${ch.stats().loaded} ≤ ${maxLoaded}`);
  ok(new Set(ch.keys()).size === ch.keys().length, "keys still unique after hop");
}

console.log("\n[4] props");
{
  const scene = new THREE.Scene();
  const props = propsMod.createProps({ scene, tier: "low" });
  ok(props.counts.trees > 200, `trees ${props.counts.trees} > 200`);
  ok(props.counts.rocks > 50, `rocks ${props.counts.rocks} > 50`);
  let finite = true;
  for (const m of props.meshes) {
    const arr = m.instanceMatrix.array;
    for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) finite = false;
  }
  ok(finite, "instance matrices finite");
}

await (await import("./vehicle-section.mjs")).runVehicleSection({ ok, THREE, terrain, road });

await (await import("./m5-section.mjs")).runM5Section({ ok, THREE, road });

await (await import("./m7-section.mjs")).runM7Section({ ok });

console.log(`\n${fail === 0 ? "ALL PASS" : "FAILURES"}: ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
