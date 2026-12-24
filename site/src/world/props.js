// Instanced vegetation and rocks (M3, M8). Three tree species and shrubs placed
// by altitude, slope and a clumped forest mask, with the road verge kept clear.
// Draw calls: broadleaf trunk + canopy, conifer trunk + cones, shrubs, rocks.
import * as THREE from "three";
import { heightAt, normalAt, roadInfluenceAt } from "./terrain.js";

const VERGE = 0.2; // road influence above this keeps vegetation out (~12 m from centreline)
const UP = new THREE.Vector3(0, 1, 0);

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Concatenate non-indexed copies of several geometries into one buffer.
function mergeGeos(parts) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const n = flat.reduce((s, g) => s + g.getAttribute("position").count, 0);
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of flat) {
    const p = g.getAttribute("position").array;
    const q = g.getAttribute("normal").array;
    pos.set(p, o);
    nor.set(q, o);
    o += p.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return out;
}

function makeTrunk(height = 2.4, rTop = 0.16, rBot = 0.26) {
  const g = new THREE.CylinderGeometry(rTop, rBot, height, 5, 1);
  g.translate(0, height / 2, 0);
  return g;
}

function makeCanopy() { // broadleaf: flattened icosahedron, flat underside
  const g = new THREE.IcosahedronGeometry(1.7, 0);
  g.scale(1, 1.3, 1);
  g.translate(0, 3.5, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 2.4) p.setY(i, 2.4 + (y - 2.4) * 0.35);
  }
  g.computeVertexNormals();
  return g;
}

function makeConifer() { // three stacked cones, merged into one geometry
  const tiers = [[1.6, 2.6, 2.4], [1.2, 2.2, 3.9], [0.75, 1.7, 5.2]];
  return mergeGeos(tiers.map(([r, h, y]) => {
    const c = new THREE.ConeGeometry(r, h, 7, 1);
    c.translate(0, y, 0);
    return c;
  }));
}

function makeShrub() {
  const g = new THREE.IcosahedronGeometry(0.9, 0);
  g.scale(1.1, 0.7, 1.1);
  g.translate(0, 0.55, 0);
  return g;
}

function makeRock() {
  const g = new THREE.DodecahedronGeometry(1, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 0.82 + 0.36 * Math.abs(Math.sin(x * 3.1 + y * 2.3 + z * 1.7));
    p.setXYZ(i, x * n, y * n * 0.7, z * n);
  }
  g.computeVertexNormals();
  return g;
}

function instanced(geo, mat, cap, shadow) {
  const m = new THREE.InstancedMesh(geo, mat, cap);
  m.castShadow = m.receiveShadow = shadow;
  m.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  return m;
}

export function createProps({ scene, tier }) {
  const rng = mulberry32(0xa11ce);
  const caps = {
    broad: tier === "low" ? 300 : tier === "mid" ? 450 : 600,
    conifer: tier === "low" ? 250 : tier === "mid" ? 380 : 520,
    shrub: tier === "low" ? 500 : tier === "mid" ? 800 : 1100,
    rock: tier === "low" ? 140 : 260,
  };

  const trunkGeo = makeTrunk();
  const coniferTrunkGeo = makeTrunk(2.0, 0.12, 0.2);
  const canopyGeo = makeCanopy();
  const coniferGeo = makeConifer();
  const shrubGeo = makeShrub();
  const rockGeo = makeRock();

  const barkMat = new THREE.MeshStandardMaterial({ color: "#4a3a2c", roughness: 0.95, metalness: 0 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, metalness: 0 });
  const coniferMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, metalness: 0 });
  const rockMat = new THREE.MeshStandardMaterial({ color: "#8d8578", roughness: 0.92, metalness: 0 });

  const broadTrunks = instanced(trunkGeo, barkMat, caps.broad, true);
  const broadCanopies = instanced(canopyGeo, canopyMat, caps.broad, true);
  const coniferTrunks = instanced(coniferTrunkGeo, barkMat, caps.conifer, true);
  const coniferCones = instanced(coniferGeo, coniferMat, caps.conifer, true);
  const shrubs = instanced(shrubGeo, shrubMat, caps.shrub, false);
  const rocks = instanced(rockGeo, rockMat, caps.rock, true);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const col = new THREE.Color();
  const n = { broad: 0, conifer: 0, shrub: 0, rock: 0 };

  // Shared placement rules. `sample` picks a candidate; `accept` returns false to skip.
  function place(kind, attempts, radius, accept, put) {
    for (let i = 0; i < attempts && n[kind] < caps[kind]; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * radius;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = heightAt(x, z);
      normalAt(x, z, nrm);
      if (roadInfluenceAt(x, z) > VERGE) continue;
      if (!accept(x, z, h)) continue;
      put(x, h, z, n[kind]++);
    }
  }

  // forest mask: clumps, not uniform scatter (shared by the two tree species)
  const forest = (x, z) => Math.sin(x * 0.0031) * Math.cos(z * 0.0027) + Math.sin((x + z) * 0.0013);

  place("broad", caps.broad * 6, 2400, (x, z, h) => {
    if (h > 70 || nrm.y < 0.72) return false;
    return forest(x, z) > 0.15;
  }, (x, h, z, i) => {
    const s = 0.7 + rng() * 1.5;
    pos.set(x, h - 0.1, z);
    q.setFromAxisAngle(UP, rng() * Math.PI * 2);
    scl.set(s, s * (0.85 + rng() * 0.5), s);
    m.compose(pos, q, scl);
    broadTrunks.setMatrixAt(i, m);
    broadCanopies.setMatrixAt(i, m);
    const tint = 0.82 + rng() * 0.36;
    col.setRGB(tint * (0.9 + rng() * 0.15), tint, tint * (0.72 + rng() * 0.2));
    broadCanopies.setColorAt(i, col);
  });

  place("conifer", caps.conifer * 6, 2500, (x, z, h) => {
    if (h < 35 || h > 130 || nrm.y < 0.6) return false;
    return forest(x + 900, z - 500) > -0.1; // its own clump field, mostly on the high ground
  }, (x, h, z, i) => {
    const s = 0.9 + rng() * 1.1;
    pos.set(x, h - 0.1, z);
    q.setFromAxisAngle(UP, rng() * Math.PI * 2);
    scl.set(s, s * (0.95 + rng() * 0.4), s);
    m.compose(pos, q, scl);
    coniferTrunks.setMatrixAt(i, m);
    coniferCones.setMatrixAt(i, m);
    const g = 0.5 + rng() * 0.3; // dark green to blue-green
    col.setRGB(g * 0.55, g * 0.9, g * 0.8);
    coniferCones.setColorAt(i, col);
  });

  place("shrub", caps.shrub * 4, 2600, (x, z, h) => {
    if (h > 95 || nrm.y < 0.6) return false;
    return rng() < 0.55; // thin scatter across the whole valley
  }, (x, h, z, i) => {
    const s = 0.5 + rng() * 0.9;
    pos.set(x, h - 0.05, z);
    q.setFromAxisAngle(UP, rng() * Math.PI * 2);
    scl.set(s, s * (0.8 + rng() * 0.5), s);
    m.compose(pos, q, scl);
    shrubs.setMatrixAt(i, m);
    const tint = 0.8 + rng() * 0.4;
    col.setRGB(tint * (0.85 + rng() * 0.2), tint, tint * (0.6 + rng() * 0.2));
    shrubs.setColorAt(i, col);
  });

  place("rock", caps.rock * 5, 2700, (x, z, h) => {
    const steep = nrm.y < 0.8;
    if (!steep && rng() < 0.75) return false; // mostly on slopes and high ground
    return !(h < 4 && rng() < 0.6);
  }, (x, h, z, i) => {
    const s = 0.3 + rng() * rng() * 2.4;
    pos.set(x, h - s * 0.25, z);
    q.setFromAxisAngle(UP, rng() * Math.PI * 2);
    scl.set(s, s * (0.6 + rng() * 0.8), s);
    m.compose(pos, q, scl);
    rocks.setMatrixAt(i, m);
  });

  const all = [broadTrunks, broadCanopies, coniferTrunks, coniferCones, shrubs, rocks];
  const counts = { broad: n.broad, conifer: n.conifer, shrub: n.shrub, rock: n.rock };
  broadTrunks.count = broadCanopies.count = n.broad;
  coniferTrunks.count = coniferCones.count = n.conifer;
  shrubs.count = n.shrub;
  rocks.count = n.rock;
  for (const mesh of all) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  scene.add(...all);

  return {
    counts: { trees: n.broad + n.conifer, rocks: n.rock, ...counts },
    meshes: all,
  };
}
