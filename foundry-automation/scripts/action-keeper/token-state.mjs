import { FLAG_SCOPE, FLAG_KEY } from "./constants.mjs";
import { effectSlots, spendAction, validateExtras } from "./extras.mjs";
import { getExtraActions } from "./settings.mjs";
import { validateCounts, validateState, validateMarker, resetState, toggleSlot, resizeGroup } from "./state.mjs";

/**
 * Per-token Action Keeper data, stored as a single TokenDocument flag: {counts, state, marker, extras}.
 * Writing a token's flags requires "OWNER" Document permission — true for the owning player, and
 * always true for a GM (`TokenDocument#isOwner` returns true unconditionally for GM).
 * All reads validate/recover; all writes are logged narrowly on failure.
 */

function warn(...args) {
  console.warn("Action Keeper |", ...args);
}

function readRaw(tokenDoc) {
  // getFlag and setFlag refuse the scope of a module that isn't active.
  return tokenDoc.flags?.[FLAG_SCOPE]?.[FLAG_KEY] ?? {};
}

export function getCounts(tokenDoc) {
  return validateCounts(readRaw(tokenDoc).counts);
}

export function getState(tokenDoc) {
  return validateState(readRaw(tokenDoc).state, getCounts(tokenDoc));
}

export function getMarker(tokenDoc) {
  return validateMarker(readRaw(tokenDoc).marker);
}

/** The started combat a token takes part in, or null. */
export function combatOf(tokenDoc) {
  return game.combats.find((c) => c.started && c.combatants.some((x) => x.tokenId === tokenDoc.id && x.sceneId === tokenDoc.parent.id)) ?? null;
}

/** Names one turn of a combat: what lasts "until the end of the turn" is compared to it, so it needs no cleaning up. */
function turnKey(tokenDoc) {
  const combat = combatOf(tokenDoc);
  return combat ? `${combat.id}.${combat.round}.${combat.combatant?.id}` : null;
}

export function getExtras(tokenDoc) {
  return validateExtras(readRaw(tokenDoc).extras, turnKey(tokenDoc));
}

/** Extra slots of the moment: from active effects, and from features used this turn. */
export function getExtraSlots(tokenDoc) {
  if (!getExtraActions() || !combatOf(tokenDoc)) return [];
  const { grants, used } = getExtras(tokenDoc);
  return [...effectSlots(tokenDoc.actor?.appliedEffects ?? []), ...grants.filter((g) => g.group !== "movement")]
    .map((slot) => ({ ...slot, available: !used.includes(slot.id) }));
}

async function writeRaw(tokenDoc, patch) {
  const next = { ...readRaw(tokenDoc), ...patch };
  try {
    await tokenDoc.update({ flags: { [FLAG_SCOPE]: { [FLAG_KEY]: next } } });
  } catch (err) {
    warn(`failed to persist token data for "${tokenDoc.name}"`, err);
  }
}

export async function setCount(tokenDoc, group, value) {
  const counts = getCounts(tokenDoc);
  const clamped = validateCounts({ ...counts, [group]: value })[group];
  const state = resizeGroup(getState(tokenDoc), group, clamped);
  await writeRaw(tokenDoc, { counts: { ...counts, [group]: clamped }, state });
}

export async function toggle(tokenDoc, group, index) {
  const patch = { state: toggleSlot(getState(tokenDoc), group, index) };
  // Giving an action back also takes back the attacks that came with it.
  if (group === "main") patch.extras = { ...getExtras(tokenDoc), attacks: { left: 0, turn: "" } };
  await writeRaw(tokenDoc, patch);
}

export async function toggleExtra(tokenDoc, id) {
  const extras = getExtras(tokenDoc);
  const used = extras.used.includes(id) ? extras.used.filter((x) => x !== id) : [...extras.used, id];
  await writeRaw(tokenDoc, { extras: { ...extras, used } });
}

/** Take back the last Dash or other extra movement. */
export async function removeExtraMovement(tokenDoc) {
  const extras = getExtras(tokenDoc);
  const last = extras.grants.findLast((g) => g.group === "movement");
  if (last) await writeRaw(tokenDoc, { extras: { ...extras, grants: extras.grants.filter((g) => g !== last) } });
}

/** One write for everything an activity does: the action it spends and what it gives until the end of the turn. */
export async function recordUse(tokenDoc, { group = null, attacks = 0, grants = [] }) {
  const before = { state: getState(tokenDoc), extras: getExtras(tokenDoc) };
  const { state, extras } = group ? spendAction({ ...before, slots: getExtraSlots(tokenDoc) }, group, attacks) : before;
  if (state === before.state && extras === before.extras && !grants.length) return;
  const turn = turnKey(tokenDoc);
  const added = grants.map(({ group, factor, name }) => ({ id: foundry.utils.randomID(), group, name, turn, ...(factor && { factor }) }));
  await writeRaw(tokenDoc, { state, extras: { ...extras, grants: [...extras.grants, ...added] } });
}

/** Update that makes every slot available again and records the round it was done for. */
export function resetUpdate(tokenDoc, marker) {
  const data = { ...readRaw(tokenDoc), state: resetState(getCounts(tokenDoc)), marker, extras: validateExtras(null, null) };
  return { _id: tokenDoc.id, flags: { [FLAG_SCOPE]: { [FLAG_KEY]: data } } };
}

export function isOwnedByCurrentUser(tokenDoc) {
  return Boolean(tokenDoc?.isOwner);
}
