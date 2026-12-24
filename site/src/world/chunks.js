// 200 m terrain chunks with distance LOD, built on the main thread under a
// per-frame time budget (M2). Deterministic: a chunk's geometry depends only
// on its integer coordinates. No chunk is ever built twice (selftest t6).
import * as THREE from "three";
import { heightAt, colorAt, normalAt } from "./terrain.js";

export const CHUNK = 200;

const LEVELS = [
  { maxDist: 260, seg: 40 },
  { maxDist: 540, seg: 20 },
  { maxDist: Infinity, seg: 10 },
];

function levelFor(d) {
  for (let i = 0; i < LEVELS.length; i++) if (d < LEVELS[i].maxDist) return i;
  return LEVELS.length - 1;
}

function buildGeometry(cx, cz, seg) {
  const x0 = cx * CHUNK - 3000;
  const z0 = cz * CHUNK - 3000;
  const n = seg + 1;
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const nor = new Float32Array(n * n * 3);
  const idx = new Uint32Array(seg * seg * 6);
  const step = CHUNK / seg;
  const c = new THREE.Color();
  const nv = new THREE.Vector3();

  let p = 0;
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = x0 + ix * step;
      const z = z0 + iz * step;
      const y = heightAt(x, z);
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
      normalAt(x, z, nv);
      nor[p] = nv.x; nor[p + 1] = nv.y; nor[p + 2] = nv.z;
      colorAt(y, nv.y, x, z, c);
      col[p] = c.r; col[p + 1] = c.g; col[p + 2] = c.b;
      p += 3;
    }
  }
  let q = 0;
  for (let iz = 0; iz < seg; iz++) {
    for (let ix = 0; ix < seg; ix++) {
      const a = iz * n + ix;
      const b = a + n;
      idx[q++] = a; idx[q++] = b; idx[q++] = a + 1;
      idx[q++] = a + 1; idx[q++] = b; idx[q++] = b + 1;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

export function createChunks({ scene, material, tier, seed }) {
  const radius = tier === "high" ? 4 : 3;
  const maxLoaded = (2 * radius + 1) ** 2 + 6;
  const chunks = new Map(); // key "cx,cz" → { mesh, level }
  const queue = [];
  const queued = new Set();
  let generated = 0;
  const center = { x: 0, z: 0 };
  let stats = { loaded: 0, generated: 0, queue: 0 };

  const key = (cx, cz) => cx + "," + cz;

  function needed(cx, cz) {
    const dx = cx - center.x;
    const dz = cz - center.z;
    const d = Math.hypot(dx, dz) * CHUNK;
    return d <= radius * CHUNK + CHUNK ? levelFor(d) : -1;
  }

  function refreshQueue() {
    queue.length = 0;
    queued.clear();
    for (let cz = center.z - radius; cz <= center.z + radius; cz++) {
      for (let cx = center.x - radius; cx <= center.x + radius; cx++) {
        const lv = needed(cx, cz);
        if (lv < 0) continue;
        const k = key(cx, cz);
        const have = chunks.get(k);
        if (have && have.level === lv) continue;
        if (!have && queued.has(k)) continue;
        queue.push({ cx, cz, lv, k, d: Math.hypot(cx - center.x, cz - center.z) });
        queued.add(k);
      }
    }
    queue.sort((a, b) => a.d - b.d);
  }

  function disposeChunk(ch) {
    scene.remove(ch.mesh);
    ch.mesh.geometry.dispose();
  }

  function buildOne(item) {
    const existing = chunks.get(item.k);
    if (existing) {
      if (existing.level === item.lv) return;
      disposeChunk(existing);
      chunks.delete(item.k);
    }
    const geo = buildGeometry(item.cx, item.cz, LEVELS[item.lv].seg);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.chunkKey = item.k;
    mesh.updateMatrix();
    scene.add(mesh);
    chunks.set(item.k, { mesh, level: item.lv });
    generated++;
  }

  function update(camX, camZ, budgetMs) {
    const cx = Math.round(camX / CHUNK);
    const cz = Math.round(camZ / CHUNK);
    if (cx !== center.x || cz !== center.z) {
      center.x = cx;
      center.z = cz;
      // evict far chunks
      for (const [k, ch] of chunks) {
        const [ix, iz] = k.split(",").map(Number);
        if (needed(ix, iz) < 0) {
          disposeChunk(ch);
          chunks.delete(k);
        }
      }
      refreshQueue();
    } else if (queue.length === 0) {
      // levels may still be stale after camera moved within a chunk — cheap check
      refreshQueue();
    }

    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < budgetMs) {
      const item = queue.shift();
      queued.delete(item.k);
      if (chunks.has(item.k) && chunks.get(item.k).level === item.lv) continue;
      buildOne(item);
    }
    stats = { loaded: chunks.size, generated, queue: queue.length };
    return stats;
  }

  refreshQueue();
  // fill the initial ring synchronously so the first frame has ground
  const t0 = performance.now();
  while (queue.length && performance.now() - t0 < 1400) {
    const item = queue.shift();
    queued.delete(item.k);
    buildOne(item);
  }
  stats = { loaded: chunks.size, generated, queue: queue.length };

  return {
    update,
    stats: () => stats,
    keys: () => Array.from(chunks.keys()),
    count: () => chunks.size,
    getGeometry: (k) => (chunks.get(k) ? chunks.get(k).mesh.geometry : null),
    totalGenerated: () => generated,
    forceCenter(x, z) {
      center.x = Math.round(x / CHUNK) + 1; // force refresh on next update
      center.z = Math.round(z / CHUNK);
    },
    seed,
  };
}
