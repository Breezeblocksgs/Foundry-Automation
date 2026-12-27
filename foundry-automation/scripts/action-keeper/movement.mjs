import { MODULE_ID } from "../constants.mjs";
import { pairOf } from "../mount/mount.mjs";
import { ensureLanguageLoaded, localize } from "./localization.mjs";
import { getLanguage, getLimitMovement } from "./settings.mjs";
import { combatOf, getExtras } from "./token-state.mjs";

const TOLERANCE = 0.1; // same as dnd5e's ruler
const STEP = { ft: 5, m: 1.5 };

/** Same choice of speed as dnd5e's ruler; null for what has no speed, like a group. */
export function speedOf(actor, action) {
  const speeds = actor?.system?.isCreature ? actor.system.attributes?.movement?.speeds : null;
  if (!speeds) return null;
  const type = CONFIG.DND5E.movementTypes[action];
  const speed = speeds[action] ?? 0;
  return !type || type.walkFallback ? Math.max(speed, speeds.walk ?? 0) : speed;
}

/** A mounted pair moves as one creature, with the mount's speed. Only one of the two may be in the combat. */
const unitOf = token => {
  const pair = pairOf(token);
  return { tokens: pair ? [pair.rider, pair.mount] : [token], actor: (pair?.mount ?? token).actor };
};

export const sharesMovement = (token, other) => !!token && unitOf(token).tokens.includes(other);

/** Movement of the turn in the scene's units: base speed, extra from Dash and features, and spent. Null without a speed. */
export function getMovement(token, action = token.movementAction) {
  const { tokens, actor } = unitOf(token);
  const speed = speedOf(actor, action);
  if (speed === null) return null;
  const fighting = tokens.filter(combatOf);
  const grants = fighting.flatMap(t => getExtras(t).grants).filter(g => g.group === "movement");
  const cost = t => t.movementHistory.reduce((total, waypoint) => total + waypoint.cost, 0);
  return {
    inCombat: fighting.length > 0,
    speed,
    extra: grants.reduce((total, { factor }) => total + speed * factor, 0),
    grants,
    spent: Math.max(0, ...fighting.map(cost))
  };
}

/** Splits what is left in bars of 5 ft dashes. The base speed is spent before the extra. */
export function movementBars({ speed, extra, spent }, units, gridDistance) {
  const step = STEP[units] ?? gridDistance;
  const bar = (total, used) => {
    const left = Math.max(0, total - used);
    return {
      total, left: Math.round(left * 100) / 100,
      dashes: Array.from({ length: Math.ceil(total / step) }, (_, i) => (i + 1) * step <= left + TOLERANCE || left >= total)
    };
  };
  return { base: bar(speed, spent), extra: bar(extra, Math.max(0, spent - speed)) };
}

/** preMoveToken, on the client of whoever moves the token. */
export function limitMovement(token, movement, operation) {
  if (game.user.isGM || !getLimitMovement() || operation?.[MODULE_ID]?.follow) return;
  // Undo gives movement back; moves that ignore costs are made by features, not walked.
  if (movement.method === "undo" || movement.constrainOptions?.ignoreCost) return;
  const cost = movement.passed.cost + movement.pending.cost;
  if (!(cost > 0)) return;
  const budget = getMovement(token, movement.passed.waypoints.at(-1)?.action);
  if (!budget?.inCombat) return;
  const left = Math.max(0, budget.speed + budget.extra - budget.spent);
  if (cost <= left + TOLERANCE) return;
  void warnLimit(token, left);
  return false;
}

async function warnLimit(token, left) {
  const language = await ensureLanguageLoaded(getLanguage());
  const text = localize(language, left >= 1 ? "ACTION_KEEPER.MovementTooFar" : "ACTION_KEEPER.MovementSpent");
  ui.notifications.warn(text.replace("{name}", token.name)
    .replace("{left}", `${Math.round(left * 10) / 10} ${token.parent.grid.units}`));
}

/** Changes to when Foundry records and forgets the movement of a turn. */
export function trackMovement() {
  // Foundry only records it for the encounter on display, and there can be more than one.
  const proto = CONFIG.Token.documentClass.prototype;
  const original = proto._shouldRecordMovementHistory;
  proto._shouldRecordMovementHistory = function () { return original.call(this) || !!combatOf(this); };
  // Foundry forgets everyone's at every turn. Here it lasts until the creature's own next turn.
  CONFIG.Combat.documentClass.prototype._clearMovementHistoryOnStartTurn = async function (combatant) {
    const tokens = combatant.token ? unitOf(combatant.token).tokens : [];
    await this.clearMovementHistories(this.combatants.filter(c => tokens.includes(c.token)));
  };
}
