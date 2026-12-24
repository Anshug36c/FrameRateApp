// The fleet: 12 parametric vehicles built from shared parts (P.6).
// One profile table feeds BOTH the procedural lofting (body.js) and the
// physics tuning (physics.js) — adding a car is one table row.

function profile(p) {
  const wheelbase = p.len * 0.6;
  const track = p.wid * 0.86;
  return {
    id: p.id,
    name: p.name,
    cls: p.cls,
    silhouette: p.silhouette || p.cls,
    len: p.len, wid: p.wid, hgt: p.hgt,
    clearance: p.clearance,
    color: p.color,
    wing: !!p.wing,
    // physics
    mass: p.mass,
    wheelbase,
    track,
    wheelRadius: p.wheelRadius || 0.34,
    power: p.power,                     // N at standstill
    // derate ceiling sits above the target top speed: force tapers as
    // (1 - v/vmax), so the drag-limited equilibrium lands ~5-10% above vmax
    vmax: p.vmax * 1.22,
    brakeMax: p.brake || 15000,
    mu: p.mu || 1.05,
    cornering: (p.cornering || 15000) * 4.5, // N/rad per axle (~60-80 kN/rad real)
    cylinders: p.cylinders || 8,
  };
}

export const FLEET = [
  // ---- supercars (3) ----
  profile({ id: "miravel", name: "Miravel S", cls: "super", len: 4.5, wid: 1.98, hgt: 1.05,
    clearance: 0.1, color: "#d8341f", wing: true, mass: 1380, power: 17500, vmax: 64,
    mu: 1.18, cornering: 17500, cylinders: 8 }),
  profile({ id: "aeris", name: "Aeris GT-R", cls: "super", len: 4.42, wid: 1.94, hgt: 1.08,
    clearance: 0.11, color: "#1f6feb", wing: true, mass: 1420, power: 16800, vmax: 62,
    mu: 1.15, cornering: 17000, cylinders: 6 }),
  profile({ id: "solace", name: "Solace 12C", cls: "super", len: 4.56, wid: 2.0, hgt: 1.04,
    clearance: 0.1, color: "#f2c51d", wing: true, mass: 1350, power: 18000, vmax: 65,
    mu: 1.2, cornering: 18000, cylinders: 8 }),
  // ---- GTs (3) ----
  profile({ id: "kestrel", name: "Kestrel GT", cls: "gt", len: 4.4, wid: 1.86, hgt: 1.26,
    clearance: 0.13, color: "#b03a2e", mass: 1450, power: 19000, vmax: 58,
    mu: 1.08, cornering: 15500, cylinders: 6 }),
  profile({ id: "strada", name: "Strada Roma", cls: "gt", len: 4.5, wid: 1.88, hgt: 1.28,
    clearance: 0.13, color: "#2e8b57", mass: 1500, power: 18000, vmax: 56,
    mu: 1.05, cornering: 15000, cylinders: 8 }),
  profile({ id: "lumen", name: "Lumen e-GT", cls: "gt", len: 4.6, wid: 1.9, hgt: 1.3,
    clearance: 0.14, color: "#d9d9df", mass: 1750, power: 20500, vmax: 60,
    mu: 1.1, cornering: 16000, cylinders: 0 }),
  // ---- muscle (2) ----
  profile({ id: "bravado", name: "Bravado 440", cls: "muscle", len: 4.9, wid: 1.94, hgt: 1.36,
    clearance: 0.14, color: "#1c1c1e", mass: 1680, power: 20000, vmax: 55,
    mu: 0.98, cornering: 13500, cylinders: 8 }),
  profile({ id: "stallion", name: "Stallion LX", cls: "muscle", len: 4.8, wid: 1.9, hgt: 1.34,
    clearance: 0.14, color: "#e8a33d", mass: 1620, power: 19500, vmax: 54,
    mu: 0.97, cornering: 13200, cylinders: 8 }),
  // ---- utility (4) ----
  profile({ id: "haulman", name: "Haulman Pickup", cls: "truck", len: 5.4, wid: 2.0, hgt: 1.8,
    clearance: 0.24, color: "#3f5f8a", mass: 2100, power: 12500, vmax: 48,
    mu: 0.95, cornering: 12000, cylinders: 6, wheelRadius: 0.42 }),
  profile({ id: "caravan", name: "Caravan Van", cls: "van", len: 5.1, wid: 1.96, hgt: 1.95,
    clearance: 0.2, color: "#c8cdd4", mass: 2000, power: 11000, vmax: 45,
    mu: 0.92, cornering: 11500, cylinders: 4, wheelRadius: 0.37 }),
  profile({ id: "terra", name: "Terra SUV", cls: "suv", len: 4.7, wid: 1.94, hgt: 1.7,
    clearance: 0.22, color: "#5c6b4a", mass: 1900, power: 13000, vmax: 50,
    mu: 1.0, cornering: 13000, cylinders: 6, wheelRadius: 0.39 }),
  profile({ id: "nimbus", name: "Nimbus EV SUV", cls: "suv", len: 4.8, wid: 1.96, hgt: 1.72,
    clearance: 0.21, color: "#7f7f95", mass: 2200, power: 20000, vmax: 55,
    mu: 1.04, cornering: 14000, cylinders: 0, wheelRadius: 0.39 }),
];

export const DEFAULT_CAR = FLEET.find((p) => p.id === "kestrel") || FLEET[3];

export function getProfile(id) {
  return FLEET.find((p) => p.id === id) || DEFAULT_CAR;
}
