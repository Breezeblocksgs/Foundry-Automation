import { MODULE_ID } from "../constants.mjs";
import { TargetTrackerApp } from "../ui/target-tracker-app.mjs";
import { createTargetMemory } from "./target-memory.mjs";

const CHANNEL = `module.${MODULE_ID}`;

/** GMs only: what each player's tokens target, as [token id, target ids]. { user id: Map } */
const players = new Map();
let sceneId = null;

const memory = createTargetMemory({
  current: () => Array.from(game.user.targets, token => token.id),
  apply: ids => canvas.tokens.setTargets(ids.filter(id => canvas.tokens.get(id)), { mode: "replace" }),
  changed: () => {
    share();
    TargetTrackerApp.refresh();
  }
});

/** GMs can look at a player's token, and the targets of each token are only known by whoever plays it. */
function share() {
  if (game.ready && !game.user.isGM) game.socket.emit(CHANNEL, { kind: "targets", targets: memory.all() });
}

/** The players' targets for a token, by user. Only from users who own it. */
function playerTargets(token) {
  if (!game.user.isGM) return [];
  return [...players].filter(([id]) => token.testUserPermission(game.users.get(id), "OWNER"))
    .map(([userId, targets]) => ({ userId, ids: targets.get(token.id) ?? [] }));
}

/** What the window shows: the selected token, and the tokens it targets. */
export function trackedTargets() {
  const token = canvas.tokens?.get(memory.active)?.document;
  if (!token) return { token: null, targets: [] };
  const ids = new Set([...memory.of(token.id), ...playerTargets(token).flatMap(({ ids }) => ids)]);
  return { token, targets: [...ids].map(id => canvas.tokens.get(id)?.document).filter(Boolean) };
}

export function untarget(targetId) {
  const { token } = trackedTargets();
  if (!token) return;
  for (const { userId, ids } of playerTargets(token)) {
    if (ids.includes(targetId)) game.socket.emit(CHANNEL, { kind: "untarget", userId, tokenId: token.id, targetId });
  }
  if (memory.of(token.id).includes(targetId)) memory.remove(token.id, targetId);
}

export function onMessage(message, senderId) {
  const sender = game.users.get(senderId);
  if (!sender) return;
  if (message?.kind === "targets" && game.user.isGM && Array.isArray(message.targets)) {
    players.set(senderId, new Map(message.targets));
    TargetTrackerApp.refresh();
  }
  // Only a GM may change what somebody else targets.
  else if (message?.kind === "untarget" && sender.isGM && message.userId === game.user.id) memory.remove(message.tokenId, message.targetId);
  else if (message?.kind === "askTargets" && sender.isGM) share();
}

function onControlToken(token, controlled) {
  const selected = () => canvas.tokens?.controlled ?? [];
  if (controlled) {
    // Adding tokens to a selection keeps the targets of the first one.
    if (!selected().some(({ id }) => id === memory.active)) memory.select(token.id);
    return;
  }
  // Foundry releases the old selection before it makes the new one, so look once that is over.
  queueMicrotask(() => {
    if (!selected().some(({ id }) => id === memory.active)) memory.select(selected()[0]?.id);
  });
}

function onCanvasReady() {
  // Also runs when the same scene is drawn again, which must not lose anything.
  if (sceneId !== canvas.scene?.id) memory.reset();
  sceneId = canvas.scene?.id;
  memory.select(canvas.tokens.controlled[0]?.id);
}

function onUpdateCombat(combat, changed) {
  if (!("round" in changed) || !combat.started || combat.previous?.round !== 0) return;
  if (!game.user.isGM && !combat.combatants.some(({ token }) => token?.isOwner)) return;
  if (!memory.active) memory.select(game.user.character?.getActiveTokens()[0]?.id);
  TargetTrackerApp.open();
}

/** Call on init. */
export function registerTargetTracker() {
  Hooks.on("getSceneControlButtons", ({ tokens }) => {
    if (!tokens) return;
    tokens.tools[`${MODULE_ID}-target-tracker`] = {
      name: `${MODULE_ID}-target-tracker`,
      order: Object.keys(tokens.tools).length + 1,
      title: "FOUNDRY_AUTOMATION.TargetTracker.Title",
      icon: "fa-solid fa-crosshairs",
      button: true,
      onChange: () => TargetTrackerApp.toggle()
    };
  });
  Hooks.on("controlToken", onControlToken);
  Hooks.on("targetToken", user => { if (user === game.user) memory.record(); });
  Hooks.on("deleteToken", token => { if (token.parent?.id === sceneId) memory.forget(token.id); });
  Hooks.on("canvasReady", onCanvasReady);
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("deleteCombat", () => { if (!game.combats.some(combat => combat.started)) TargetTrackerApp.close(); });
  Hooks.on("userConnected", (user, connected) => {
    if (!connected && players.delete(user.id)) TargetTrackerApp.refresh();
  });
  Hooks.once("ready", () => {
    game.socket.on(CHANNEL, onMessage);
    if (game.user.isGM) game.socket.emit(CHANNEL, { kind: "askTargets" });
    else share();
  });
}
