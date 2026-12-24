// Road network: Catmull-Rom splines → banked ribbon mesh + markings + kerbs,
// plus a rasterised influence field the terrain blends against (M3).
// One draw call per layer for the whole network.
import * as THREE from "three";
import { WORLD_SIZE, baseHeight, setRoadField } from "./terrain.js";

const SAMPLE_STEP = 3; // metres between cross-sections
const HALF_W = 4.2; // half carriageway
const LIFT = 0.08; // keeps the ribbon clear of the terrain (no z-fighting)
const FIELD_CELL = 8;
const FIELD_RES = Math.ceil(WORLD_SIZE / FIELD_CELL);

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(y, window, closed) {
  const n = y.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = -window; k <= window; k++) {
      let j = i + k;
      if (closed) j = (j + n) % n;
      else j = Math.max(0, Math.min(n - 1, j));
      s += y[j]; c++;
    }
    out[i] = s / c;
  }
  return out;
}

function buildCenterlines(seed) {
  const rng = mulberry32(seed ^ 0x51ed);
  // main loop through the valley
  const loopPts = [];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rj = 0.72 + rng() * 0.55;
    loopPts.push(new THREE.Vector3(Math.cos(a) * 980 * rj, 0, Math.sin(a) * 690 * rj));
  }
  const loop = new THREE.CatmullRomCurve3(loopPts, true, "catmullrom", 0.5);
  // spur: from the loop out to a mountain vista
  const start = loop.getPointAt(0.62);
  const spur = new THREE.CatmullRomCurve3([
    start.clone(),
    new THREE.Vector3(1450, 0, 900),
    new THREE.Vector3(1950, 0, 1500),
    new THREE.Vector3(2150, 0, 2150),
  ], false, "catmullrom", 0.5);
  return { loop, spur };
}

function sampleCurve(curve, closed) {
  const len = curve.getLength();
  const count = Math.max(2, Math.round(len / SAMPLE_STEP));
  const pts = [];
  const last = closed ? count - 1 : count;
  for (let i = 0; i <= last; i++) pts.push(curve.getPointAt(i / count));
  return pts;
}

function elevations(pts, closed) {
  const y = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i++) y[i] = baseHeight(pts[i].x, pts[i].z);
  const sm = smooth(y, pts.length > 60 ? 14 : 6, closed);
  for (let i = 0; i < pts.length; i++) pts[i].y = sm[i];
  return pts;
}

/** Cross-section frame: center, horizontal right, up, signed turn rate. */
function frames(pts, closed) {
  const n = pts.length;
  const out = [];
  const UP = new THREE.Vector3(0, 1, 0);
  let prevAng = null;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const i0 = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const i1 = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    const t = new THREE.Vector3().subVectors(pts[i1], pts[i0]);
    t.y = 0;
    if (t.lengthSq() < 1e-8) t.set(1, 0, 0);
    t.normalize();
    const right = new THREE.Vector3().crossVectors(t, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, t).normalize();
    const ang = Math.atan2(t.z, t.x);
    let turn = 0;
    if (prevAng !== null) {
      let d = ang - prevAng;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      turn = d / SAMPLE_STEP; // radians per metre
    }
    prevAng = ang;
    out.push({ p, t, right, up, turn });
  }
  return out;
}

/**
 * Indexed strip swept along frames. cross = [{s, dy}] in metres.
 * skip(i) punches gaps (dashes). Winding is chosen so normals point up/out.
 */
function strip(framesArr, cross, skip, closed) {
  const cs = cross.length;
  const runs = [];
  let run = [];
  for (let i = 0; i < framesArr.length; i++) {
    if (skip && skip(i)) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(i);
  }
  if (run.length) runs.push(run);

  const pos = [];
  const idx = [];
  const _v = new THREE.Vector3();
  for (const r of runs) {
    if (r.length < 2) continue;
    const base = pos.length / 3;
    for (const i of r) {
      const f = framesArr[i];
      // Banking raises only the outside of the turn; LIFT keeps all of the
      // ribbon above the blended terrain height.
      const bank = Math.max(-0.1, Math.min(0.1, -f.turn * 34));
      for (const c of cross) {
        const rise = LIFT + c.dy + Math.max(0, bank * c.s);
        _v.copy(f.p).addScaledVector(f.right, c.s).addScaledVector(f.up, rise);
        pos.push(_v.x, _v.y, _v.z);
      }
    }
    const full = closed && r.length === framesArr.length;
    const rows = full ? r.length : r.length - 1;
    for (let rIdx = 0; rIdx < rows; rIdx++) {
      const rowA = base + rIdx * cs;
      // full closed runs wrap last→first; open runs and dash segments don't
      const rowB = base + (full ? (rIdx + 1) % r.length : rIdx + 1) * cs;
      for (let cIdx = 0; cIdx < cs - 1; cIdx++) {
        const a = rowA + cIdx;
        const b = rowB + cIdx;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function rasterizeField(allPts) {
  const inf = new Float32Array(FIELD_RES * FIELD_RES);
  const hgt = new Float32Array(FIELD_RES * FIELD_RES);
  const plateau = 5.5; // full influence up to this offset from centreline
  const falloff = 9;
  const R = plateau + falloff;
  for (const p of allPts) {
    const c0x = Math.floor((p.x + WORLD_SIZE / 2 - R) / FIELD_CELL);
    const c0z = Math.floor((p.z + WORLD_SIZE / 2 - R) / FIELD_CELL);
    const c1x = Math.ceil((p.x + WORLD_SIZE / 2 + R) / FIELD_CELL);
    const c1z = Math.ceil((p.z + WORLD_SIZE / 2 + R) / FIELD_CELL);
    for (let gz = Math.max(0, c0z); gz <= Math.min(FIELD_RES - 1, c1z); gz++) {
      for (let gx = Math.max(0, c0x); gx <= Math.min(FIELD_RES - 1, c1x); gx++) {
        const wx = -WORLD_SIZE / 2 + gx * FIELD_CELL;
        const wz = -WORLD_SIZE / 2 + gz * FIELD_CELL;
        const d = Math.hypot(wx - p.x, wz - p.z);
        if (d > R) continue;
        const v = d <= plateau ? 1 : 1 - (d - plateau) / falloff;
        const i = gz * FIELD_RES + gx;
        if (v > inf[i]) {
          inf[i] = v;
          hgt[i] = p.y;
        }
      }
    }
  }
  setRoadField({ res: FIELD_RES, cell: FIELD_CELL, inf, hgt });
}

function merge(list) {
  const pos = [], idx = [], nor = [];
  let offset = 0;
  for (const g of list) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    pos.push(...p.array);
    nor.push(...n.array);
    const gi = g.getIndex();
    for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + offset);
    offset += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

export function buildRoads(seed) {
  const { loop, spur } = buildCenterlines(seed);
  const loopPts = elevations(sampleCurve(loop, true), true);
  const spurPts = elevations(sampleCurve(spur, false), false);
  const loopF = frames(loopPts, true);
  const spurF = frames(spurPts, false);

  rasterizeField([...loopPts, ...spurPts]);

  const roadCross = [{ s: -HALF_W, dy: 0 }, { s: HALF_W, dy: 0 }];
  const edgeL = [{ s: -HALF_W + 0.32, dy: 0.02 }, { s: -HALF_W + 0.16, dy: 0.02 }];
  const edgeR = [{ s: HALF_W - 0.16, dy: 0.02 }, { s: HALF_W - 0.32, dy: 0.02 }];
  const centreDash = [{ s: -0.09, dy: 0.02 }, { s: 0.09, dy: 0.02 }];
  const kerbR = [
    { s: HALF_W, dy: 0 }, { s: HALF_W, dy: 0.13 },
    { s: HALF_W + 0.4, dy: 0.13 }, { s: HALF_W + 0.4, dy: -0.7 },
  ];
  const kerbL = kerbR.map((c) => ({ s: -c.s, dy: c.dy })).reverse();
  // gravel shoulders (M8): sit just outside the kerb, inside the flattened road plateau
  const shoulderR = [{ s: HALF_W + 0.4, dy: 0.04 }, { s: HALF_W + 1.2, dy: 0.04 }];
  const shoulderL = shoulderR.map((c) => ({ s: -c.s, dy: c.dy })).reverse();

  const dash = (i) => i % 5 >= 3; // 9 m dash / 6 m gap at 3 m sampling
  const mk = (cross, skip) => merge([
    strip(loopF, cross, skip, true),
    strip(spurF, cross, skip, false),
  ]);

  const geometries = [
    mk(roadCross),   // 0 carriageway
    mk(edgeL),       // 1 left edge line
    mk(edgeR),       // 2 right edge line
    mk(centreDash, dash), // 3 centre dashes
    mk(kerbR),       // 4 right kerb
    mk(kerbL),       // 5 left kerb
    merge([mk(shoulderR), mk(shoulderL)]), // 6 gravel shoulders (both sides)
  ];

  const length = loop.getLength() + spur.getLength();
  return { geometries, length, curve: loop, centreline: loopPts };
}
