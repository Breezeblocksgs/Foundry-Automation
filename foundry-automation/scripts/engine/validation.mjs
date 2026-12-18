// Pure decision logic. No Foundry globals: unit-tested with node:test.
import { MODULE_ID, SCHEMA_VERSION } from "../constants.mjs";

/** Profile id configured for this activity, or null if unflagged/disabled/unknown. */
export function readActivityProfile(flags, activityId, knownProfiles) {
  const scope = flags?.[MODULE_ID];
  if (scope?.schemaVersion !== SCHEMA_VERSION) return null;
  const entry = scope.activities?.[activityId];
  if (entry?.enabled !== true || typeof entry.profile !== "string") return null;
  return knownProfiles.has(entry.profile) ? entry.profile : null;
}

/**
 * Activity must spend exactly one use of its own item, unscaled.
 * Returns { ok, index } where index is the consumption target index of that item-uses target.
 */
export function checkActivityConsumption(activity) {
  const item = activity?.item;
  const consumption = activity?.consumption;
  if (!item || !consumption) return { ok: false };
  const targets = Array.from(consumption.targets ?? []);
  const own = targets
    .map((t, index) => ({ t, index }))
    .filter(({ t }) => t.type === "itemUses" && (!t.target || t.target === item.id));
  if (own.length !== 1) return { ok: false };
  const { t, index } = own[0];
  if (String(t.value ?? "").trim() !== "1") return { ok: false };
  if (consumption.scaling?.allowed) return { ok: false };
  if (!(Number(item.system?.uses?.max) >= 1)) return { ok: false };
  return { ok: true, index };
}

/** Did the usage config keep the item-uses target selected for consumption? */
export function consumeSelected(consume, index) {
  if (consume === true) return true;
  if (!consume || typeof consume !== "object") return false;
  if (consume.resources === true) return true;
  return Array.isArray(consume.resources) && consume.resources.includes(index);
}

export function doseState(item) {
  const uses = item.system.uses;
  return {
    max: Number(uses.max),
    spent: Number(uses.spent) || 0,
    quantity: Number(item.system.quantity) || 0,
    autoDestroy: !!uses.autoDestroy
  };
}

function remaining({ max, spent, quantity, autoDestroy }) {
  return autoDestroy ? (quantity - 1) * max + (max - spent) : max - spent;
}

/** Doses spent by committed dnd5e consumption `updates` for this item (see dnd5e consumeItemUses). */
export function dosesConsumed(baseline, itemId, updates) {
  const before = remaining(baseline);
  if (updates?.delete?.includes(itemId)) return before;
  const entry = updates?.item?.find(u => u._id === itemId);
  if (!entry) return 0;
  const spent = entry["system.uses.spent"] ?? entry.system?.uses?.spent ?? baseline.spent;
  const quantity = entry["system.quantity"] ?? entry.system?.quantity ?? baseline.quantity;
  return before - remaining({ ...baseline, spent: Number(spent), quantity: Number(quantity) });
}
