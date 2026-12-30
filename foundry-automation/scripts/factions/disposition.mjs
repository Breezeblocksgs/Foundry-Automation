/**
 * Factions replace the token's disposition. Core and dnd5e still read `disposition`, so it is computed from the
 * factions instead of rewriting their rules: border colors, Bloodied, movement through creatures and areas that only
 * affect allies or enemies. The stored value is never changed, and only its Secret option still counts.
 */
import { MODULE_ID } from "../constants.mjs";
import { factionOf, forgetFactions, readFactions, relationOf } from "./factions.mjs";

const SECRET = -2, FRIENDLY = 1;
const DISPOSITIONS = { hostile: -1, neutral: 0, ally: FRIENDLY };

/** Whose eyes dispositions are computed from; null: the player characters' faction. */
let viewpoint = null;

/** Runs a synchronous function with dispositions as seen by a faction. `self` is always friendly to itself. */
export function fromViewpoint(faction, self, fn) {
  const previous = viewpoint;
  viewpoint = { faction, self };
  try {
    return fn();
  } finally {
    viewpoint = previous;
  }
}

export function dispositionOf(token) {
  if (viewpoint?.self === token) return FRIENDLY;
  if (token._source.disposition === SECRET) return SECRET;
  const data = readFactions();
  return DISPOSITIONS[relationOf(data, factionOf(token, data), viewpoint?.faction ?? data.defaults.character)];
}

export function wrapPrepareBaseData(prepare) {
  return function () {
    prepare.call(this);
    Object.defineProperty(this, "disposition", {
      configurable: true, enumerable: true, get: () => dispositionOf(this), set() {}
    });
  };
}

/** dnd5e: creatures with the mover's disposition never block it or slow it down. */
export function wrapOccupied(isOccupied) {
  return function (gridSpace, token, options) {
    return fromViewpoint(factionOf(token.document), token.document, () => isOccupied.call(this, gridSpace, token, options));
  };
}

/** dnd5e: which dispositions an area's behavior affects. Stored as the caster sees them, with whose view it is. */
export function wrapCreateBehaviorData(create) {
  return function (activity, context = {}) {
    const caster = context.token ?? activity.actor?.token ?? activity.actor?.prototypeToken;
    const data = create.call(this, activity, { ...context, token: { disposition: FRIENDLY } });
    if (data && caster) foundry.utils.setProperty(data, `flags.${MODULE_ID}.viewpoint`, factionOf(caster));
    return data;
  };
}

/** dnd5e: whether such a behavior affects a token. Behaviors a GM made by hand keep the players' view. */
export function wrapBehaviorTest(test) {
  return function (token, ...args) {
    const faction = this.parent?.flags?.[MODULE_ID]?.viewpoint;
    return faction ? fromViewpoint(faction, null, () => test.call(this, token, ...args)) : test.call(this, token, ...args);
  };
}

const setFaction = (token, faction) => foundry.utils.setProperty(token, `flags.${MODULE_ID}.faction`, faction);
const actorToken = actor => actor.isToken ? actor.token : actor.prototypeToken;

/** Summons that match their summoner's disposition join its faction. */
function onSummonToken(activity, _profile, tokenData) {
  if (activity.match.disposition && activity.actor) setFaction(tokenData, factionOf(actorToken(activity.actor)));
}

/** dnd5e keeps the disposition of a transformed creature, so it also keeps its faction. */
function onTransformActor(actor, _source, data) {
  setFaction(data.prototypeToken, factionOf(actorToken(actor)));
}

const refresh = token => token?.renderFlags.set({ refreshState: true }); // the border

export function refreshFactions() {
  forgetFactions();
  if (canvas?.ready) canvas.tokens.placeables.forEach(refresh);
}

export function registerFactions() {
  const wrap = (object, name, wrapper) => { object[name] = wrapper(object[name]); };
  wrap(CONFIG.Token.documentClass.prototype, "prepareBaseData", wrapPrepareBaseData);
  const layer = CONFIG.Canvas.layers.tokens.layerClass.prototype;
  wrap(layer, "isOccupiedGridSpaceBlocking", wrapOccupied);
  wrap(layer, "isOccupiedGridSpaceDifficult", wrapOccupied);
  const { applyActiveEffect, difficultTerrain } = CONFIG.DND5E.activityBehaviorTypes;
  for (const { model } of [applyActiveEffect, difficultTerrain]) wrap(model.prototype, "createBehaviorData", wrapCreateBehaviorData);
  const models = CONFIG.RegionBehavior.dataModels;
  wrap(models["dnd5e.applyActiveEffect"].prototype, "_evaluateConditions", wrapBehaviorTest);
  wrap(models["dnd5e.difficultTerrain"].prototype, "_getTerrainEffects", wrapBehaviorTest);
  Hooks.on("dnd5e.summonToken", onSummonToken);
  Hooks.on("dnd5e.transformActor", onTransformActor);
  Hooks.on("updateToken", (token, changed) => { if (changed.flags?.[MODULE_ID]) refresh(token.object); });
}
