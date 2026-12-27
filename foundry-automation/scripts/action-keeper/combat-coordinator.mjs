import * as tokenState from "./token-state.mjs";
import { getAutoOpen, getAutoClose } from "./settings.mjs";
import { planCombatUpdate } from "./combat-transition.mjs";
import { ActionKeeperApp } from "./action-keeper-app.mjs";
import { getActiveTokenDocument, setActiveToken, pickTokenForCombatStart, registerActiveTokenHooks } from "./active-token.mjs";

function warn(...args) {
  console.warn("Action Keeper |", ...args);
}

/** One client writes: the active GM, or the tokens' owners while no GM is online. */
async function resetCombatantTokens(combat) {
  const updates = new Map();
  // A Set, because a token can be in the same combat more than once.
  for (const token of new Set(combat.combatants.map((c) => c.token))) {
    if (!token || !(game.users.activeGM ? game.user.isActiveGM : token.isOwner)) continue;
    const plan = planCombatUpdate(tokenState.getMarker(token), combat.id, combat.round);
    if (!plan.shouldReset) continue;
    if (!updates.has(token.parent)) updates.set(token.parent, []);
    updates.get(token.parent).push(tokenState.resetUpdate(token, plan.marker));
  }
  for (const [scene, changes] of updates) await scene.updateEmbeddedDocuments("Token", changes);
}

async function onUpdateCombat(combat, changed, _options, _userId) {
  try {
    if (!("round" in changed)) return;
    if (!combat.started) return;

    // Decided apart from the reset, which only one client does.
    const isStart = combat.previous?.round === 0 && combat.combatants.some((c) => c.token?.isOwner);
    if (isStart) {
      const token = pickTokenForCombatStart();
      if (token) setActiveToken(token);
      if (getAutoOpen()) ActionKeeperApp.open();
    }
    await resetCombatantTokens(combat);
    ActionKeeperApp.refreshIfOpen();
  } catch (err) {
    warn("failed to process updateCombat", err);
  }
}

function onDeleteCombat(_combat, _options, _userId) {
  try {
    if (getAutoClose()) ActionKeeperApp.closeIfOpen();
    else ActionKeeperApp.refreshIfOpen();
  } catch (err) {
    warn("failed to process deleteCombat", err);
  }
}

async function reconcileOnReady() {
  try {
    const active = game.combats?.find((c) => c.started) ?? null;
    if (!active) return;
    await resetCombatantTokens(active);
  } catch (err) {
    warn("failed to reconcile on ready", err);
  }
}

function onUpdateToken(tokenDoc, changed) {
  const active = getActiveTokenDocument();
  if (!active || active.id !== tokenDoc.id) return;
  if ("flags" in changed || "name" in changed || "texture" in changed) ActionKeeperApp.refreshIfOpen();
}

export function registerCombatHooks() {
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("deleteCombat", onDeleteCombat);
  Hooks.on("updateToken", onUpdateToken);
  Hooks.once("ready", reconcileOnReady);

  registerActiveTokenHooks();
  Hooks.on("controlToken", () => ActionKeeperApp.refreshIfOpen());
}
