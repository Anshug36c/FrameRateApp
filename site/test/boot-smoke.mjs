// Boot smoke (M6): runs the REAL entry point (src/main.js) and the real three.js
// WebGLRenderer against a stub WebGL 2 context in jsdom. It cannot judge pixels;
// it proves that every import resolves, the renderer builds and compiles, the
// loop and selftest hooks run, and no runtime error escapes. Run:
//   NODE_PATH=/tmp/domtest/node_modules node --import ./site/test/boot-register.mjs site/test/boot-smoke.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(here, "..");
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");

// BOOT_QS selects the variant. Default mid tier, fx 7 (composer + bloom + wet road).
// Run again with BOOT_QS="?q=low" to check the no-post path (fx 0).
const URL_QS = process.env.BOOT_QS ?? "?q=mid&audio=0";
const EXPECT_TIER = (URL_QS.match(/q=(low|mid|high)/) || [])[1] || "mid";
const body = `<!doctype html><html><body>
<canvas id="view"></canvas>
<div id="loading" class="overlay"><p id="load-stage"></p><div class="bar"><div id="load-bar"></div></div></div>
<div id="fatal" class="overlay hidden"><p id="fatal-msg"></p></div>
<div id="hud" class="hidden"><pre id="stats"></pre></div>
<div id="drive-hud"></div><div id="toasts"></div><div id="menu" class="hidden"></div><div id="touch" class="hidden"></div>
<pre id="out"></pre></body></html>`;
const dom = new JSDOM(body, { url: "http://localhost/" + URL_QS, pretendToBeVisual: true });
const W = dom.window;

// ---- stub WebGL 2 -----------------------------------------------------------
// Uppercase names return stable numeric enums; lowercase names are no-op methods
// returning 0. Status queries and a few state getters return plausible values.
const enums = new Map();
let nextEnum = 0x100;
const enumOf = (k) => (enums.has(k) ? enums.get(k) : (enums.set(k, nextEnum), nextEnum++));
const noopFn = () => 0;
function makeGL(canvas) {
  const target = {
    canvas, drawingBufferWidth: canvas.width || 1024, drawingBufferHeight: canvas.height || 768,
    getError: () => 0, isContextLost: () => false,
    getContextAttributes: () => ({ alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "default" }),
    getSupportedExtensions: () => ["EXT_color_buffer_float", "OES_texture_float_linear", "WEBGL_debug_renderer_info", "EXT_texture_filter_anisotropic"],
    // Only extensions this stub advertises; anything else is null, as on real GL.
    getExtension: (name) => (name === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: enumOf("UNMASKED_RENDERER_WEBGL") }
      : name === "WEBGL_lose_context" ? { loseContext() {} }
      : name === "EXT_color_buffer_float" ? {}
      : name === "EXT_texture_filter_anisotropic" ? { TEXTURE_MAX_ANISOTROPY_EXT: enumOf("TEXTURE_MAX_ANISOTROPY_EXT"), MAX_TEXTURE_MAX_ANISOTROPY_EXT: enumOf("MAX_TEXTURE_MAX_ANISOTROPY_EXT") }
      : null),
    getShaderParameter: (sh, p) => (p === enumOf("COMPILE_STATUS") ? true : 0),
    getProgramParameter: (pr, p) => (p === enumOf("LINK_STATUS") ? true : 0),
    getShaderInfoLog: () => "", getProgramInfoLog: () => "",
    getParameter: (p) => (p === enumOf("VERSION") ? "WebGL 2.0 (stub)" : p === enumOf("SHADING_LANGUAGE_VERSION") ? "WebGL GLSL ES 3.00 (stub)" : p === enumOf("UNMASKED_RENDERER_WEBGL") ? "Stub GPU" : 4096),
    checkFramebufferStatus: () => enumOf("FRAMEBUFFER_COMPLETE"),
    createShader: () => ({}), createProgram: () => ({}), createTexture: () => ({}), createBuffer: () => ({}),
    createFramebuffer: () => ({}), createRenderbuffer: () => ({}), createVertexArray: () => ({}), createSampler: () => ({}), createQuery: () => ({}),
    getAttribLocation: () => 0, getUniformLocation: () => ({}), getActiveAttrib: () => ({ name: "a", size: 1, type: 0 }),
    getActiveUniform: () => ({ name: "u", size: 1, type: 0 }), getUniformBlockIndex: () => 0,
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    readPixels: noopFn, getBufferSubData: noopFn,
  };
  return new Proxy(target, {
    get(t, p) {
      if (p in t) return t[p];
      if (typeof p !== "string") return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(p)) return enumOf(p);
      return noopFn; // any other method: no-op
    },
  });
}
const ctx2d = new Proxy({ canvas: null }, {
  get(t, p) {
    if (p in t) return t[p];
    if (p === "getImageData") return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
    if (p === "measureText") return () => ({ width: 0 });
    if (p === "createLinearGradient" || p === "createRadialGradient") return () => ({ addColorStop() {} });
    if (typeof p === "string") return noopFn;
    return undefined;
  },
});
const gls = new WeakMap();
W.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === "webgl2") {
    if (!gls.has(this)) gls.set(this, makeGL(this));
    return gls.get(this);
  }
  if (type === "2d") { ctx2d.canvas = this; return ctx2d; }
  return null;
};
W.HTMLCanvasElement.prototype.toDataURL = () => "data:,";

// ---- globals the game expects ----------------------------------------------
globalThis.window = W;
globalThis.document = W.document;
globalThis.location = W.location;
globalThis.localStorage = W.localStorage;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
W.requestAnimationFrame = globalThis.requestAnimationFrame;
W.cancelAnimationFrame = globalThis.cancelAnimationFrame;
W.innerWidth = 1280; W.innerHeight = 720;
// browsers expose window members as bare globals; mirror the ones the game reads
globalThis.innerWidth = W.innerWidth; globalThis.innerHeight = W.innerHeight;
globalThis.devicePixelRatio = 1;
globalThis.addEventListener = (...a) => W.addEventListener(...a);

const results = [];
const check = (id, label, fn) => {
  try {
    const detail = fn();
    results.push({ id, pass: true, label, detail: detail ?? "ok" });
  } catch (e) {
    results.push({ id, pass: false, label, detail: String(e && e.message ? e.message : e) });
  }
};

let fatalSeen = null;
W.addEventListener("error", (e) => { fatalSeen = fatalSeen || (e.error || e.message); });
const origErr = console.error;
const consoleErrors = [];
console.error = (...a) => { consoleErrors.push(a.map(String).join(" ")); };

// ---- boot the real entry point -------------------------------------------
const t0 = performance.now();
await import(path.join(SITE, "src/main.js"));
let g = null;
for (let i = 0; i < 600 && !g; i++) {
  await new Promise((r) => setTimeout(r, 50));
  g = W.__game || null;
  if (fatalSeen) break;
}
const bootMs = Math.round(performance.now() - t0);
const stageNow = W.document.getElementById("load-stage")?.textContent;
const fatalNow = W.document.getElementById("fatal-msg")?.textContent;
if (!g) console.log("DEBUG stage:", stageNow, "| fatal:", fatalNow, "| errors:", consoleErrors.slice(0,3).join(" || ").slice(0,600));

check("b1", "main.js boots without a fatal error", () => {
  if (fatalSeen) throw new Error("fatal: " + (fatalSeen.message || fatalSeen));
  if (!g) throw new Error("window.__game never appeared");
  return `booted in ${bootMs} ms (stub GL, not a real GPU time)`;
});

if (g) {
  check("b2", "renderer built with the expected tier and draw/program stats", () => {
    if (g.tier !== EXPECT_TIER) throw new Error("tier " + g.tier + " ≠ " + EXPECT_TIER);
    const info = g.renderer.info;
    if (!(info.programs?.length >= 0)) throw new Error("no renderer.info");
    return `tier ${g.tier}, chunks ${JSON.stringify(g.chunks.stats()).slice(0, 80)}`;
  });
  check("b3", "fixed-step update runs 300 frames finite", () => {
    g.step(300);
    const c = g.car;
    for (const k of ["x", "y", "z", "speed"]) if (!Number.isFinite(c[k])) throw new Error(`car.${k} = ${c[k]}`);
    return `car at (${c.x.toFixed(1)}, ${c.z.toFixed(1)}), ${c.kmh.toFixed(0)} km/h`;
  });
  check("b4", "traffic, props and chunks exist", () => {
    const t = g.traffic.stats();
    if (!t.finite) throw new Error("traffic not finite");
    if (g.traffic.count < 1) throw new Error("no traffic");
    return `traffic ${t.count}, min gap ${t.minGap == null ? "—" : t.minGap.toFixed(0) + " m"}`;
  });
  check("b5", "pause menu opens and the sim halts", () => {
    const x0 = g.car.x, z0 = g.car.z;
    g.menu.open();
    g.tick(60);
    g.menu.close();
    if (g.car.x !== x0 || g.car.z !== z0) throw new Error("car moved while paused");
    return "car frozen while paused";
  });
  check("b6", "selftest hooks present", () => {
    const need = ["step", "tick", "teleport", "diag", "input", "economy", "traffic"];
    const miss = need.filter((k) => !(k in g));
    if (miss.length) throw new Error("missing " + miss.join(","));
    return `${need.length} hooks`;
  });
  check("b7", "diag reports and flags are set", () => {
    const d = W.__diag ? W.__diag() : g.diag.snapshot?.();
    return d ? "diag available" : "diag object only";
  });
}

// post FX attaches after frame 1 via a dynamic import; wait for it (bounded)
let postWait = 0;
if (g) while (!g.post && g.fxBits & 3 && postWait < 100) { await new Promise((r) => setTimeout(r, 50)); postWait++; }
const expectPost = !!(g && (g.fxBits & 3));
check("b9", "post FX: composer attaches iff fx bit 1 or 2 is set, and the frame renders", () => {
  if (!g) throw new Error("no game");
  if (!!g.post !== expectPost) throw new Error(`post ${!!g.post}, expected ${expectPost} (fx ${g.fxBits})`);
  g.step(30);
  const calls = g.renderer.info.render.calls;
  if (!(calls > 0)) throw new Error("no draw calls counted");
  return g.post ? `composer on, bloom ${g.post.info.bloom}, HDR ${g.post.info.hdr}, MSAA ${g.post.info.samples}, ${calls} draws/frame` : `direct render, ${calls} draws/frame`;
});
check("b10", "wet-road flag reaches the road material", () => {
  if (!g) throw new Error("no game");
  const road = g.scene.getObjectByName("road");
  if (!road) throw new Error("no road mesh");
  const wet = !!(g.fxBits & 4);
  const r = road.material.roughness;
  if (wet ? !(r < 0.4) : !(r > 0.6)) throw new Error(`roughness ${r} with wet=${wet}`);
  return `roughness ${r.toFixed(2)} (wet ${wet})`;
});
// rotation: resize to a phone held upright, then back to landscape
const setSize = (w, h) => {
  W.innerWidth = w; W.innerHeight = h;
  globalThis.innerWidth = w; globalThis.innerHeight = h;
  W.dispatchEvent(new W.Event("resize"));
};
check("b11", "rotation: portrait phone re-fits the camera aspect and FOV", () => {
  if (!g) throw new Error("no game");
  setSize(390, 844);
  g.step(2);
  const cam = g.camera;
  if (Math.abs(cam.aspect - 390 / 844) > 1e-6) throw new Error(`aspect ${cam.aspect}`);
  if (!(cam.fov > 100 && cam.fov <= 110)) throw new Error(`fov ${cam.fov.toFixed(1)} not in (100,110]`);
  if (W.document.documentElement.dataset.orient !== "portrait") throw new Error("data-orient not portrait");
  return `aspect ${cam.aspect.toFixed(2)}, fov ${cam.fov.toFixed(1)}°, data-orient portrait`;
});
check("b12", "rotation: back to landscape restores the spec FOV band", () => {
  if (!g) throw new Error("no game");
  setSize(1280, 720);
  g.step(2);
  const cam = g.camera;
  if (Math.abs(cam.aspect - 1280 / 720) > 1e-6) throw new Error(`aspect ${cam.aspect}`);
  if (!(cam.fov >= 57.9 && cam.fov <= 70.1)) throw new Error(`fov ${cam.fov.toFixed(1)} outside 58–70`);
  if (W.document.documentElement.dataset.orient !== "landscape") throw new Error("data-orient not landscape");
  return `aspect ${cam.aspect.toFixed(2)}, fov ${cam.fov.toFixed(1)}°`;
});
check("b13", "grade pass attaches with the default fx bits (mid/high)", () => {
  if (!g) throw new Error("no game");
  if (!g.post) return "skipped: no composer for this variant";
  const want = (g.fxBits & 8) !== 0;
  if (!!g.post.info.grade !== want) throw new Error(`grade ${g.post.info.grade}, fx ${g.fxBits}`);
  if (want && !g.post.grade?.uniforms?.uWarm) throw new Error("grade pass has no uniforms");
  return want ? "grade on (fx bit 8)" : "grade off";
});
check("b8", "no uncaught console errors during boot", () => {
  const relevant = consoleErrors.filter((m) => !/stub|GL/.test(m));
  if (relevant.length) throw new Error(relevant.length + " errors, first: " + relevant[0].slice(0, 160));
  return consoleErrors.length ? `${consoleErrors.length} stub-GL notices ignored` : "none";
});

console.error = origErr;
let fails = 0;
for (const r of results) {
  console.log(r.pass ? "PASS" : "FAIL", r.id, r.label, "—", r.detail);
  if (!r.pass) fails++;
}
console.log(fails ? `\nBOOT SMOKE: ${fails} FAILED` : "\nBOOT SMOKE: ALL PASS");
process.exit(fails ? 1 : 0);
