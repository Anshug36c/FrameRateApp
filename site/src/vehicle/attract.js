// Attract-mode autopilot: pure-pursuit steering with curvature-based speed
// control along the road centreline. Keeps the preview alive with no input
// and doubles as a camera/physics test bed. Precomputes curvature once;
// per-frame work is a bounded window search (no allocations).

const ACCEL_LAT = 6; // m/s², comfortable cornering target for the autopilot
const A_BRAKE = 6; // m/s², planned braking rate
const MAX_SPEED = 22; // m/s (~80 km/h): calm preview pace
const LOST_M2 = 15 * 15; // off-line beyond this → report lost (caller respawns)
const SAMPLE_M = 2.9; // centreline sample spacing (roads.js SAMPLE_STEP)

function wrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createAttract(centreline) {
  const n = centreline.length;
  const xs = new Float32Array(n);
  const zs = new Float32Array(n);
  const hs = new Float32Array(n); // tangent heading per sample
  const kap = new Float32Array(n); // curvature (1/m) per sample
  for (let i = 0; i < n; i++) {
    xs[i] = centreline[i].x;
    zs[i] = centreline[i].z;
  }
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, b = (i + 1) % n;
    hs[i] = Math.atan2(zs[b] - zs[a], xs[b] - xs[a]);
  }
  for (let i = 0; i < n; i++) {
    // heading change across ±3 samples (~17 m) → curvature
    const a = (i - 3 + n * 2) % n, b = (i + 3) % n;
    kap[i] = Math.abs(wrap(hs[b] - hs[a])) / (6 * SAMPLE_M);
  }

  let idx = -1; // -1 = unseeded → full scan on first use
  let idleTime = 0;
  const out = { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0, lost: false };

  function scan(from, span, x, z) {
    let best = from;
    let bestD = Infinity;
    for (let k = -span; k <= span; k++) {
      const i = (((from + k) % n) + n) % n;
      const dx = xs[i] - x;
      const dz = zs[i] - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function nearest(x, z) {
    if (idx < 0) return scan(0, n - 1, x, z); // unseeded: full scan
    const local = scan(idx, 60, x, z);
    const dx = xs[local] - x;
    const dz = zs[local] - z;
    if (dx * dx + dz * dz > LOST_M2) return scan(0, n - 1, x, z);
    return local;
  }

  return {
    /** Track human input; returns seconds since the last input. */
    noteInput(hasInput, dt) {
      idleTime = hasInput ? 0 : idleTime + dt;
      return idleTime;
    },
    get idle() {
      return idleTime;
    },
    /** Nearest centreline pose (for respawn after `lost`). */
    poseAt(i) {
      const j = (((i ?? idx) % n) + n) % n;
      return { x: xs[j], z: zs[j], h: hs[j] };
    },
    /** Control output for a car at (x, z, heading, speed). */
    compute(car) {
      idx = nearest(car.x, car.z);
      const speed = Math.abs(car.speed);
      const lookS = Math.max(4, Math.round((8 + speed * 0.55) / SAMPLE_M));
      const ti = (idx + lookS) % n;
      const desired = Math.atan2(zs[ti] - car.z, xs[ti] - car.x);
      // steer on the direction of travel (heading + slip), not the nose
      const travel = car.heading + Math.atan2(car.vLat, Math.abs(car.vLong) + 0.5);
      const err = wrap(desired - travel);

      // speed target: the speed we may carry *here* such that every upcoming
      // corner (within ~200 m) can still be taken at its lateral limit,
      // braking at A_BRAKE on the way in (braking-distance profile).
      let vTarget = MAX_SPEED;
      const span = Math.round(200 / SAMPLE_M);
      for (let k = 2; k <= span; k += 2) {
        const kk = kap[(idx + k) % n];
        const sDist = k * SAMPLE_M;
        const vc = kk > 1e-4 ? Math.sqrt(ACCEL_LAT / kk) : MAX_SPEED;
        const vAllowed = Math.sqrt(vc * vc + 2 * A_BRAKE * sDist);
        if (vAllowed < vTarget) vTarget = vAllowed;
      }
      if (vTarget > MAX_SPEED) vTarget = MAX_SPEED;

      out.steer = Math.max(-1, Math.min(1, err * 2.4));
      out.throttle = speed < vTarget - 2 ? 1 : 0;
      out.brake = speed > vTarget + 1 ? Math.min(1, 0.2 + (speed - vTarget) * 0.3) : 0;
      out.handbrake = 0;
      out.nitro = 0;
      const dx = xs[idx] - car.x;
      const dz = zs[idx] - car.z;
      out.lost = dx * dx + dz * dz > LOST_M2;
      if (out.lost) {
        out.throttle = 0;
        out.brake = 0.4;
      }
      return out;
    },
  };
}
