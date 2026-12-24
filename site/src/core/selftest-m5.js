// M5 self-tests (traffic, economy, garage, HUD/menu, touch input). They run
// against the live game object and restore everything they change.
import { createEconomy, priceOf } from "../core/economy.js";
import { FLEET } from "../vehicle/fleet.js";

const TRAFFIC_BY_TIER = { high: 10, mid: 7, low: 4 };

export function m5Checks(g) {
  const out = [];
  const run = (id, label, fn) => {
    try {
      out.push({ id, label, pass: true, detail: fn() ?? "ok" });
    } catch (e) {
      out.push({ id, label, pass: false, detail: String(e && e.message ? e.message : e) });
    }
  };
  const assert = (c, m) => {
    if (!c) throw new Error(m);
  };

  run("t16", "traffic: count by tier, finite over 120 s", () => {
    const want = TRAFFIC_BY_TIER[g.tier];
    const s0 = g.traffic.stats();
    assert(s0.count === want || (want === undefined && s0.count > 0), `count ${s0.count} ≠ ${want}`);
    for (let i = 0; i < 120 * 60; i++) g.traffic.update(1 / 60, g.car, false);
    const s = g.traffic.stats();
    assert(s.finite, "NaN in traffic state");
    return `${s.count} cars, min same-lane gap ${s.minGap === null ? "—" : s.minGap.toFixed(0) + " m"}`;
  });

  run("t17", "economy: earn, buy, select, persist (in-memory store)", () => {
    const mem = new Map();
    const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
    const e = createEconomy({ storage: store, key: "selftest" });
    const sup = FLEET.find((p) => p.cls === "super");
    assert(!e.buy(sup).ok, "bought a supercar with starting credits");
    e.adjust(priceOf(sup));
    assert(e.buy(sup).ok && e.owns(sup.id), "purchase failed with enough credits");
    assert(e.select(sup.id).ok && e.selected === sup.id, "select failed");
    assert(!e.select("not-a-car").ok, "unknown car selectable");
    e.save(true);
    const e2 = createEconomy({ storage: store, key: "selftest" });
    assert(e2.owns(sup.id) && e2.selected === sup.id, "save did not persist");
    return `saved ${e2.snapshot().owned.length} cars, ${Math.round(e2.credits)} cr`;
  });

  run("t18", "menu: Esc opens/closes, garage lists 12 cars", () => {
    assert(g.menu && !g.menu.isOpen, "menu not closed at start");
    g.menu.open();
    assert(g.menu.isOpen, "open() did not open");
    g.menu._garage();
    const cards = g.menu.el.querySelectorAll(".car").length; // scoped to this menu
    assert(cards === 12, `garage cards ${cards}`);
    g.menu.escape(); // back to main
    g.menu.escape(); // close
    assert(!g.menu.isOpen, "escape() did not close");
    return "12 garage cards; Esc closes";
  });

  run("t19", "input: touch channel merges with keyboard", () => {
    g.input.setVirtual("throttle", true);
    g.input.update();
    assert(g.input.actions.throttle === 1, "virtual throttle not applied");
    g.input.setVirtual("throttle", false);
    g.input.update();
    assert(g.input.actions.throttle === 0, "virtual throttle not released");
    return "GAS channel merges and releases";
  });

  run("t20", "garage swap keeps place and scene tidy", () => {
    const before = { x: g.car.x, z: g.car.z };
    const groups = () => g.scene.children.filter((o) => o.isGroup).length;
    const n0 = groups();
    const orig = g.profile.id;
    const other = FLEET.find((p) => p.id !== orig);
    g.driver.setProfile(other.id);
    g.driver.setProfile(orig);
    assert(groups() === n0, `scene groups ${n0} → ${groups()}`);
    assert(Math.hypot(g.car.x - before.x, g.car.z - before.z) < 1e-6, "swap moved the car");
    return `${orig} ↔ ${other.id}, scene groups stable (${n0})`;
  });

  return out;
}
