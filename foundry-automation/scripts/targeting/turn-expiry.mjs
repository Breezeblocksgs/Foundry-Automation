/**
 * dnd5e ends an effect lasting until the start or end of someone's turn at anybody's turn when the effect has no combat
 * of its own: it was applied before the combat began, or that combat was deleted. Here it waits for the right creature.
 */
export function wrapIsExpiryEvent(isExpiryEvent) {
  return function (event, context = {}) {
    const expires = isExpiryEvent.call(this, event, context);
    const special = this.specialDuration;
    if (!expires || !special || this.start?.combat || !["turnStart", "turnEnd"].includes(event)) return expires;
    const combat = context.combat ?? game.combat;
    const actor = special.startsWith("target") ? this.actor : this.getSourceActor();
    const [combatant] = (actor && combat?.getCombatantsByActor(actor)) ?? [];
    if (!combatant) return expires; // no turn to wait for
    return special.endsWith("Start") ? combat.combatant === combatant : combat.previous?.combatantId === combatant.id;
  };
}

export function registerTurnExpiry() {
  const effect = CONFIG.ActiveEffect.documentClass.prototype;
  effect.isExpiryEvent = wrapIsExpiryEvent(effect.isExpiryEvent);
}
