import { MODULE_ID } from "../constants.mjs";
import { GROUPS } from "./constants.mjs";
import { spendSlot } from "./state.mjs";

/** Pure rules: what features, spells and items add to a creature's turn. */

/** Haste and Potion of Speed effects of the SRD and the Player's Handbook, whatever their name was translated to. */
const HASTE_EFFECTS = new Set(["NEFWcyysYgsE6de3", "DEPrzDiNHOqKj4Hj", "PXMOx6wnEh05eAKY"]);
const HASTE_NAME = /^(haste|hasted|hastened)$/i;
/** For any other effect: a change with this key and the number of slots to add. */
const EXTRA_KEY = new RegExp(`^flags\\.${MODULE_ID}\\.extra\\.(${GROUPS.join("|")})$`);
const MAX_PER_CHANGE = 5;

const isHaste = effect => HASTE_NAME.test(effect.name)
  || [effect._stats?.compendiumSource, effect._stats?.duplicateSource].some(uuid => HASTE_EFFECTS.has(uuid?.split(".").at(-1)));

/** Slots that exist for as long as the effects do. `oneAttack`: this action never includes Extra Attack. */
export function effectSlots(effects) {
  const slots = [];
  const haste = effects.find(isHaste); // the same benefit twice doesn't stack
  if (haste) slots.push({ id: haste.id, group: "main", name: haste.name, oneAttack: true });
  for (const effect of effects) {
    for (const { key, value } of effect.system?.changes ?? effect.changes ?? []) {
      const group = EXTRA_KEY.exec(key)?.[1];
      const amount = group ? Math.min(MAX_PER_CHANGE, Math.floor(Number(value)) || 0) : 0;
      for (let i = 0; i < amount; i++) slots.push({ id: `${effect.id}-${group}-${i}`, group, name: effect.name });
    }
  }
  return slots;
}

const identifierOf = item => item?.system?.identifier || item?.identifier;
const owns = (actor, ...identifiers) => !!actor?.items?.some(item => identifiers.includes(identifierOf(item)));

/** Attacks included in one Attack action. Thirsting Blade counts for any weapon, not just the pact weapon. */
export function attacksPerAction(actor) {
  const fighter = actor?.classes?.fighter?.system?.levels ?? 0;
  if (owns(actor, "three-extra-attacks")) return 4;
  if (owns(actor, "extra-attack")) { // the 2014 Fighter feature grows with the level
    if (fighter >= 20) return 4;
    if (fighter >= 11) return 3;
  }
  if (owns(actor, "two-extra-attacks", "devouring-blade")) return 3;
  return owns(actor, "extra-attack", "thirsting-blade") ? 2 : 1;
}

export const isWeaponAttack = activity => activity.type === "attack" && activity.item?.type === "weapon";

/** Features that let a creature Dash with its bonus action. */
export const canBonusDash = actor => owns(actor, "cunning-action", "step-of-the-wind", "monks-focus", "adrenaline-rush")
  || !!actor?.appliedEffects?.some(effect => /expeditious retreat/i.test(effect.name));

/** Features that also let their owner move up to half their speed: used item, activity name, feature needed. */
const HALF_SPEED = [
  { item: "second-wind", needs: "tactical-shift" },
  { item: "rage", needs: "instinctive-pounce" },
  { item: "brutal-strike", activity: /forceful blow/i },
  { item: "cunning-strike", activity: /withdraw/i }
];

/**
 * What using an activity gives until the end of the turn. `factor` is a share of the speed.
 * `ask`: the feature can be a Dash or something else, and nothing in it tells which.
 */
export function grantsOf(activity) {
  const { item, actor } = activity;
  const identifier = identifierOf(item);
  const name = item?.name ?? "";
  if (identifier === "action-surge") return [{ group: "main", name }];
  if (/\bdash\b/i.test(activity.name ?? "") || /^dash$/i.test(name)
    || (identifier === "monks-focus" && /step of the wind/i.test(activity.name))
    || (identifier === "expeditious-retreat" && activity.type === "utility")) return [{ group: "movement", factor: 1, name }];
  // The 2014 versions are one activity for Dash, Disengage and Hide.
  if (identifier === "step-of-the-wind" || (identifier === "cunning-action" && item.system.activities?.size === 1)) {
    return [{ group: "movement", factor: 1, name, ask: true }];
  }
  return HALF_SPEED.some(f => f.item === identifier && (!f.needs || owns(actor, f.needs)) && (!f.activity || f.activity.test(activity.name)))
    ? [{ group: "movement", factor: 0.5, name }] : [];
}

/** Stored extras, without what belonged to another turn. */
export function validateExtras(raw, turn) {
  const list = value => Array.isArray(value) ? value : [];
  return {
    used: list(raw?.used).filter(id => typeof id === "string"),
    grants: list(raw?.grants).filter(g => g?.turn === turn && !!turn && (g.group === "movement" ? g.factor > 0 : GROUPS.includes(g.group))),
    attacks: { left: raw?.attacks?.turn === turn && turn ? Math.max(0, Number(raw.attacks.left) || 0) : 0, turn: turn ?? "" }
  };
}

/** Regular slots are spent first, then the extra ones. Attacks left over from the Attack action cost nothing. */
export function spendAction({ state, extras, slots }, group, attacks = 0) {
  if (attacks && extras.attacks.left > 0) {
    return { state, extras: { ...extras, attacks: { ...extras.attacks, left: extras.attacks.left - 1 } } };
  }
  const next = spendSlot(state, group);
  const extra = next === state ? slots.find(s => s.group === group && !extras.used.includes(s.id)) : null;
  if (next === state && !extra) return { state, extras };
  const left = attacks && !extra?.oneAttack ? attacks - 1 : 0;
  return {
    state: next,
    extras: {
      ...extras,
      used: extra ? [...extras.used, extra.id] : extras.used,
      attacks: attacks ? { ...extras.attacks, left } : extras.attacks
    }
  };
}
