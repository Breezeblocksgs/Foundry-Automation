import * as tokenState from "./token-state.mjs";
import { getAutoOpen, getAutoClose } from "./settings.mjs";
import { planCombatUpdate } from "./combat-transition.mjs";
import { ActionKeeperApp } from "./action-keeper-app.mjs";
import { sharesMovement } from "./movement.mjs";
import { getActiveTokenDocument, setActiveToken, pickTokenForCombatStart, registerActiveTokenHooks } from "./active-token.mjs";

function warn(...args) {
  console.warn("Action Keeper |", ...args);
}

/** One feature can change several documents at once. */
const refresh = foundry.utils.debounce(() => ActionKeeperApp.refreshIfOpen(), 50);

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
    if (!combat.started) return;
    if (!("round" in changed)) {
      if ("turn" in changed) ActionKeeperApp.refreshIfOpen(); // what lasted until the end of the turn is gone
      return;
    }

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
  if ("flags" in changed || "name" in changed || "texture" in changed || "movementAction" in changed) ActionKeeperApp.refreshIfOpen();
}

/** The effects, items or speed of the panel's creature (or its mount) changed. */
function onActorChange(document) {
  const actor = document.actor ?? document;
  if (actor && getActiveTokenDocument()?.parent.tokens.some((t) => t.actor === actor && sharesMovement(getActiveTokenDocument(), t))) refresh();
}

export function registerCombatHooks() {
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("deleteCombat", onDeleteCombat);
  Hooks.on("updateToken", onUpdateToken);
  // Fires on every client when a token walks, undoes a walk, or starts its turn.
  Hooks.on("recordToken", (token) => {
    if (sharesMovement(getActiveTokenDocument(), token)) refresh();
  });
  for (const action of ["create", "update", "delete"]) {
    Hooks.on(`${action}ActiveEffect`, onActorChange);
    Hooks.on(`${action}Item`, onActorChange);
  }
  Hooks.on("updateActor", onActorChange);
  Hooks.once("ready", reconcileOnReady);

  registerActiveTokenHooks();
  Hooks.on("controlToken", () => ActionKeeperApp.refreshIfOpen());
}
