// Post FX flags (M6/M7). Pure, so node-testable without three.js.
// ?fx= is a bitmask: 1 bloom · 2 composer path (HDR + MSAA + output) · 4 wet road
// · 8 colour grade. Bloom and grade imply the composer. Default: 15 on mid/high,
// 0 on low. Non-numeric or out-of-range values fall back to the tier default.
export const FX = { BLOOM: 1, POST: 2, WET: 4, GRADE: 8 };
export const NEEDS_COMPOSER = FX.BLOOM | FX.POST | FX.GRADE;

export function parseFx(search, tier) {
  const raw = new URLSearchParams(search).get("fx");
  if (raw !== null && /^([0-9]|1[0-5])$/.test(raw)) return Number(raw);
  return tier === "low" ? 0 : 15;
}
