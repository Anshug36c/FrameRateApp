// Heightfield: seeded value-noise base + thermal erosion pass, then a
// road-field blend so splines carve through cleanly (P.5, M2 acceptance).
// Everything is deterministic for a given seed (selftest t11).
import * as THREE from "three";

export const WORLD_SIZE = 6000; // metres, XZ in [-3000, 3000]
const COARSE = 768; // heightfield resolution → ~7.8 m cells
const CELL = WORLD_SIZE / (COARSE - 1);

let seed = 1;
let coarse = null; // Float32Array COARSE² after erosion
let field = null; // { res, cell, inf, hgt } road influence, set by roads.js

// ---- deterministic noise -------------------------------------------------
function hashi(ix, iz, s) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function vnoise(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hashi(ix, iz, s), b = hashi(ix + 1, iz, s);
  const c = hashi(ix, iz + 1, s), d = hashi(ix + 1, iz + 1, s);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, oct, s) {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let i = 0; i < oct; i++) {
    sum += vnoise(x * f, z * f, s + i * 131) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

function ridged(x, z, oct, s) {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(vnoise(x * f, z * f, s + i * 197) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.52;
    f *= 2.11;
  }
  return sum / norm;
}

function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---- base shape (pre-road) ----------------------------------------------
function baseShape(x, z) {
  const d = Math.hypot(x, z);
  const hills = (fbm(x / 780, z / 780, 5, seed) - 0.5) * 30;
  const wob = (vnoise(x / 520, z / 520, seed + 9) - 0.5) * 700;
  const mask = smoothstep(1350, 2650, d + wob); // valley floor → mountain ring
  const mtn = ridged(x / 1500, z / 1500, 4, seed + 3);
  const bowl = -smoothstep(2400, 900, d) * 6; // gentle central basin
  return 6 + hills + bowl + mtn * mtn * 260 * mask;
}

// ---- heightfield build + erosion ----------------------------------------
export function buildHeightfield(s) {
  const grid = new Float32Array(COARSE * COARSE);
  for (let iz = 0; iz < COARSE; iz++) {
    const z = -WORLD_SIZE / 2 + iz * CELL;
    for (let ix = 0; ix < COARSE; ix++) {
      grid[iz * COARSE + ix] = baseShape(-WORLD_SIZE / 2 + ix * CELL, z);
    }
  }
  thermalErode(grid, 10, 2.6, CELL);
  return grid;
}

function thermalErode(g, iters, talus, cell) {
  const maxDrop = talus; // metres of allowed height difference per cell
  const rate = 0.35;
  for (let it = 0; it < iters; it++) {
    for (let iz = 1; iz < COARSE - 1; iz++) {
      for (let ix = 1; ix < COARSE - 1; ix++) {
        const i = iz * COARSE + ix;
        const h = g[i];
        let highest = h, hi = -1, drop = 0;
        const n0 = i - 1, n1 = i + 1, n2 = i - COARSE, n3 = i + COARSE;
        let n;
        n = h - g[n0]; if (n > drop) { drop = n; hi = n0; highest = g[n0]; }
        n = h - g[n1]; if (n > drop) { drop = n; hi = n1; highest = g[n1]; }
        n = h - g[n2]; if (n > drop) { drop = n; hi = n2; highest = g[n2]; }
        n = h - g[n3]; if (n > drop) { drop = n; hi = n3; highest = g[n3]; }
        if (hi < 0 || drop <= maxDrop) continue;
        const move = (drop - maxDrop) * rate * 0.25;
        g[i] -= move;
        g[hi] += move;
        void highest;
      }
    }
  }
}

// ---- sampling ------------------------------------------------------------
function sampleCoarse(x, z) {
  const gx = (x + WORLD_SIZE / 2) / CELL;
  const gz = (z + WORLD_SIZE / 2) / CELL;
  const x0 = Math.min(COARSE - 2, Math.max(0, Math.floor(gx)));
  const z0 = Math.min(COARSE - 2, Math.max(0, Math.floor(gz)));
  const fx = Math.min(1, Math.max(0, gx - x0));
  const fz = Math.min(1, Math.max(0, gz - z0));
  const a = coarse[z0 * COARSE + x0];
  const b = coarse[z0 * COARSE + x0 + 1];
  const c = coarse[(z0 + 1) * COARSE + x0];
  const d = coarse[(z0 + 1) * COARSE + x0 + 1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function detail(x, z) {
  return (vnoise(x / 15, z / 15, seed + 21) - 0.5) * 1.15 +
         (vnoise(x / 4.5, z / 4.5, seed + 22) - 0.5) * 0.34;
}

/** Height before the road field is applied — used to lay the road spline. */
export function baseHeight(x, z) {
  return sampleCoarse(x, z) + detail(x, z);
}

function roadBlend(x, z) {
  if (!field) return 0;
  const r = field.res, c = field.cell;
  const gx = (x + WORLD_SIZE / 2) / c;
  const gz = (z + WORLD_SIZE / 2) / c;
  const x0 = Math.floor(gx), z0 = Math.floor(gz);
  if (x0 < 0 || z0 < 0 || x0 >= r - 1 || z0 >= r - 1) return 0;
  const fx = gx - x0, fz = gz - z0;
  const i = z0 * r + x0;
  const v = field.inf[i] * (1 - fx) * (1 - fz) + field.inf[i + 1] * fx * (1 - fz) +
            field.inf[i + r] * (1 - fx) * fz + field.inf[i + r + 1] * fx * fz;
  return smoothstep(0.06, 0.8, v);
}

/** Raw road influence 0..1 at a world point (0 away from roads). Keeps trees off the verge. */
export function roadInfluenceAt(x, z) {
  if (!field) return 0;
  const r = field.res, c = field.cell;
  const gx = (x + WORLD_SIZE / 2) / c;
  const gz = (z + WORLD_SIZE / 2) / c;
  const x0 = Math.floor(gx), z0 = Math.floor(gz);
  if (x0 < 0 || z0 < 0 || x0 >= r - 1 || z0 >= r - 1) return 0;
  const fx = gx - x0, fz = gz - z0;
  const i = z0 * r + x0;
  return field.inf[i] * (1 - fx) * (1 - fz) + field.inf[i + 1] * fx * (1 - fz) +
         field.inf[i + r] * (1 - fx) * fz + field.inf[i + r + 1] * fx * fz;
}

function roadHeight(x, z) {
  const r = field.res, c = field.cell;
  const gx = Math.min(r - 1.001, Math.max(0, (x + WORLD_SIZE / 2) / c));
  const gz = Math.min(r - 1.001, Math.max(0, (z + WORLD_SIZE / 2) / c));
  const x0 = Math.floor(gx), z0 = Math.floor(gz);
  const fx = gx - x0, fz = gz - z0;
  const i = z0 * r + x0;
  return field.hgt[i] * (1 - fx) * (1 - fz) + field.hgt[i + 1] * fx * (1 - fz) +
         field.hgt[i + r] * (1 - fx) * fz + field.hgt[i + r + 1] * fx * fz;
}

/** Final world height: coarse + detail, blended to the road where present. */
export function heightAt(x, z) {
  const h = baseHeight(x, z);
  if (!field) return h;
  const w = roadBlend(x, z);
  return w > 0 ? h + (roadHeight(x, z) - h) * w : h;
}

export function normalAt(x, z, out) {
  const e = 2;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  return (out || new THREE.Vector3()).set(-dx, 1, -dz).normalize();
}

// ---- vertex colouring ----------------------------------------------------
const COL_ROCK = new THREE.Color("#7d7468");
const COL_GRASS = new THREE.Color("#5f7f43");
const COL_MEADOW = new THREE.Color("#7f9a50");
const COL_FOREST = new THREE.Color("#44592f");
const COL_DRY = new THREE.Color("#8a8a4e");
const COL_SOIL = new THREE.Color("#6e5a40");
const COL_SNOW = new THREE.Color("#e6ecf2");
export function colorAt(h, ny, x, z, out) {
  // ground cover: forest floor under the trees, open meadows between them
  const cover = vnoise(x / 150, z / 150, seed + 42);
  out.copy(COL_FOREST).lerp(COL_MEADOW, smoothstep(0.38, 0.62, cover));
  out.lerp(COL_GRASS, 0.25);
  // dry, sun-bleached patches
  out.lerp(COL_DRY, smoothstep(0.5, 0.75, vnoise(x / 90, z / 90, seed + 40)) * 0.45);
  // bare soil in the low valleys
  out.lerp(COL_SOIL, smoothstep(9, 2, h) * 0.35);
  if (ny < 0.72) out.lerp(COL_ROCK, smoothstep(0.72, 0.5, ny));
  if (h > 150) out.lerp(COL_SNOW, smoothstep(150, 195, h) * smoothstep(0.5, 0.75, ny));
  // fine and mid-scale brightness variation
  const v = 0.9 + vnoise(x / 23, z / 23, seed + 41) * 0.12 + vnoise(x / 7, z / 7, seed + 43) * 0.06;
  out.multiplyScalar(v);
  return out;
}

// ---- lifecycle -----------------------------------------------------------
export function initTerrain(s) {
  seed = s | 0;
  coarse = buildHeightfield(seed);
}

export function setRoadField(f) {
  field = f;
}

export function getTerrainSeed() {
  return seed;
}

/** Deterministic hash over a fixed sample grid — selftest t11. */
export function heightHash() {
  let h = 2166136261;
  const pts = 24;
  for (let iz = 0; iz < pts; iz++) {
    for (let ix = 0; ix < pts; ix++) {
      const x = -2800 + (ix / (pts - 1)) * 5600;
      const z = -2800 + (iz / (pts - 1)) * 5600;
      const q = Math.round(heightAt(x, z) * 1000);
      h ^= q;
      h = Math.imul(h, 16777619);
    }
  }
  return (h >>> 0).toString(16);
}

export function isReady() {
  return coarse !== null;
}
