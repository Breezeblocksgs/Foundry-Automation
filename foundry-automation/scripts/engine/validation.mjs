// Pure decision logic. No Foundry globals: unit-tested with node:test.
import { MODULE_ID, SCHEMA_VERSION } from "../constants.mjs";

const LEGACY_BANDAGE = "bandage.remove-unconscious";

/** Known type + allowed fields only, or null. Used for stored flags and for anything relayed to the GM. */
export function sanitizeAction(raw, types) {
  const type = types.get(raw?.type);
  if (!type) return null;
  const config = type.sanitize(raw);
  if (!config) return null;
  return { type: type.id, ...config };
}

/** Who the activity's actions affect, from its own Activation > Targeting: "self" or the user's "targets". */
export function recipientMode(activity) {
  return activity?.target?.affects?.type === "self" ? "self" : "targets";
}

/** Actions configured for an activity. Reads schema 1 (0.1.0 Bandage profile) as Remove Unconscious. */
export function readActivityActions(flags, activityId, types) {
  const scope = flags?.[MODULE_ID];
  const entry = scope?.activities?.[activityId];
  if (!entry) return [];
  if (scope.schemaVersion === 1) {
    return entry.enabled === true && entry.profile === LEGACY_BANDAGE
      ? [{ type: "removeConditions", conditions: ["unconscious"] }]
      : [];
  }
  if (scope.schemaVersion !== SCHEMA_VERSION || !Array.isArray(entry.actions)) return [];
  return entry.actions.map(a => sanitizeAction(a, types)).filter(Boolean);
}

/**
 * Whole flag scope with one activity's actions replaced, every other activity migrated to the current schema.
 * Empty lists stay as [] (not deleted) so a plain merge update overwrites them.
 */
export function buildFlagScope(flags, activityId, actions, types) {
  const activities = {};
  for (const id of Object.keys(flags?.[MODULE_ID]?.activities ?? {})) {
    activities[id] = { actions: readActivityActions(flags, id, types) };
  }
  activities[activityId] = { actions: actions.map(a => sanitizeAction(a, types)).filter(Boolean) };
  return { schemaVersion: SCHEMA_VERSION, activities };
}
