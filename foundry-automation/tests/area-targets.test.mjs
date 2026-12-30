import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { affectsCreatures, matchesType, pickTargets, readTargeting } from "../scripts/targeting/rules.mjs";
import { handleUnseenRelay, registerAreaTargets, resetTargetMode } from "../scripts/targeting/area-targets.mjs";

const HOSTILE = -1, NEUTRAL = 0, FRIENDLY = 1, SECRET = -2;
const activity = (affects, { type = "save", metadata = { targetPhase: "pre" }, ...rest } = {}) =>
  ({ type, metadata, target: { affects, template: { type: "sphere" } }, ...rest });
const token = (name, data = {}) =>
  ({ name, disposition: HOSTILE, isCreature: true, isSeen: true, isSelf: false, isOrigin: false, isDead: false, isVehicle: false, ...data });
const names = list => list.map(({ name }) => name);

test("self and space never select tokens", () => {
  assert.equal(readTargeting(activity({ type: "self" })), null);
  assert.equal(readTargeting(activity({ type: "space", count: 3 })), null);
});

test("an empty type means creatures only when the activity does something to them", () => {
  assert.equal(readTargeting(activity({ type: "" })).type, "creature");
  const utility = { type: "utility", metadata: { targetPhase: "", usage: { applyEffectsInChat: true } } };
  assert.equal(readTargeting(activity({}, utility)), null);
  assert.equal(readTargeting(activity({}, { ...utility, applicableEffects: [{}] })).type, "creature");
  assert.equal(readTargeting(activity({}, utility), true).type, "creature", "has actions of this module");
  assert.equal(affectsCreatures(activity({}, { ...utility, type: "heal" })), true);
  const enchant = { type: "enchant", metadata: { usage: { applyEffectsInChat: false } }, applicableEffects: [{}] };
  assert.equal(affectsCreatures(activity({}, enchant)), false, "enchantments go on items");
});

test("amount limits, and choice, willing and special conditions ask", () => {
  assert.deepEqual(readTargeting(activity({ type: "enemy", count: 3 })), { type: "enemy", limit: 3, ask: false, special: "" });
  assert.equal(readTargeting(activity({ type: "creature", count: null })).limit, Infinity);
  assert.equal(readTargeting(activity({ type: "creature", choice: true })).ask, true);
  assert.equal(readTargeting(activity({ type: "willing" })).ask, true);
  assert.equal(readTargeting(activity({ type: "creature", special: "Undead" })).ask, true);
});

test("allies and enemies follow the caster's disposition", () => {
  const match = (type, own, other, data) => matchesType(type, token("x", { disposition: other, ...data }), own);
  for (const side of [FRIENDLY, NEUTRAL, HOSTILE]) assert.equal(match("ally", side, side), true);
  assert.equal(match("enemy", FRIENDLY, HOSTILE), true);
  assert.equal(match("enemy", HOSTILE, FRIENDLY), true);
  assert.equal(match("enemy", NEUTRAL, HOSTILE), true);
  assert.equal(match("enemy", FRIENDLY, NEUTRAL), false);
  assert.equal(match("enemy", HOSTILE, NEUTRAL), false);
  assert.equal(match("ally", FRIENDLY, FRIENDLY, { isSelf: true }), false, "you are not your own ally");
});

test("creatures, objects and the dead", () => {
  const vehicle = token("cart", { isCreature: false, isVehicle: true });
  const match = (type, t) => matchesType(type, t, FRIENDLY);
  assert.deepEqual(["creature", "object", "creatureOrObject", "any"].map(type => match(type, vehicle)), [false, true, true, true]);
  assert.deepEqual(["creature", "object", "creatureOrObject", "any"].map(type => match(type, token("orc"))), [true, false, true, true]);
  assert.equal(match("creature", token("corpse", { isDead: true })), false);
  assert.equal(match("creature", token("party", { isCreature: false })), false);
  assert.equal(match("creature", token("me", { isSelf: true })), true, "your own fireball burns you");
});

test("only asks when there is a real choice", () => {
  const two = [token("a"), token("b")];
  assert.equal(pickTargets({ type: "creature", limit: 2, ask: false }, two, FRIENDLY).ask, false);
  assert.equal(pickTargets({ type: "creature", limit: 1, ask: false }, two, FRIENDLY).ask, true);
  assert.equal(pickTargets({ type: "creature", limit: Infinity, ask: true }, [], FRIENDLY).ask, false);
});

test("an emanation leaves its origin out, but offers it when choosing", () => {
  const list = [token("me", { isSelf: true, isOrigin: true, disposition: FRIENDLY }), token("orc")];
  assert.deepEqual(names(pickTargets({ type: "creature", limit: Infinity, ask: false }, list, FRIENDLY).targets), ["orc"]);
  assert.deepEqual(names(pickTargets({ type: "creature", limit: Infinity, ask: true }, list, FRIENDLY).targets), ["me", "orc"]);
  assert.equal(pickTargets({ type: "creature", limit: 1, ask: false }, list, FRIENDLY).ask, false, "the origin does not count");
});

test("unseen and secret creatures are only reported, and only when they would be valid", () => {
  const list = [token("orc"), token("ghost", { isSeen: false }), token("spy", { disposition: SECRET }), token("pal", { isSeen: false, disposition: FRIENDLY })];
  const { targets, unseen } = pickTargets({ type: "enemy", limit: Infinity, ask: false }, list, FRIENDLY);
  assert.deepEqual(names(targets), ["orc"]);
  assert.deepEqual(names(unseen), ["ghost", "spy"]);
});

/* A small Foundry: one scene, one user, and an activity class that behaves like dnd5e's. */
function world({ isGM = false, gmOnline = true } = {}) {
  const hooks = {}, relayed = [], targeted = [], errors = [];
  const tokens = [];
  const scene = { tokens };
  const add = (id, { level = "ground", inside = true, visible = true, hidden = false, disposition = HOSTILE } = {}) => {
    const doc = {
      id, uuid: `Token.${id}`, name: id, level, hidden, disposition, object: { isVisible: visible },
      actor: { type: "npc", system: { isCreature: true }, statuses: new Set() },
      testInsideRegion: () => inside
    };
    tokens.push(doc);
    return doc;
  };
  const region = { parent: scene, levels: new Set(["ground"]), _source: { attachment: { token: null } } };
  class Activity {
    constructor(affects) {
      Object.assign(this, activity(affects), { item: { uuid: "Item.i" }, actor: { prototypeToken: { disposition: FRIENDLY } } });
    }
    getUsageToken() { return undefined; }
    #place() { hooks["dnd5e.postCreateMeasuredTemplate"](this, [region]); return [region]; }
    async _finalizeUsage(config, results) { results.templates = config.place ? this.#place() : []; }
    async onChatAction(event) { if (event === "placeTemplate") this.#place(); }
  }
  Object.assign(globalThis, {
    Hooks: { on: (name, fn) => { hooks[name] = fn; } },
    CONFIG: { DND5E: { activityTypes: { save: { documentClass: Activity } } }, specialStatusEffects: { DEFEATED: "dead" } },
    canvas: { scene, tokens: { setTargets: (ids, options) => targeted.push([ids, options.mode]) } },
    game: { user: { id: "me", isGM }, users: { activeGM: gmOnline ? { isSelf: false } : null } },
    ui: { notifications: { info: key => errors.push(key), error: key => errors.push(key) } }
  });
  class TargetsField { static getDescriptors(list) { return list.map(({ uuid }) => uuid); } }
  const message = {
    id: "m", updates: [], canUserModify: () => true, update(data) { this.updates.push(data); },
    system: { schema: { fields: { targets: new TargetsField() } } }
  };
  registerAreaTargets(async request => { relayed.push(request); }, () => false);
  return { Activity, add, message, relayed, targeted, errors };
}

test("using the activity targets the area and stores the targets on the card before going on", async () => {
  const { Activity, add, message, targeted, relayed } = world();
  add("orc"); add("far", { inside: false }); add("upstairs", { level: "first" }); add("ghost", { visible: false });
  await new Activity({ type: "creature" })._finalizeUsage({ place: true }, { message });
  assert.deepEqual(targeted, [[["orc"], "replace"]]);
  assert.deepEqual(message.updates, [{ "system.targets": ["Token.orc"] }]);
  assert.deepEqual(relayed, [{ handler: "areaUnseen", itemUuid: "Item.i", tokenUuids: ["Token.ghost"] }]);
});

test("a GM sees everyone except hidden tokens", async () => {
  const { Activity, add, message, targeted } = world({ isGM: true });
  add("orc", { visible: false }); add("ambush", { hidden: true });
  await new Activity({ type: "creature" })._finalizeUsage({ place: true }, { message });
  assert.deepEqual(targeted, [[["orc"], "replace"]]);
});

test("the card's button works too, and other buttons change nothing", async () => {
  const { Activity, add, message, targeted } = world();
  add("orc");
  const spell = new Activity({ type: "creature" });
  await spell.onChatAction("placeTemplate", null, message);
  assert.equal(targeted.length, 1);
  await spell.onChatAction("rollDamage", null, message);
  assert.equal(targeted.length, 1);
  assert.equal(message.updates.length, 1);
});

test("a cancelled placement and a self activity keep the current targets", async () => {
  const { Activity, add, message, targeted } = world();
  add("orc");
  await new Activity({ type: "creature" })._finalizeUsage({ place: false }, { message });
  await new Activity({ type: "self" })._finalizeUsage({ place: true }, { message });
  assert.deepEqual([targeted, message.updates], [[], []]);
});

test("without a card, and with a failure, the use still goes on", async () => {
  const { Activity, add, targeted, errors } = world({ gmOnline: false });
  add("orc");
  await new Activity({ type: "creature" })._finalizeUsage({ place: true }, { message: {} });
  assert.equal(targeted.length, 1);
  canvas.tokens.setTargets = () => { throw new Error("test"); };
  const log = console.error;
  console.error = () => {};
  try { await new Activity({ type: "creature" })._finalizeUsage({ place: true }, {}); } finally { console.error = log; }
  assert.deepEqual(errors, ["FOUNDRY_AUTOMATION.AreaTargets.Failed"]);
});

test("a card drawn without targets chooses its mode again once they arrive", () => {
  const message = { _targetState: { mode: "selected" } };
  resetTargetMode(message, { content: "x" });
  assert.equal(message._targetState.mode, "selected");
  resetTargetMode(message, { system: { targets: [] } });
  assert.equal(message._targetState.mode, "");
});

test("the GM refuses reports about items the sender does not own", async () => {
  Object.assign(globalThis, {
    game: { users: new Map([["p", { id: "p" }]]) },
    fromUuidSync: () => ({ actor: { testUserPermission: () => false } })
  });
  await assert.rejects(handleUnseenRelay({ itemUuid: "Item.i", tokenUuids: [] }, "p"));
});

test("both languages have the same area texts and placeholders", () => {
  const [en, pt] = ["en", "pt-BR"].map(lang => {
    const texts = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), "utf8")).FOUNDRY_AUTOMATION;
    return Object.entries(texts.AreaTargets).map(([key, text]) => [key, (text.match(/\{\w+\}/g) ?? []).sort()]);
  });
  assert.deepEqual(pt, en);
});
