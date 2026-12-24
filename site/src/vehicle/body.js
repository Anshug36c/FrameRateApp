// Procedural car body: superellipse cross-sections lofted along the length,
// with per-segment material tagging (paint / glass / trim), LODs, wheels and
// class details. Forward = local +Z. No binary assets — pure math (P.1).
import * as THREE from "three";

// silhouette control points: [u (0=rear, 1=front), height, tag]
const SILHOUETTE = {
  super: [[0, 0.62, "p"], [0.12, 0.78, "p"], [0.3, 0.72, "g"], [0.44, 0.6, "g"],
          [0.56, 0.58, "p"], [0.74, 0.5, "p"], [0.9, 0.42, "p"], [1, 0.3, "p"]],
  gt: [[0, 0.66, "p"], [0.14, 0.8, "p"], [0.3, 0.76, "g"], [0.46, 0.66, "g"],
       [0.58, 0.64, "p"], [0.78, 0.56, "p"], [0.92, 0.5, "p"], [1, 0.36, "p"]],
  muscle: [[0, 0.7, "p"], [0.16, 0.86, "p"], [0.32, 0.8, "g"], [0.48, 0.7, "g"],
           [0.6, 0.68, "p"], [0.8, 0.6, "p"], [0.93, 0.56, "p"], [1, 0.4, "p"]],
  truck: [[0, 0.86, "p"], [0.3, 0.9, "p"], [0.44, 0.92, "g"], [0.56, 0.92, "g"],
          [0.62, 0.88, "p"], [0.8, 0.8, "p"], [0.94, 0.74, "p"], [1, 0.56, "p"]],
  van: [[0, 0.9, "p"], [0.36, 0.95, "p"], [0.5, 0.95, "g"], [0.66, 0.92, "g"],
        [0.74, 0.86, "p"], [0.9, 0.8, "p"], [1, 0.6, "p"]],
  suv: [[0, 0.78, "p"], [0.16, 0.9, "p"], [0.3, 0.86, "g"], [0.48, 0.8, "g"],
        [0.6, 0.78, "p"], [0.8, 0.7, "p"], [0.93, 0.64, "p"], [1, 0.46, "p"]],
};

function silhouetteAt(pts, u) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [u0, h0] = pts[i];
    const [u1, h1] = pts[i + 1];
    if (u >= u0 && u <= u1) {
      const t = (u - u0) / Math.max(1e-6, u1 - u0);
      const s = t * t * (3 - 2 * t); // smoothstep between control points
      return h0 + (h1 - h0) * s;
    }
  }
  return pts[pts.length - 1][1];
}

function tagAt(pts, u) {
  for (let i = 0; i < pts.length - 1; i++) {
    if (u >= pts[i][0] && u <= pts[i + 1][0]) return pts[i + 1][2];
  }
  return "p";
}

function widthAt(u, p) {
  // plan-view taper: full at mid, pinched nose and tail
  const nose = 1 - 0.42 * smooth01((u - 0.82) / 0.18);
  const tail = 1 - 0.34 * smooth01((0.16 - u) / 0.16);
  const belly = 1 - 0.1 * Math.cos(u * Math.PI * 2);
  return (p.wid / 2) * nose * tail * belly;
}

function smooth01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/** Lofted body geometry with 3 material groups: 0 paint, 1 glass, 2 trim. */
export function buildBodyGeometry(profile, lod = 0) {
  const stations = lod === 0 ? 28 : lod === 1 ? 16 : 9;
  const radial = lod === 0 ? 20 : lod === 1 ? 12 : 8;
  const pts = SILHOUETTE[profile.silhouette] || SILHOUETTE.gt;
  const L = profile.len;
  const clearance = profile.clearance;
  const pos = [];

  // superellipse cross-section exponent (2 = ellipse, higher = boxier)
  const nExp = 2 / 2.6;

  for (let i = 0; i < stations; i++) {
    const u = i / (stations - 1); // 0 = rear, 1 = front
    const z = (u - 0.5) * L;       // forward = +Z
    // end stations collapse to a point → the open ends close themselves
    const cap = Math.min(smooth01(u / 0.05), smooth01((1 - u) / 0.05));
    const halfW = widthAt(u, profile) * cap;
    const bottom = clearance + 0.04 * Math.sin(u * Math.PI);
    const top = clearance + silhouetteAt(pts, u) * profile.hgt;
    const cy = (bottom + top) / 2;
    const ry = Math.max(0.06, (top - bottom) / 2) * cap;
    for (let j = 0; j < radial; j++) {
      const phi = (j / radial) * Math.PI * 2;
      const c = Math.cos(phi), s = Math.sin(phi);
      // lower half tucks in (wheel-arch read): tyres poke out beneath it
      const tuck = s < 0 ? 0.8 : 1;
      const px = halfW * tuck * Math.sign(c) * Math.pow(Math.abs(c), nExp);
      const py = cy + ry * Math.sign(s) * Math.pow(Math.abs(s), nExp);
      pos.push(px, py, z);
    }
  }

  // index quads, split by material of the *rear* station of each quad
  const idxByMat = { 0: [], 1: [] };
  const matOf = (i, j) => {
    const phi = ((j % radial) / radial) * Math.PI * 2;
    const upper = Math.sin(phi) > 0.12;
    return tagAt(pts, i / (stations - 1)) === "g" && upper ? 1 : 0;
  };
  for (let i = 0; i < stations - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const j1 = (j + 1) % radial; // wrap around the cross-section
      const a = i * radial + j;
      const a1 = i * radial + j1;
      const b = (i + 1) * radial + j;
      const b1 = (i + 1) * radial + j1;
      const t = matOf(i, j);
      // winding chosen so normals point outward (verified: +X on right flank)
      idxByMat[t].push(a, a1, b, a1, b1, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const allIdx = [...idxByMat[0], ...idxByMat[1]];
  geo.setIndex(allIdx);
  geo.addGroup(0, idxByMat[0].length, 0);
  geo.addGroup(idxByMat[0].length, idxByMat[1].length, 1);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function buildWheelGeometry(radius = 0.34, lod = 0) {
  const r = radius, w = 0.24;
  const seg = lod === 0 ? 18 : lod === 1 ? 10 : 6;
  const tire = new THREE.CylinderGeometry(r, r, w, seg, 1);
  tire.rotateZ(Math.PI / 2); // axle along X (lateral)
  const rim = new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, seg, 1);
  rim.rotateZ(Math.PI / 2);
  return { tire, rim };
}

function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

/** Full car assembly: { group, wheels:[pivots], wheelMeshes, lod } */
export function buildCar(profile) {
  const group = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({
    color: profile.color, metalness: 0.85, roughness: 0.32, envMapIntensity: 1.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#0d1216", metalness: 0.9, roughness: 0.08, envMapIntensity: 1.6,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: "#16181a", metalness: 0.4, roughness: 0.7,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: "#101113", roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: "#c8ccd2", metalness: 0.95, roughness: 0.25, envMapIntensity: 1.4,
  });
  const lightMat = new THREE.MeshStandardMaterial({
    color: "#fff4d8", emissive: "#ffedc0", emissiveIntensity: 1.6, roughness: 0.3,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: "#5a0f0f", emissive: "#ff2a1a", emissiveIntensity: 1.3, roughness: 0.4,
  });

  const lod = new THREE.LOD();
  const bodyGeo = buildBodyGeometry(profile, 0);
  lod.addLevel(makeCarBody(bodyGeo, profile, paintMat, glassMat, trimMat, lightMat, tailMat, true), 0);

  const body1 = buildBodyGeometry(profile, 1);
  lod.addLevel(makeCarBody(body1, profile, paintMat, glassMat, trimMat, lightMat, tailMat, false), 18);

  const body2 = buildBodyGeometry(profile, 2);
  lod.addLevel(makeCarBody(body2, profile, paintMat, glassMat, trimMat, lightMat, tailMat, false), 55);

  group.add(lod);

  // wheels: pivots steer (front), meshes spin
  const { tire, rim } = buildWheelGeometry(profile.wheelRadius, 0);
  const wheels = [];
  const wheelMeshes = [];
  const hw = profile.wheelbase / 2;
  const ht = profile.track / 2;
  const wr = profile.wheelRadius;
  const positions = [
    [-ht, wr, hw], [ht, wr, hw],   // front L, R
    [-ht, wr, -hw], [ht, wr, -hw], // rear L, R
  ];
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(...positions[i]);
    const t = new THREE.Mesh(tire, tireMat);
    const rm = new THREE.Mesh(rim, rimMat);
    t.castShadow = rm.castShadow = true;
    pivot.add(t, rm);
    group.add(pivot);
    wheels.push(pivot);
    wheelMeshes.push(t, rm);
  }
  if (profile.wing) {
    const wing = new THREE.Mesh(box(profile.wid * 0.8, 0.04, 0.28), trimMat);
    wing.position.set(0, profile.clearance + profile.hgt * 0.72, -profile.len * 0.46);
    wing.castShadow = true;
    group.add(wing);
  }

  return { group, lod, wheels, wheelMeshes, materials: { paintMat, glassMat, trimMat } };
}

function makeCarBody(geo, profile, paint, glass, trim, light, tail, detailed) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo, [paint, glass, trim]);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  if (detailed) {
    const hl = new THREE.Mesh(box(profile.wid * 0.7, 0.09, 0.06), light);
    hl.position.set(0, profile.clearance + profile.hgt * 0.34, profile.len * 0.505);
    const tl = new THREE.Mesh(box(profile.wid * 0.72, 0.09, 0.05), tail);
    tl.position.set(0, profile.clearance + profile.hgt * 0.5, -profile.len * 0.505);
    g.add(hl, tl);
    // mirrors
    const mir = new THREE.Mesh(box(0.16, 0.07, 0.1), trim);
    mir.position.set(profile.wid * 0.52, profile.clearance + profile.hgt * 0.58, profile.len * 0.12);
    const mir2 = mir.clone();
    mir2.position.x *= -1;
    g.add(mir, mir2);
  }
  return g;
}

/** Apply sim state to the assembled car (transform + wheels). */
export function syncCarMesh(car, assembly) {
  const g = assembly.group;
  g.position.set(car.x, car.y, car.z);
  g.rotation.order = "YXZ";
  g.rotation.y = Math.PI / 2 - car.heading; // mesh +Z → world (cos θ, sin θ)
  g.rotation.x = -car.pitch; // Rx(+θ) tips +Z nose-down; pitch>0 = nose-up
  g.rotation.z = -car.roll;  // mesh +X is the car's LEFT (forward=+Z), so negate
  const spin = car.wheelSpin;
  for (let i = 0; i < 4; i++) {
    assembly.wheels[i].children[0].rotation.x = spin;
    assembly.wheels[i].children[1].rotation.x = spin;
    // physics δ>0 = front turns right = mesh −Y rotation (mesh right is −X)
    if (i < 2) assembly.wheels[i].rotation.y = -car.steerAngle;
  }
}
