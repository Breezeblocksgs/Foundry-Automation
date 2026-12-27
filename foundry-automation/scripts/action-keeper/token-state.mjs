import { FLAG_SCOPE, FLAG_KEY } from "./constants.mjs";
import { validateCounts, validateState, validateMarker, resetState, spendSlot, toggleSlot, resizeGroup } from "./state.mjs";

/**
 * Per-token Action Keeper data, stored as a single TokenDocument flag: {counts, state, marker}.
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
  const state = toggleSlot(getState(tokenDoc), group, index);
  await writeRaw(tokenDoc, { state });
}

/** Mark the first available slot of a group as used; nothing happens when they are all used. */
export async function spend(tokenDoc, group) {
  const state = getState(tokenDoc);
  const next = spendSlot(state, group);
  if (next !== state) await writeRaw(tokenDoc, { state: next });
}

/** Update that makes every slot available again and records the round it was done for. */
export function resetUpdate(tokenDoc, marker) {
  const data = { ...readRaw(tokenDoc), state: resetState(getCounts(tokenDoc)), marker };
  return { _id: tokenDoc.id, flags: { [FLAG_SCOPE]: { [FLAG_KEY]: data } } };
}

export function isOwnedByCurrentUser(tokenDoc) {
  return Boolean(tokenDoc?.isOwner);
}
