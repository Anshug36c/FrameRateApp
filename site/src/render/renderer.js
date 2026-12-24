// Renderer + tier detection (P.2, P.3). Conservative modern-three setup:
// r188 defaults are physically-correct lighting and SRGB output — we only
// pin them explicitly so the values are reviewable.
import * as THREE from "three";

export function detectTier(override) {
  if (override === "low" || override === "mid" || override === "high") return override;
  const params = new URLSearchParams(location.search);
  const q = params.get("q");
  if (q === "low" || q === "mid" || q === "high") return q;

  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  if (!gl) return "low";

  let rendererStr = "";
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  if (dbg) rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
  const ext = gl.getExtension("WEBGL_lose_context");
  ext?.loseContext();

  const soft = /swiftshader|software|llvmpipe|basic render/i.test(rendererStr);
  if (soft) return "low";

  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4; // non-standard, widely available
  const dpr = window.devicePixelRatio || 1;
  const pixels = window.innerWidth * window.innerHeight * dpr * dpr;

  if (cores >= 8 && mem >= 8 && pixels < 4.2e6) return "high";
  if (cores >= 4 && mem >= 4) return "mid";
  return "low";
}

export function createRenderer(canvas, tier) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: tier !== "low", // MSAA for high/mid; SMAA lands in M6
    powerPreference: "high-performance",
    stencil: false,
    depth: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in r18x; shadow.radius softens it
  renderer.shadowMap.autoUpdate = true;
  renderer.setClearColor(0x0b0e12, 1);

  function resize() {
    const dprCap = tier === "high" ? 2 : tier === "mid" ? 1.5 : 1;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    return { w, h, dpr };
  }

  const size = resize();
  window.addEventListener("resize", resize);

  return { renderer, size, resize };
}
