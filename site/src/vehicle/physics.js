// Arcade-sim hybrid bicycle model (M4, P.6).
// Body frame: x = forward, y = right. Yaw rate ω > 0 = turning right.
// Heading θ: world forward = (cos θ, sin θ) on XZ. Deterministic at 240 Hz
// substeps; zero allocations in stepCar() — state lives on the car object.

export const SUBSTEP_HZ = 240;

const G = 9.81;
const MAX_SUBSTEPS = 16;

export function createCar(profile, x = 0, z = 0, heading = 0) {
  return {
    // tuning (from fleet profile)
    mass: profile.mass,
    inertia: profile.mass * 1.55,
    wheelbase: profile.wheelbase,
    track: profile.track,
    power: profile.power,       // N at standstill, scaled by (1 - v/vmax)
    vmax: profile.vmax,         // m/s
    brakeMax: profile.brakeMax, // N
    mu: profile.mu,
    cornering: profile.cornering, // N/rad per axle
    wheelRadius: profile.wheelRadius,
    cylinders: profile.cylinders,
    // state
    x, z, heading,
    vLong: 0, vLat: 0, yawRate: 0,
    y: 0, pitch: 0, roll: 0,
    steerAngle: 0, wheelSpin: 0, rpm: 800,
    speed: 0,        // signed forward speed (m/s)
    kmh: 0, gear: 1,
    ax: 0, ay: 0,    // last acceleration (for weight transfer + audio load)
    slip: 0,         // rear lateral slip magnitude (for skid audio)
    lastInput: { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0 },
  };
}

export function resetCar(car, x, z, heading) {
  car.x = x; car.z = z; car.heading = heading;
  car.vLong = 0; car.vLat = 0; car.yawRate = 0;
  car.speed = 0; car.kmh = 0; car.gear = 1; car.rpm = 800;
  car.ax = 0; car.ay = 0; car.slip = 0;
  car.steerAngle = 0; car.wheelSpin = 0;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function substep(car, inp, h) {
  const m = car.mass;
  const Iz = car.inertia;
  const a = car.wheelbase * 0.5; // 50/50 base balance
  const b = car.wheelbase - a;
  const v = car.vLong;

  // steering: full lock when parked, authority ∝ 1/v² (grip-limited turns)
  const speedFactor = 1 / (1 + v * v * 0.01); // ~0.5 @10 m/s, ~0.06 @40 m/s
  const targetSteer = inp.steer * 0.6 * speedFactor;
  car.steerAngle += (targetSteer - car.steerAngle) * Math.min(1, h * 9);
  const delta = car.steerAngle;

  // drivetrain
  const nitro = inp.nitro ? 1.55 : 1;
  const f0 = car.power * nitro;
  let fx = inp.throttle * f0 * Math.max(0, 1 - Math.abs(v) / car.vmax);
  fx -= inp.brake * car.brakeMax * Math.sign(v || 1);
  if (inp.handbrake) fx -= car.brakeMax * 0.35 * Math.sign(v || 1);
  fx -= 0.42 * v * Math.abs(v);                    // aero drag
  fx -= 200 * Math.tanh(v / 0.6);                  // rolling resistance

  // vertical loads with longitudinal weight transfer
  const fzTotal = m * G;
  const transfer = (m * car.ax * 0.45) / car.wheelbase;
  const fzF = clamp(fzTotal * b / car.wheelbase - transfer, fzTotal * 0.15, fzTotal * 0.85);
  const fzR = fzTotal - fzF;

  // slip angles (right-positive lateral velocity)
  const eps = 1.2;
  const u = Math.max(Math.abs(v), eps) * Math.sign(v >= 0 ? 1 : -1);
  const alphaF = Math.atan2(car.vLat + car.yawRate * a, Math.abs(u) + eps) - delta * Math.sign(v >= 0 ? 1 : -1);
  const alphaR = Math.atan2(car.vLat - car.yawRate * b, Math.abs(u) + eps) * Math.sign(v >= 0 ? 1 : -1);

  const hbMu = inp.handbrake ? 0.45 : 1;
  const capF = car.mu * fzF;
  const capR = car.mu * fzR * hbMu;
  let fyF = clamp(-car.cornering * alphaF, -capF, capF);
  let fyR = clamp(-car.cornering * alphaR, -capR, capR);
  if (Math.abs(v) < 0.4) { fyF *= Math.abs(v) / 0.4; fyR *= Math.abs(v) / 0.4; } // no force when parked
  car.slip = Math.min(1, Math.abs(fyR) / Math.max(1, capR) * (Math.abs(v) > 3 ? 1 : 0));

  // body-frame accelerations (rotating frame)
  const fxBody = fx - fyF * Math.sin(delta);
  const fyBody = fyF * Math.cos(delta) + fyR;
  const moment = a * fyF * Math.cos(delta) - b * fyR;

  car.ax = fxBody / m;
  car.ay = fyBody / m;
  const yawAcc = moment / Iz;

  // semi-implicit Euler
  car.yawRate += yawAcc * h;
  car.vLong += (car.ax + car.vLat * car.yawRate) * h;
  car.vLat += (car.ay - car.vLong * car.yawRate) * h;
  car.heading += car.yawRate * h;

  // lateral kill at standstill to avoid drift-in-place
  if (Math.abs(v) < 0.3 && Math.abs(car.vLat) < 0.6) car.vLat *= 0.85;

  const cosH = Math.cos(car.heading);
  const sinH = Math.sin(car.heading);
  car.x += (car.vLong * cosH - car.vLat * sinH) * h;
  car.z += (car.vLong * sinH + car.vLat * cosH) * h;

  // world bounds
  car.x = clamp(car.x, -2960, 2960);
  car.z = clamp(car.z, -2960, 2960);

  // derived state
  car.speed = car.vLong;
  car.kmh = Math.abs(car.vLong) * 3.6;
  const g = car.vmax / 6;
  car.gear = Math.max(1, Math.min(6, Math.floor(Math.abs(car.vLong) / g) + 1));
  const gearLow = (car.gear - 1) * g;
  const gearT = g > 0 ? (Math.abs(car.vLong) - gearLow) / g : 0;
  car.rpm = 800 + (11000 - 800) * clamp(gearT, 0, 1) * (0.35 + 0.65 * inp.throttle);
  if (Math.abs(car.vLong) < 0.5) car.rpm = 800 + inp.throttle * 3200;
  car.wheelSpin += (car.vLong / car.wheelRadius) * h;
}

/** Advance the car by dt seconds using fixed 240 Hz substeps. */
export function stepCar(car, inp, dt) {
  const n = Math.max(1, Math.min(MAX_SUBSTEPS, Math.round(dt * SUBSTEP_HZ)));
  const h = dt / n;
  car.lastInput.throttle = inp.throttle;
  car.lastInput.brake = inp.brake;
  car.lastInput.steer = inp.steer;
  car.lastInput.handbrake = inp.handbrake;
  car.lastInput.nitro = inp.nitro;
  for (let i = 0; i < n; i++) substep(car, inp, h);
}

/**
 * Ground-align: y, pitch (nose-up +), roll (right-up +) from height samples.
 * heightFn(x, z) → metres. Called once per frame — not per substep.
 */
export function alignCar(car, heightFn) {
  const hw = car.wheelbase * 0.5;
  const ht = car.track * 0.5;
  const cosH = Math.cos(car.heading);
  const sinH = Math.sin(car.heading);
  const hF = heightFn(car.x + cosH * hw, car.z + sinH * hw);
  const hB = heightFn(car.x - cosH * hw, car.z - sinH * hw);
  const hR = heightFn(car.x - sinH * ht, car.z + cosH * ht); // right = (-sin, cos)
  const hL = heightFn(car.x + sinH * ht, car.z - cosH * ht);
  car.y = (hF + hB + hR + hL) * 0.25;
  car.pitch = Math.atan2(hF - hB, car.wheelbase);
  car.roll = Math.atan2(hR - hL, car.track);
}
