// Gameplay event reporting (M5): turns traffic results into economy changes
// and HUD toasts. Only human driving is rewarded or penalised.
export const TOAST = { bump: "Bump! −20 cr", nearMiss: "Near miss +15 cr" };

export function reportTraffic(t, humanDriving, economy, hud) {
  if (humanDriving) {
    for (let i = 0; i < t.bumps; i++) {
      economy.event("bump");
      hud.toast(TOAST.bump, "bad");
    }
  }
  for (let i = 0; i < t.nearMisses; i++) {
    economy.event("nearMiss");
    hud.toast(TOAST.nearMiss, "good");
  }
}
