/**
 * Effects of a save activity have an "Always Apply" option, for targets that succeed too. dnd5e stores it, but its
 * Apply button ignores it and gives every effect to every target.
 */
import { I18N } from "../constants.mjs";

/** Uuids of the actors whose last save against this card succeeded. Not by token: a linked token's roll may not name it. */
export function savedActors(message) {
  const saved = new Set();
  for (const save of message.getAssociatedRolls("save")) { // oldest first
    const [roll] = save.rolls;
    const uuid = save.getAssociatedActor()?.uuid;
    if (!uuid || !roll) continue;
    if (roll.isSuccess || save.system.forceSuccess) saved.add(uuid);
    else if (roll.isFailure) saved.delete(uuid);
  }
  return saved;
}

/** Only save activities have the option: anything else always applies. */
function alwaysApplies(activity, effect) {
  return activity?.effects?.find(e => e.uuid === effect.uuid || e._id === effect.id)?.onSave !== false;
}

/** Runs dnd5e's own Apply once for the targets that get every effect, and once for those that saved. */
export function wrapApplyEffects(apply) {
  return async function (event) {
    const message = this.chatMessage;
    const recorded = this.targetList ?? this.closest("[data-message-id]")?.querySelector("recorded-targets");
    const checked = this.effects.filter(effect => this.effectChecked(effect.uuid));
    const activity = message.getAssociatedActivity();
    const always = checked.filter(effect => alwaysApplies(activity, effect));
    if (!recorded || always.length === checked.length) return apply.call(this, event);

    const saved = savedActors(message);
    const targets = [...recorded.targets].map(uuid => {
      const document = fromUuidSync(uuid, { strict: false });
      return { uuid, name: document?.name, passed: saved.has((document?.actor ?? document)?.uuid) };
    });
    const passed = targets.filter(target => target.passed);
    if (!passed.length) return apply.call(this, event);

    const run = (effects, list) => {
      if (!effects.length || !list.length) return null;
      const { effects: allEffects, targetList } = this;
      this.effects = effects;
      this.targetList = { targets: list.map(({ uuid }) => uuid) };
      try {
        return apply.call(this, event); // reads both before its first pause
      } finally {
        this.effects = allEffects;
        this.targetList = targetList;
      }
    };
    const runs = [run(checked, targets.filter(target => !target.passed)), run(always, passed)].filter(Boolean);
    await Promise.all(runs);
    // Each run toggles the tray when it is set to close by itself, so two of them would leave it open.
    if (runs.length === 2 && game.settings.get("dnd5e", "autoCollapseChatTrays") !== "manual") this.open = false;
    ui.notifications.info(game.i18n.format(`${I18N}.SaveEffects.Skipped`, {
      effects: checked.filter(effect => !always.includes(effect)).map(({ name }) => name).join(", "),
      names: passed.map(({ name }) => name).join(", ")
    }));
  };
}

/** Before the chat log is drawn: its buttons keep the method they were created with. */
export function registerSaveEffects() {
  const tray = customElements.get("effect-application").prototype;
  tray._onApplyEffects = wrapApplyEffects(tray._onApplyEffects);
}
