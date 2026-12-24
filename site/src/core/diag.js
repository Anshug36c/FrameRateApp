// Diagnostics: frame-time ring buffer, on-screen HUD (?stats=1), window.__diag()
// contract as specified in P.9. No allocations per frame after construction.

const RING = 240; // 4 s of frames at 60 fps

export function createDiag({ renderer, scene, tier, build }) {
  const ring = new Float32Array(RING);
  let ringIdx = 0;
  let ringFill = 0;
  let frameCount = 0;
  let lastHud = 0;
  let heapMB = 0;
  const errors = [];
  const info = { chunks: { loaded: 0, generated: 0, queue: 0 }, player: null, seed: 0, flags: {} };

  const hudEl = document.getElementById("hud");
  const statsEl = document.getElementById("stats");
  const showHud = new URLSearchParams(location.search).has("stats");

  function frame(ms) {
    ring[ringIdx] = ms;
    ringIdx = (ringIdx + 1) % RING;
    if (ringFill < RING) ringFill++;
    frameCount++;
    if (performance.memory) heapMB = performance.memory.usedJSHeapSize / 1048576;
    const hudVisible = showHud || !hudEl.classList.contains("hidden");
    if (hudVisible) {
      const now = performance.now();
      if (now - lastHud > 250) {
        lastHud = now;
        hudEl.classList.remove("hidden");
        statsEl.textContent = format(snapshot());
      }
    }
  }

  function percentile(p) {
    if (ringFill === 0) return 0;
    const tmp = Array.prototype.slice.call(ring, 0, ringFill).sort((a, b) => a - b);
    return tmp[Math.min(ringFill - 1, Math.floor(p * ringFill))];
  }

  function snapshot() {
    const r = renderer.info;
    return {
      build,
      tier,
      fps: ringFill ? Math.round(1000 / Math.max(0.001, percentile(0.5))) : 0,
      frameMs: {
        p50: +percentile(0.5).toFixed(2),
        p95: +percentile(0.95).toFixed(2),
        max: +Math.max(...ring.subarray(0, ringFill)).toFixed(2),
      },
      drawCalls: r.render.calls,
      triangles: r.render.triangles,
      geometries: r.memory.geometries,
      materials: scene ? countMaterials() : 0,
      textures: r.memory.textures,
      programs: r.programs ? r.programs.length : 0,
      heapMB: +heapMB.toFixed(1),
      chunks: { ...info.chunks },
      vehicles: info.vehicles ?? 0,
      player: info.player,
      seed: info.seed,
      flags: info.flags,
      errors: errors.slice(0, 8),
    };
  }

  let matCount = -1;
  let matFrame = -1;
  function countMaterials() {
    if (matFrame === frameCount) return matCount;
    matFrame = frameCount;
    const set = new Set();
    scene.traverse((o) => {
      if (Array.isArray(o.material)) o.material.forEach((m) => set.add(m));
      else if (o.material) set.add(o.material);
    });
    matCount = set.size;
    return matCount;
  }

  function format(s) {
    return [
      `VALEMOOR ${s.build}  [${s.tier}]`,
      `fps ${s.fps}   frame p50 ${s.frameMs.p50} p95 ${s.frameMs.p95} max ${s.frameMs.max} ms`,
      `draws ${s.drawCalls}  tris ${(s.triangles / 1000).toFixed(0)}k  progs ${s.programs}`,
      `geo ${s.geometries}  mat ${s.materials}  tex ${s.textures}  heap ${s.heapMB} MB`,
      `chunks ${s.chunks.loaded}/${s.chunks.generated} q${s.chunks.queue}`,
      s.player ? `pos ${s.player.x.toFixed(0)},${s.player.y.toFixed(0)},${s.player.z.toFixed(0)}  ${s.player.kmh.toFixed(0)} km/h` : "",
      s.errors.length ? `ERRORS ${s.errors.length}: ${s.errors[0]}` : "errors 0",
    ].join("\n");
  }

  window.__diag = snapshot;

  return {
    frame,
    reportError(err) {
      errors.push(String(err && err.message ? err.message : err));
      console.error(err);
    },
    set(key, value) {
      info[key] = value;
    },
    get errors() {
      return errors;
    },
    snapshot,
  };
}
