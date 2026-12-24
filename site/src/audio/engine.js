// Procedural engine / tyre / wind audio (M4, P.1: no audio files —
// oscillators + filtered noise only). Parameterised by physical values so it
// can be tuned without listening: rpmToFreq() is pure and unit-tested.

/** Firing frequency in Hz for a 4-stroke engine. */
export function rpmToFreq(rpm, cylinders = 8) {
  const fire = cylinders > 0 ? cylinders / 2 : 2; // EV → synthetic 4-cyl order
  return (rpm / 60) * fire;
}

/** Engine order harmonics: [fundamental multiple, gain] */
export function harmonics() {
  return [[0.5, 0.55], [1, 1.0], [2, 0.35], [4, 0.12]];
}

export function createEngineAudio({ enabled = true } = {}) {
  let ctx = null;
  let master = null;
  let engineGain = null;
  let oscs = [];
  let lowpass = null;
  let skidGain = null;
  let windGain = null;
  let running = false;
  let muted = !enabled;

  function makeNoiseBuffer(seconds = 2) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      d[i] = (s / 2147483648) - 1;
    }
    return buf;
  }

  function start() {
    if (running) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // engine: 4 detuned saws through a resonant lowpass
    lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 800;
    lowpass.Q.value = 2.5;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    lowpass.connect(engineGain).connect(master);

    const mults = harmonics();
    for (let i = 0; i < mults.length; i++) {
      const o = ctx.createOscillator();
      o.type = i === 0 ? "square" : "sawtooth";
      o.frequency.value = 60;
      const g = ctx.createGain();
      g.gain.value = mults[i][1] * 0.22;
      o.connect(g).connect(lowpass);
      o.start();
      oscs.push({ o, mult: mults[i][0] });
    }

    // shared noise source → skid (bandpass) + wind (lowpass)
    const noise = ctx.createBufferSource();
    noise.buffer = makeNoiseBuffer();
    noise.loop = true;

    const skid = ctx.createBiquadFilter();
    skid.type = "bandpass";
    skid.frequency.value = 900;
    skid.Q.value = 1.2;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(skid).connect(skidGain).connect(master);

    const wind = ctx.createBiquadFilter();
    wind.type = "lowpass";
    wind.frequency.value = 420;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(wind).connect(windGain).connect(master);
    noise.start();

    running = true;
    if (ctx.state === "suspended") ctx.resume();
    return true;
  }

  function setParam(param, v, tau = 0.06) {
    if (param) param.setTargetAtTime(v, ctx.currentTime, tau);
  }

  return {
    start,
    get running() {
      return running;
    },
    setEnabled(on) {
      muted = !on;
      if (master) setParam(master.gain, on ? 0.5 : 0, 0.05);
    },
    /**
     * rpm, throttle 0..1, speed m/s, slip 0..1 (rear lateral), cylinders.
     * All values from the physics step — sound tracks the drivetrain.
     */
    update(rpm, throttle, speed, slip, cylinders) {
      if (!running || muted) return;
      const base = rpmToFreq(rpm, cylinders);
      for (let i = 0; i < oscs.length; i++) {
        setParam(oscs[i].o.frequency, Math.max(20, base * oscs[i].mult));
      }
      setParam(lowpass.frequency, 400 + throttle * 2600 + (rpm / 11000) * 1800, 0.05);
      setParam(engineGain.gain, 0.1 + throttle * 0.5 + (rpm / 11000) * 0.12, 0.05);
      setParam(skidGain.gain, Math.min(0.4, slip * 0.45), 0.04);
      setParam(windGain.gain, Math.min(0.3, (speed / 60) * (speed / 60) * 0.5), 0.1);
    },
    dispose() {
      if (!ctx) return;
      oscs.forEach((s) => {
        try {
          s.o.stop();
        } catch { /* already stopped */ }
      });
      ctx.close?.();
      ctx = null;
      running = false;
    },
  };
}
