import { MODULE_ID, I18N } from "../constants.mjs";
import { relayError } from "../engine/socket.mjs";
import { factionOf, readFactions, relationOf } from "../factions/factions.mjs";
import { markInstant, removeLater, removeLeftovers } from "./instant-areas.mjs";
import { pickTargets, readTargeting } from "./rules.mjs";
import { chooseTargets } from "./target-picker.mjs";

/** Regions placed by each activity instance, from dnd5e's own hook. */
const placed = new WeakMap();

const emanationOrigin = region => region._source.attachment?.token;

/** Tokens inside any of the regions. Core decides, so walls count as the region's own restriction says. */
function tokensInside(regions) {
  return regions[0].parent.tokens.filter(token => token.actor && regions.some(region =>
    (!region.levels.size || region.levels.has(token.level)) && token.testInsideRegion(region)));
}

function describe(token, { caster, faction, regions }) {
  const { actor } = token;
  const factions = readFactions();
  return {
    token,
    relation: relationOf(factions, factionOf(token, factions), faction),
    isSecret: token.disposition === CONST.TOKEN_DISPOSITIONS.SECRET,
    isSelf: token === caster,
    isOrigin: regions.some(region => emanationOrigin(region) === token.id),
    isCreature: !!actor.system.isCreature,
    isVehicle: actor.type === "vehicle",
    isDead: actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED),
    isSeen: !token.hidden && (game.user.isGM || !!token.object?.isVisible)
  };
}

/** The usage card stores its targets before the area is placed, so it gets the real ones here. */
async function recordTargets(message, tokens) {
  if (!message?.id || !message.canUserModify(game.user, "update")) return;
  const field = message.system.schema?.fields.targets;
  if (field) await message.update({ "system.targets": field.constructor.getDescriptors(tokens) });
}

async function tellGM(activity, unseen, relay) {
  const request = { handler: "areaUnseen", itemUuid: activity.item.uuid, tokenUuids: unseen.map(({ token }) => token.uuid) };
  if (game.users.activeGM?.isSelf) await handleUnseenRelay(request, game.user.id);
  else if (game.users.activeGM) await relay(request);
}

/** GM side: only the GMs learn who else is in the area. The message must be theirs, authors see their own whispers. */
export async function handleUnseenRelay({ itemUuid, tokenUuids }, senderId) {
  const user = game.users.get(senderId);
  const item = typeof itemUuid === "string" ? fromUuidSync(itemUuid) : null;
  if (!user || !item?.actor?.testUserPermission(user, "OWNER") || !Array.isArray(tokenUuids)) throw relayError("Outcome.Failed");
  const names = tokenUuids.filter(uuid => typeof uuid === "string")
    .map(uuid => fromUuidSync(uuid, { strict: false })?.name).filter(Boolean);
  if (!names.length) return;
  const esc = foundry.utils.escapeHTML;
  await ChatMessage.implementation.create({
    whisper: game.users.filter(u => u.isGM).map(u => u.id),
    content: `<p>${game.i18n.format(`${I18N}.AreaTargets.Unseen`, {
      item: esc(item.name), user: esc(user.name), names: esc(names.join(", "))
    })}</p>`
  });
}

/** Targets everyone the activity affects in the areas just placed. */
async function targetArea(activity, regions, message, { relay, hasActions }) {
  if (!regions?.length || regions[0].parent !== canvas.scene) return;
  const targeting = readTargeting(activity, hasActions(activity));
  if (!targeting) return;
  const caster = activity.getUsageToken();
  const faction = factionOf(caster ?? activity.actor.prototypeToken);
  const inside = tokensInside(regions).map(token => describe(token, { caster, faction, regions }));
  const { targets, unseen, ask } = pickTargets(targeting, inside);

  if (unseen.length) tellGM(activity, unseen, relay).catch(err => console.error(`${MODULE_ID} |`, err));
  const chosen = ask ? await chooseTargets(activity, targeting, targets) : targets.map(({ token }) => token);
  if (!targets.length) ui.notifications.info(`${I18N}.AreaTargets.None`, { localize: true });
  canvas.tokens.setTargets(chosen.map(token => token.id), { mode: "replace" });
  await recordTargets(message, chosen);
}

/** Waits for the targets before dnd5e goes on to the attack or damage roll, which read them. */
export function wrapFinalizeUsage(finalize, onPlaced) {
  return async function (config, results) {
    await finalize.call(this, config, results);
    await onPlaced(this, results.templates, results.message);
  };
}

/** The card's Place Template button, which reports its regions only through the hook. */
export function wrapChatAction(onChatAction, onPlaced) {
  return async function (event, target, message) {
    placed.delete(this);
    const result = await onChatAction.call(this, event, target, message);
    await onPlaced(this, placed.get(this), message);
    return result;
  };
}

/**
 * dnd5e locks a card drawn without targets to "selected tokens" on each client. Once the area's targets are stored,
 * it has to choose again.
 */
export function resetTargetMode(message, changed) {
  if (changed.system?.targets && message._targetState) message._targetState.mode = "";
}

/**
 * hasActions(activity): whether this module has actions configured for it.
 * targets, instant: the settings to select targets and to remove instantaneous areas.
 */
export function registerAreas(relay, { hasActions, targets, instant }) {
  const onPlaced = async (activity, regions, message) => {
    try {
      if (targets) await targetArea(activity, regions, message, { relay, hasActions });
    } catch (err) {
      // The spell is already cast: a failure here must not stop its rolls.
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.error(`${I18N}.AreaTargets.Failed`, { localize: true });
    }
    removeLater(regions, relay); // only now: the area stays while the user is choosing
  };
  Hooks.on("dnd5e.postCreateMeasuredTemplate", (activity, regions) => placed.set(activity, regions));
  Hooks.on("updateChatMessage", resetTargetMode);
  if (instant) {
    Hooks.on("dnd5e.createMeasuredTemplate", markInstant);
    removeLeftovers().catch(err => console.error(`${MODULE_ID} |`, err));
  }
  for (const { documentClass } of Object.values(CONFIG.DND5E.activityTypes)) {
    const activity = documentClass.prototype;
    activity._finalizeUsage = wrapFinalizeUsage(activity._finalizeUsage, onPlaced);
    activity.onChatAction = wrapChatAction(activity.onChatAction, onPlaced);
  }
}
