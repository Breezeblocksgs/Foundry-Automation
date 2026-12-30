// Pure decision logic. No Foundry globals: unit-tested with node:test.
import { MODULE_ID } from "../constants.mjs";

export const TARGET_SELF = "targetSelf";

/** Whether an activity does something to creatures, for areas that leave the target type empty. */
export function affectsCreatures(activity, hasActions = false) {
  const { targetPhase, usage } = activity.metadata ?? {};
  return hasActions
    || !!targetPhase // attack, check and save
    || ["damage", "heal"].includes(activity.type)
    || !!(usage?.applyEffectsInChat && activity.applicableEffects?.length);
}

/** Whether the caster can be one of the targets of a type, an empty one included. */
export const canTargetSelf = type => !["self", "space", "object", "enemy"].includes(type);

/** Whether the activity uses its item's target instead of its own, as dnd5e does for spells. */
export const inheritsTarget = ({ target }) => !!target?.canOverride && !target.override;

/**
 * What to look for in the area, from the activity's own Targeting tab, or null when it does not target tokens:
 * Self and Space, or an empty type on an activity that does nothing to creatures.
 */
export function readTargeting(activity, hasActions = false) {
  const { type, count, choice, special } = activity.target?.affects ?? {};
  if (type === "self" || type === "space") return null;
  if (!type && !affectsCreatures(activity, hasActions)) return null;
  const { flags } = inheritsTarget(activity) ? activity.item : activity;
  return {
    type: type || "creature",
    limit: count > 0 ? count : Infinity,
    // "Willing" and special conditions ("Undead of your choice") are for the user to judge.
    ask: !!choice || type === "willing" || !!special,
    special: special ?? "",
    self: canTargetSelf(type) && !!flags?.[MODULE_ID]?.[TARGET_SELF]
  };
}

/**
 * "yes", "ask" (only if the user agrees) or null.
 * token: { isSelf, isOrigin, isCreature, isVehicle, isDead, relation }, relation being how its faction feels about the caster's.
 */
export function matchTarget({ type, self }, token) {
  if (token.isDead) return null;
  if (token.isSelf) return self ? "yes" : null;
  const answer = token.isOrigin ? "ask" : "yes"; // an emanation leaves out the creature it comes from
  switch (type) {
    case "object": return token.isVehicle ? answer : null;
    case "any":
    case "creatureOrObject": return token.isCreature || token.isVehicle ? answer : null;
    case "ally":
    case "enemy":
      if (!token.isCreature) return null;
      if (token.relation === "neutral") return "ask";
      return token.relation === (type === "ally" ? "ally" : "hostile") ? answer : null;
    default: return token.isCreature ? answer : null; // creature, willing and types added by others
  }
}

/**
 * Splits the tokens in the area.
 *   targets: valid ones, with `selected`; unseen: valid ones this user must not learn about; ask: whether to choose.
 */
export function pickTargets(targeting, tokens) {
  const valid = tokens.map(token => ({ ...token, match: matchTarget(targeting, token) })).filter(({ match }) => match);
  const isUnseen = token => !token.isSeen || token.isSecret;
  const seen = valid.filter(token => !isUnseen(token));
  const sure = seen.filter(({ match }) => match === "yes");
  const tooMany = sure.length > targeting.limit;
  const ask = seen.length > 0 && (targeting.ask || tooMany || seen.some(({ isOrigin, match }) => match === "ask" && !isOrigin));
  return {
    // With more creatures than allowed the user picks from scratch.
    targets: (ask ? seen : sure).map(token => ({ ...token, selected: token.match === "yes" && !tooMany })),
    unseen: valid.filter(token => isUnseen(token) && !token.isSelf && !token.isOrigin),
    ask
  };
}
