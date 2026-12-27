import { attacksPerAction, grantsOf, isWeaponAttack } from "./extras.mjs";
import { ensureLanguageLoaded, localize } from "./localization.mjs";
import { getAutoSpend, getExtraActions, getLanguage } from "./settings.mjs";
import { recordUse } from "./token-state.mjs";

const GROUP_BY_ACTIVATION = { action: "main", bonus: "bonus", reaction: "reaction" };

/** The token whose tracker pays for an activity: the actor's combatant in a started combat, preferring the selected one. */
export function payingToken(actor, combats, sceneId) {
  const tokens = combats.filter((combat) => combat.started)
    .flatMap((combat) => Array.from(combat.combatants))
    .filter((combatant) => combatant.actor?.uuid === actor?.uuid && combatant.token?.isOwner)
    .map((combatant) => combatant.token);
  return tokens.find((token) => token.object?.controlled) ?? tokens.find((token) => token.parent?.id === sceneId) ?? tokens[0] ?? null;
}

const findPayingToken = (actor) => actor && payingToken(actor, game.combats.contents, canvas.scene?.id);

async function confirmDash(name) {
  const language = await ensureLanguageLoaded(getLanguage());
  const t = (key) => localize(language, `ACTION_KEEPER.${key}`);
  return foundry.applications.api.DialogV2.confirm({
    window: { title: name },
    content: `<p>${t("DashQuestion")}</p>`,
    yes: { label: t("Dash"), icon: "fa-solid fa-person-running" },
    no: { label: t("DashOther") },
    rejectClose: false,
  });
}

/** Take the Dash action with a main or bonus action. */
export function dash(token, group, name) {
  return recordUse(token, { group: getAutoSpend() ? group : null, grants: [{ group: "movement", factor: 1, name }] });
}

/** dnd5e.postUseActivity: runs only for the user who used the activity, once it was paid for. */
export async function onPostUseActivity(activity) {
  const token = findPayingToken(activity.actor);
  if (!token) return;
  const group = getAutoSpend() ? GROUP_BY_ACTIVATION[activity.activation?.type] : null;
  const grants = grantsOf(activity).filter((grant) => grant.group === "movement" || getExtraActions());
  const attacks = group === "main" && getExtraActions() && isWeaponAttack(activity) ? attacksPerAction(activity.actor) : 0;
  const asking = grants.some((grant) => grant.ask);
  await recordUse(token, { group, attacks, grants: asking ? [] : grants });
  if (asking && await confirmDash(activity.item.name)) await recordUse(token, { grants });
}

/** createChatMessage: Argon's buttons for the standard actions (Dash, Dodge...) only post a card, so that is the only sign of them. */
export function onCreateChatMessage(message, _options, userId) {
  if (userId !== game.user.id || !message.content?.includes("item-card")) return;
  const card = new DOMParser().parseFromString(message.content, "text/html").querySelector(".item-card");
  if (!card || card.matches("[data-item-id], [data-item-uuid]")) return; // a real item, already counted when used
  const title = card.querySelector(".title")?.textContent.trim();
  const actions = foundry.utils.getProperty(game.i18n.translations, "enhancedcombathud-dnd5e.items") ?? {};
  const action = Object.keys(actions).find((key) => game.i18n.localize(`enhancedcombathud-dnd5e.items.${key}.name`) === title);
  const token = action && findPayingToken(ChatMessage.getSpeakerActor(message.speaker));
  if (!token) return;
  if (action === "dash") void dash(token, "main", title);
  else if (getAutoSpend()) void recordUse(token, { group: "main" });
}
