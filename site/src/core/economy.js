// Economy (M5): credits, garage unlocks and driving stats, persisted to
// localStorage under "valemoor.save". Pure logic over an injected storage so
// it can be unit-tested in node. No network, no analytics, no cookies.
import { FLEET, DEFAULT_CAR } from "../vehicle/fleet.js";

export const SAVE_KEY = "valemoor.save";
const SAVE_VERSION = 1;
const CREDIT_CAP = 1e9;
const M_PER_CREDIT = 20; // 5 cr per 100 m of human driving
export const REWARD = { nearMiss: 15, driftPerSec: 1, bump: -20 };

const KNOWN = new Set(FLEET.map((p) => p.id));

function defaults() {
  return {
    v: SAVE_VERSION,
    credits: 300,
    owned: [DEFAULT_CAR.id],
    selected: DEFAULT_CAR.id,
    stats: { km: 0, bumps: 0, nearMisses: 0, driftSec: 0, bestKmh: 0 },
  };
}

/** Coerce arbitrary parsed JSON into a valid save. Never throws. */
export function sanitize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== "object") return d;
  const num = (x, lo, hi, fb) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fb);
  d.credits = num(raw.credits, 0, CREDIT_CAP, d.credits);
  const owned = Array.isArray(raw.owned) ? raw.owned.filter((id) => KNOWN.has(id)) : [];
  d.owned = [...new Set([DEFAULT_CAR.id, ...owned])];
  d.selected = d.owned.includes(raw.selected) ? raw.selected : DEFAULT_CAR.id;
  const s = raw.stats || {};
  d.stats = {
    km: num(s.km, 0, 1e6, 0),
    bumps: Math.floor(num(s.bumps, 0, 1e9, 0)),
    nearMisses: Math.floor(num(s.nearMisses, 0, 1e9, 0)),
    driftSec: num(s.driftSec, 0, 1e9, 0),
    bestKmh: num(s.bestKmh, 0, 500, 0),
  };
  return d;
}

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
  };
}

export function createEconomy({ storage, key = SAVE_KEY } = {}) {
  let store = storage;
  if (!store) {
    try {
      store = globalThis.localStorage || memoryStorage();
    } catch {
      store = memoryStorage(); // storage blocked (private mode, sandboxed iframe)
    }
  }
  let state;
  try {
    state = sanitize(JSON.parse(store.getItem(key) || "null"));
  } catch {
    state = defaults();
  }
  let dirty = false;

  const api = {
    get credits() {
      return state.credits;
    },
    get stats() {
      return { ...state.stats };
    },
    get selected() {
      return state.selected;
    },
    owns: (id) => state.owned.includes(id),
    /** Credits earned per metre of human driving. */
    earnPerMetre: 1 / M_PER_CREDIT,

    /** Add credits (positive) or charge with a floor of zero. */
    adjust(amount) {
      if (!Number.isFinite(amount)) return state.credits;
      state.credits = Math.min(CREDIT_CAP, Math.max(0, state.credits + amount));
      dirty = true;
      return state.credits;
    },

    /** Distance from human driving; updates km and credits together. */
    addDistance(metres) {
      if (!(metres > 0)) return;
      state.stats.km += metres / 1000;
      state.credits = Math.min(CREDIT_CAP, state.credits + metres / M_PER_CREDIT);
      dirty = true;
    },

    event(kind, value = 0) {
      if (kind === "nearMiss") {
        state.stats.nearMisses += 1;
        return api.adjust(REWARD.nearMiss);
      }
      if (kind === "drift") {
        state.stats.driftSec += value;
        dirty = true;
        return api.adjust(REWARD.driftPerSec * value);
      }
      if (kind === "bump") {
        state.stats.bumps += 1;
        return api.adjust(REWARD.bump);
      }
      if (kind === "speed") {
        state.stats.bestKmh = Math.max(state.stats.bestKmh, value);
        dirty = true;
      }
      return state.credits;
    },

    /** Buy an unowned car. Returns { ok, reason }. */
    buy(profile) {
      if (api.owns(profile.id)) return { ok: false, reason: "owned" };
      const price = priceOf(profile);
      if (state.credits < price) return { ok: false, reason: "need " + (price - Math.floor(state.credits)) + " cr" };
      state.credits -= price;
      state.owned.push(profile.id);
      dirty = true;
      api.save();
      return { ok: true, reason: "bought" };
    },

    select(id) {
      if (!api.owns(id)) return { ok: false, reason: "locked" };
      state.selected = id;
      dirty = true;
      api.save();
      return { ok: true, reason: "selected" };
    },

    /** Write to storage when something changed. Safe to call every frame. */
    save(force = false) {
      if (!dirty && !force) return false;
      try {
        store.setItem(key, JSON.stringify(state));
        dirty = false;
        return true;
      } catch {
        return false; // quota or blocked: keep running with in-memory state
      }
    },

    reset() {
      state = defaults();
      dirty = true;
      api.save(true);
    },

    snapshot: () => JSON.parse(JSON.stringify(state)),
  };
  return api;
}

/** Price table: derived from class so the garage stays one table (fleet.js). */
export function priceOf(profile) {
  if (profile.id === DEFAULT_CAR.id) return 0;
  const table = { super: 2500, gt: 1200, muscle: 900, truck: 700, van: 700, suv: 800 };
  return table[profile.cls] ?? 1000;
}
