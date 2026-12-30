// Pure decision logic. No Foundry globals: unit-tested with node:test.

/** Token dispositions, as in CONST.TOKEN_DISPOSITIONS. */
const HOSTILE = -1, FRIENDLY = 1, SECRET = -2;

/** Whether an activity does something to creatures, for areas that leave the target type empty. */
export function affectsCreatures(activity, hasActions = false) {
  const { targetPhase, usage } = activity.metadata ?? {};
  return hasActions
    || !!targetPhase // attack, check and save
    || ["damage", "heal"].includes(activity.type)
    || !!(usage?.applyEffectsInChat && activity.applicableEffects?.length);
}

/**
 * What to look for in the area, from the activity's own Targeting tab, or null when it does not target tokens:
 * Self and Space, or an empty type on an activity that does nothing to creatures.
 */
export function readTargeting(activity, hasActions = false) {
  const { type, count, choice, special } = activity.target?.affects ?? {};
  if (type === "self" || type === "space") return null;
  if (!type && !affectsCreatures(activity, hasActions)) return null;
  return {
    type: type || "creature",
    limit: count > 0 ? count : Infinity,
    // "Willing" and special conditions ("Undead of your choice") are for the user to judge.
    ask: !!choice || type === "willing" || !!special,
    special: special ?? ""
  };
}

/** Friendly and hostile are enemies. Neutral tokens are nobody's enemy, but hostile ones are enemies of theirs. */
function isEnemy(source, other) {
  return (source === HOSTILE && other === FRIENDLY) || (source >= 0 && other === HOSTILE);
}

/** token: { isSelf, disposition, isCreature, isVehicle, isDead } */
export function matchesType(type, token, disposition) {
  if (token.isDead) return false;
  switch (type) {
    case "object": return token.isVehicle;
    case "any":
    case "creatureOrObject": return token.isCreature || token.isVehicle;
    case "ally":
    case "enemy":
      if (!token.isCreature || token.isSelf) return false;
      if (token.disposition === SECRET) return true; // unknown side: reported to the GM, never targeted
      return type === "ally" ? token.disposition === disposition : isEnemy(disposition, token.disposition);
    default: return token.isCreature; // creature, willing and types added by others
  }
}

/**
 * Splits the tokens in the area.
 *   targets: valid ones; unseen: valid ones this user must not learn about; ask: whether the user has to choose.
 * An emanation leaves its origin out unless the user decides otherwise, so it is only offered when choosing.
 */
export function pickTargets({ type, limit, ask }, tokens, disposition) {
  const valid = tokens.filter(token => matchesType(type, token, disposition));
  const isUnseen = token => !token.isSeen || token.disposition === SECRET;
  const seen = valid.filter(token => !isUnseen(token));
  const inside = seen.filter(token => !token.isOrigin);
  const choosing = ask || inside.length > limit;
  const targets = choosing ? seen : inside;
  return { targets, unseen: valid.filter(token => isUnseen(token) && !token.isOrigin), ask: choosing && targets.length > 0 };
}
