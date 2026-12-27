import { getAutoSpend } from "./settings.mjs";
import { spend } from "./token-state.mjs";

const GROUP_BY_ACTIVATION = { action: "main", bonus: "bonus", reaction: "reaction" };

/** The token whose tracker pays for an activity: the actor's combatant in a started combat, preferring the selected one. */
export function payingToken(actor, combats, sceneId) {
  const tokens = combats.filter((combat) => combat.started)
    .flatMap((combat) => Array.from(combat.combatants))
    .filter((combatant) => combatant.actor?.uuid === actor?.uuid && combatant.token?.isOwner)
    .map((combatant) => combatant.token);
  return tokens.find((token) => token.object?.controlled) ?? tokens.find((token) => token.parent?.id === sceneId) ?? tokens[0] ?? null;
}

/** dnd5e.postUseActivity: runs only for the user who used the activity, once it was paid for. */
export function onPostUseActivity(activity) {
  const group = GROUP_BY_ACTIVATION[activity.activation?.type];
  if (!group || !activity.actor || !getAutoSpend()) return;
  const token = payingToken(activity.actor, game.combats.contents, canvas.scene?.id);
  if (token) spend(token, group);
}
