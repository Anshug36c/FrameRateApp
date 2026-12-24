// Instanced vegetation and rocks (M3). All placement is seeded and slope/
// road aware. Two draw calls for trees, one for rocks.
import * as THREE from "three";
import { heightAt, normalAt } from "./terrain.js";

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTrunk() {
  const g = new THREE.CylinderGeometry(0.16, 0.26, 2.4, 5, 1);
  g.translate(0, 1.2, 0);
  return g;
}

function makeCanopy() {
  const g = new THREE.IcosahedronGeometry(1.7, 0);
  g.scale(1, 1.3, 1);
  g.translate(0, 3.5, 0);
  // flatten the bottom so it reads as a canopy, not a ball
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 2.4) p.setY(i, 2.4 + (y - 2.4) * 0.35);
  }
  g.computeVertexNormals();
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

export function createProps({ scene, tier }) {
  const rng = mulberry32(0xa11ce);
  const treeCap = tier === "low" ? 700 : tier === "mid" ? 1100 : 1500;
  const rockCap = tier === "low" ? 140 : 260;

  const trunkGeo = makeTrunk();
  const canopyGeo = makeCanopy();
  const rockGeo = makeRock();

  const trunkMat = new THREE.MeshStandardMaterial({ color: "#4a3a2c", roughness: 0.95, metalness: 0 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, metalness: 0, vertexColors: false });
  const rockMat = new THREE.MeshStandardMaterial({ color: "#8d8578", roughness: 0.92, metalness: 0 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCap);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCap);
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCap);
  trunks.castShadow = canopies.castShadow = rocks.castShadow = true;
  trunks.receiveShadow = canopies.receiveShadow = rocks.receiveShadow = true;
  trunks.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  canopies.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  rocks.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const col = new THREE.Color();

  let treeCount = 0;
  let rockCount = 0;
  const attempts = treeCap * 6;

  for (let i = 0; i < attempts && treeCount < treeCap; i++) {
    // sample within the playable disc
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 2400;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h > 120) continue; // treeline
    normalAt(x, z, nrm);
    if (nrm.y < 0.72) continue; // too steep
    // forest mask: clumps, not uniform scatter
    const mask = Math.sin(x * 0.0031) * Math.cos(z * 0.0027) + Math.sin((x + z) * 0.0013);
    if (mask < 0.15) continue;

    const s = 0.7 + rng() * 1.5;
    pos.set(x, h - 0.1, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
    scl.set(s, s * (0.85 + rng() * 0.5), s);
    m.compose(pos, q, scl);
    trunks.setMatrixAt(treeCount, m);
    canopies.setMatrixAt(treeCount, m);
    const tint = 0.82 + rng() * 0.36;
    col.setRGB(tint * (0.9 + rng() * 0.15), tint, tint * (0.72 + rng() * 0.2));
    canopies.setColorAt(treeCount, col);
    treeCount++;
  }

  for (let i = 0; i < rockCap * 5 && rockCount < rockCap; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 2700;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = heightAt(x, z);
    normalAt(x, z, nrm);
    const steep = nrm.y < 0.8;
    if (!steep && rng() < 0.75) continue; // mostly on slopes and high ground
    if (h < 4 && rng() < 0.6) continue;
    const s = 0.3 + rng() * rng() * 2.4;
    pos.set(x, h - s * 0.25, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
    scl.set(s, s * (0.6 + rng() * 0.8), s);
    m.compose(pos, q, scl);
    rocks.setMatrixAt(rockCount, m);
    rockCount++;
  }

  trunks.count = canopies.count = treeCount;
  rocks.count = rockCount;
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  rocks.instanceMatrix.needsUpdate = true;

  scene.add(trunks, canopies, rocks);

  return {
    counts: { trees: treeCount, rocks: rockCount },
    meshes: [trunks, canopies, rocks],
  };
}
