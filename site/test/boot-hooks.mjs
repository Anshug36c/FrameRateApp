// Node loader hook for the boot harness: maps the bare "three" specifier used by
// the game's import map onto the vendored copy. Test-only; nothing ships this.
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
const VENDOR_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../vendor/three");
export async function resolve(spec, ctx, next) {
  if (spec === "three") return { url: pathToFileURL(path.join(VENDOR_DIR, "three.module.js")).href, shortCircuit: true };
  if (spec.startsWith("three/addons/")) return { url: pathToFileURL(path.join(VENDOR_DIR, "addons", spec.slice(13))).href, shortCircuit: true };
  return next(spec, ctx);
}
