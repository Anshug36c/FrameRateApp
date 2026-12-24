// Screen-aware maths (M7): orientation and camera fit. Pure, so node-testable.
// Landscape keeps the spec FOV untouched. Portrait widens the vertical FOV so
// the horizontal view stays usable on a phone, capped so the image does not warp.

export function orientationOf(w, h) {
  return w < h ? "portrait" : "landscape";
}

// Returns the vertical FOV (degrees) that keeps at least minHfovDeg horizontally.
export function fitVfov(vfovDeg, aspect, { minHfovDeg = 65, maxVfovDeg = 110 } = {}) {
  if (!(aspect < 1)) return vfovDeg; // landscape or square: no change
  const half = (minHfovDeg * Math.PI) / 360;
  const needed = (2 * Math.atan(Math.tan(half) / aspect) * 180) / Math.PI;
  return Math.min(maxVfovDeg, Math.max(vfovDeg, needed));
}

// The rotate prompt only makes sense on a touch device held upright.
export function shouldShowRotate({ portrait, coarse, dismissed }) {
  return !!(portrait && coarse && !dismissed);
}
