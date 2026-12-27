import { test } from "node:test";
import assert from "node:assert/strict";
import { attacksPerAction, effectSlots, grantsOf, spendAction, validateExtras } from "../scripts/action-keeper/extras.mjs";

const settings = { limitMovement: true, extraActions: true, language: "en" };
const warnings = [];
globalThis.game = {
  user: { isGM: false }, combats: [],
  settings: { get: (_, key) => settings[key] }
};
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.fetch = async () => ({ json: async () => ({ ACTION_KEEPER: { MovementTooFar: "{name} {left}", MovementSpent: "{name} none" } }) });
globalThis.CONFIG = {
  DND5E: { movementTypes: { walk: {}, fly: {}, climb: { walkFallback: true } } },
  Combat: { documentClass: class {} },
  Token: { documentClass: class { _shouldRecordMovementHistory() { return false; } } }
};
const { getMovement, limitMovement, movementBars, trackMovement } = await import("../scripts/action-keeper/movement.mjs");
const { getExtraSlots } = await import("../scripts/action-keeper/token-state.mjs");

const item = (identifier, rest = {}) => ({ name: identifier, type: "feat", system: { identifier }, ...rest });
const haste = { id: "h", name: "Hasted", system: { changes: [] } };
const fresh = () => validateExtras(null, "turn");

test("haste adds one action however many times, under any name, and homebrew effects add their own", () => {
  const renamed = { id: "p", name: "Acelerado", _stats: { duplicateSource: "Actor.a.Item.b.ActiveEffect.DEPrzDiNHOqKj4Hj" } };
  assert.deepEqual(effectSlots([haste, renamed]).map(s => [s.id, s.group]), [["h", "main"]]);
  assert.equal(effectSlots([renamed]).length, 1);
  assert.equal(effectSlots([{ id: "l", name: "Lethargy", system: { changes: [] } }]).length, 0);
  const homebrew = { id: "x", name: "Boon", system: { changes: [
    { key: "flags.foundry-automation.extra.reaction", value: "2" }, { key: "flags.foundry-automation.extra.main", value: "oops" }
  ] } };
  assert.deepEqual(effectSlots([homebrew]).map(s => s.group), ["reaction", "reaction"]);
});

test("the number of attacks follows the features and the fighter level", () => {
  const actor = (ids, fighter = 0) => ({ items: ids.map(id => item(id)), classes: { fighter: { system: { levels: fighter } } } });
  assert.equal(attacksPerAction(actor([])), 1);
  assert.equal(attacksPerAction(actor(["extra-attack"])), 2);
  assert.equal(attacksPerAction(actor(["extra-attack"], 11)), 3);
  assert.equal(attacksPerAction(actor(["extra-attack", "two-extra-attacks", "three-extra-attacks"], 20)), 4);
  assert.equal(attacksPerAction(actor(["thirsting-blade", "devouring-blade"])), 3);
});

test("extra attacks are free, then haste gives one attack only, then nothing is left", () => {
  const slots = effectSlots([haste]);
  let now = { state: { main: [true], bonus: [true], reaction: [true] }, extras: fresh() };
  const attack = () => { now = spendAction({ ...now, slots }, "main", 2); return [now.state.main[0], now.extras.attacks.left, now.extras.used.length]; };
  assert.deepEqual(attack(), [false, 1, 0], "the action");
  assert.deepEqual(attack(), [false, 0, 0], "its extra attack");
  assert.deepEqual(attack(), [false, 0, 1], "haste, without extra attack");
  assert.deepEqual(attack(), [false, 0, 1], "nothing left to spend");
});

test("action surge comes with its own extra attack", () => {
  const slots = [{ id: "surge", group: "main" }];
  const result = spendAction({ state: { main: [false] }, extras: fresh(), slots }, "main", 2);
  assert.deepEqual([result.extras.used, result.extras.attacks.left], [["surge"], 1]);
});

test("what belonged to another turn is dropped", () => {
  const raw = { used: ["h"], grants: [{ id: "g", group: "main", turn: "old" }], attacks: { left: 1, turn: "old" } };
  assert.deepEqual(validateExtras(raw, "new"), { used: ["h"], grants: [], attacks: { left: 0, turn: "new" } });
  assert.equal(validateExtras(raw, "old").grants.length, 1);
  assert.equal(validateExtras(raw, null).attacks.left, 0);
});

test("features give their Dash, half speed or action", () => {
  const use = (i, name = "", actor = {}, type = "utility") =>
    grantsOf({ item: i, name, actor, type }).map(g => [g.group, g.factor, !!g.ask]);
  const dash = [["movement", 1, false]];
  assert.deepEqual(use(item("cunning-action", { system: { identifier: "cunning-action", activities: { size: 3 } } }), "Dash"), dash);
  assert.deepEqual(use(item("cunning-action", { system: { identifier: "cunning-action", activities: { size: 3 } } }), "Hide"), []);
  assert.deepEqual(use(item("cunning-action", { system: { identifier: "cunning-action", activities: { size: 1 } } })), [["movement", 1, true]]);
  assert.deepEqual(use(item("monks-focus"), "Step of the Wind (Focus Point)"), dash);
  assert.deepEqual(use(item("monks-focus"), "Flurry of Blows"), []);
  assert.deepEqual(use(item("adrenaline-rush"), "Adrenaline Rush: Dash", {}, "heal"), dash);
  assert.deepEqual(use(item("second-wind")), []);
  assert.deepEqual(use(item("second-wind"), "", { items: [item("tactical-shift")] }), [["movement", 0.5, false]]);
  assert.deepEqual(use(item("action-surge")), [["main", undefined, false]]);
});

const scene = { id: "scene", grid: { units: "ft", distance: 5 }, tokens: [] };
scene.tokens.get = id => scene.tokens.find(t => t.id === id);
function fighter(id, { speed = 30, walked = [], grants = [], flags = {} } = {}) {
  const token = {
    id, name: id, parent: scene, movementAction: "walk", movementHistory: walked.map(cost => ({ cost })),
    actor: { system: { isCreature: true, attributes: { movement: { speeds: { walk: speed, fly: 0, climb: 0 } } } }, appliedEffects: [haste] },
    flags: { "action-keeper": { data: { extras: { grants } } }, "foundry-automation": flags }
  };
  scene.tokens.push(token);
  return token;
}
const fight = (tokens, started = true) => {
  const combatants = tokens.map(t => ({ id: t.id, tokenId: t.id, sceneId: "scene", token: t }));
  game.combats = [{ id: "c", round: 1, started, combatants, combatant: combatants[0] }];
};
const walk = (token, cost, { action = "walk", ...rest } = {}, operation = {}) =>
  limitMovement(token, { passed: { cost, waypoints: [{ action }] }, pending: { cost: 0 }, ...rest }, operation);
const turn = "c.1.hero";

test("players can't walk farther than what is left, only in combat", () => {
  const hero = fighter("hero", { walked: [0, 5, 15] });
  assert.equal(walk(hero, 60), undefined, "not in combat");
  fight([hero], false);
  assert.equal(walk(hero, 60), undefined, "not started");
  fight([hero]);
  assert.equal(walk(hero, 10), undefined);
  assert.equal(walk(hero, 15), false);
  assert.equal(walk(hero, 10, { pending: { cost: 5 } }), false, "the whole path counts");
  assert.equal(walk(hero, 10, { action: "climb" }), undefined, "climbing falls back to walking");
  assert.equal(walk(hero, 5, { action: "fly" }), false, "no fly speed");
  assert.equal(walk(hero, 0, { action: "displace" }), undefined);
  assert.equal(walk(hero, 60, { method: "undo" }), undefined);
  assert.equal(walk(hero, 60, {}, { "foundry-automation": { follow: true } }), undefined);
  settings.limitMovement = false;
  assert.equal(walk(hero, 60), undefined);
  settings.limitMovement = true;
  game.user.isGM = true;
  assert.equal(walk(hero, 60), undefined);
  game.user.isGM = false;
});

test("a dash adds the speed for this turn and is spent after the base speed", () => {
  const grant = { id: "d", group: "movement", factor: 1, name: "Dash" };
  const hero = fighter("hero", { walked: [40], grants: [{ ...grant, turn }, { ...grant, turn: "c.0.hero" }] });
  fight([hero]);
  const { base, extra } = movementBars(getMovement(hero), "ft", 5);
  assert.deepEqual([base.left, base.dashes.length, base.dashes.some(Boolean)], [0, 6, false]);
  assert.deepEqual([extra.left, extra.dashes.filter(Boolean).length], [20, 4]);
  assert.equal(walk(hero, 20), undefined);
  assert.equal(walk(hero, 25), false);
});

test("a mounted pair spends the mount's speed once", () => {
  const horse = fighter("horse", { speed: 60, flags: { mount: { enabled: true } } });
  const rider = fighter("rider", { walked: [30], flags: { riding: { mount: "horse", elevation: 0 } } });
  fight([rider]);
  for (const token of [horse, rider]) {
    const { speed, spent } = getMovement(token);
    assert.deepEqual([speed, spent], [60, 30], token.id);
  }
});

test("movement is recorded in any started combat, and forgotten when the creature's own turn starts", async () => {
  trackMovement();
  const [a, b] = [fighter("a"), fighter("b")];
  fight([a, b]);
  const record = CONFIG.Token.documentClass.prototype._shouldRecordMovementHistory;
  assert.deepEqual([record.call(a), record.call(fighter("bystander"))], [true, false]);
  let cleared;
  const combat = Object.assign(new CONFIG.Combat.documentClass(), {
    combatants: game.combats[0].combatants, clearMovementHistories: async list => { cleared = list.map(c => c.id); }
  });
  await combat._clearMovementHistoryOnStartTurn(combat.combatants[1]);
  assert.deepEqual(cleared, ["b"]);
});

test("extra slots need a started combat and the setting", () => {
  const hero = fighter("hero");
  fight([hero], false);
  assert.equal(getExtraSlots(hero).length, 0);
  fight([hero]);
  assert.deepEqual(getExtraSlots(hero).map(s => s.available), [true]);
  settings.extraActions = false;
  assert.equal(getExtraSlots(hero).length, 0);
  settings.extraActions = true;
});

test("the panel texts exist in every language", async () => {
  const { readFileSync } = await import("node:fs");
  const keys = lang => Object.keys(JSON.parse(readFileSync(new URL(`../lang/action-keeper/${lang}.json`, import.meta.url))).ACTION_KEEPER).sort();
  for (const lang of ["pt-BR", "es", "de", "ru"]) assert.deepEqual(keys(lang), keys("en"), lang);
});
