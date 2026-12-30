import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { affectsCreatures, matchTarget, pickTargets, readTargeting } from "../scripts/targeting/rules.mjs";
import { handleUnseenRelay, registerAreas, resetTargetMode } from "../scripts/targeting/area-targets.mjs";
import { handleExpiredRelay, isInstant, markInstant, removeLeftovers } from "../scripts/targeting/instant-areas.mjs";
import { forgetFactions } from "../scripts/factions/factions.mjs";

const MOD = "foundry-automation";
const activity = (affects, { type = "save", metadata = { targetPhase: "pre" }, ...rest } = {}) =>
  ({ type, metadata, target: { affects, template: { type: "sphere" } }, ...rest });
const token = (name, data = {}) => ({
  name, relation: "hostile", isCreature: true, isSeen: true, isSecret: false, isSelf: false, isOrigin: false,
  isDead: false, isVehicle: false, ...data
});
const want = (type, data) => ({ type, limit: Infinity, ask: false, self: false, ...data });
const names = list => list.map(({ name }) => name);
const selected = list => names(list.filter(target => target.selected));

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
  assert.deepEqual(readTargeting(activity({ type: "enemy", count: 3 })), { type: "enemy", limit: 3, ask: false, special: "", self: false });
  assert.equal(readTargeting(activity({ type: "creature", count: null })).limit, Infinity);
  assert.equal(readTargeting(activity({ type: "creature", choice: true })).ask, true);
  assert.equal(readTargeting(activity({ type: "willing" })).ask, true);
  assert.equal(readTargeting(activity({ type: "creature", special: "Undead" })).ask, true);
});

test("Target Self comes from the spell until the activity overrides its target", () => {
  const on = { [MOD]: { targetSelf: true } };
  const read = (affects, target, flags, itemFlags) => {
    const a = activity(affects, { flags, item: { flags: itemFlags } });
    return readTargeting(Object.assign(a, { target: { ...a.target, ...target } })).self;
  };
  assert.equal(read({ type: "creature" }, {}, {}, on), false, "features have their own target");
  assert.equal(read({ type: "creature" }, {}, on, {}), true);
  assert.equal(read({ type: "creature" }, { canOverride: true, override: false }, {}, on), true);
  assert.equal(read({ type: "creature" }, { canOverride: true, override: true }, {}, on), false);
  assert.equal(read({ type: "enemy" }, {}, on, {}), false, "nobody is their own enemy");
});

test("allies and enemies follow the factions, neutral ones are asked about", () => {
  const match = (type, relation) => matchTarget(want(type), token("x", { relation }));
  assert.deepEqual(["hostile", "neutral", "ally"].map(r => match("enemy", r)), ["yes", "ask", null]);
  assert.deepEqual(["hostile", "neutral", "ally"].map(r => match("ally", r)), [null, "ask", "yes"]);
  assert.deepEqual(["hostile", "neutral", "ally"].map(r => match("creature", r)), ["yes", "yes", "yes"]);
});

test("the caster only counts with Target Self", () => {
  const me = token("me", { isSelf: true, isOrigin: true, relation: "ally" });
  for (const type of ["creature", "ally", "any", "creatureOrObject", "willing"]) {
    assert.equal(matchTarget(want(type), me), null);
    assert.equal(matchTarget(want(type, { self: true }), me), "yes");
  }
});

test("creatures, objects and the dead", () => {
  const vehicle = token("cart", { isCreature: false, isVehicle: true });
  const match = (type, t) => matchTarget(want(type), t);
  const types = ["creature", "object", "creatureOrObject", "any"];
  assert.deepEqual(types.map(type => match(type, vehicle)), [null, "yes", "yes", "yes"]);
  assert.deepEqual(types.map(type => match(type, token("orc"))), ["yes", null, "yes", "yes"]);
  assert.equal(match("creature", token("corpse", { isDead: true })), null);
  assert.equal(match("creature", token("party", { isCreature: false })), null);
});

test("only asks when there is a real choice", () => {
  const two = [token("a"), token("b")];
  assert.equal(pickTargets(want("creature", { limit: 2 }), two).ask, false);
  const over = pickTargets(want("creature", { limit: 1 }), two);
  assert.equal(over.ask, true);
  assert.deepEqual(selected(over.targets), [], "over the amount the user picks from scratch");
  assert.equal(pickTargets(want("creature", { ask: true }), []).ask, false);
});

test("neutral creatures open the list unticked, next to the ticked enemies", () => {
  const { ask, targets } = pickTargets(want("enemy"), [token("orc"), token("guard", { relation: "neutral" }), token("pal", { relation: "ally" })]);
  assert.equal(ask, true);
  assert.deepEqual([names(targets), selected(targets)], [["orc", "guard"], ["orc"]]);
});

test("an emanation around another creature leaves it out, but offers it when choosing", () => {
  const list = [token("bearer", { isOrigin: true }), token("orc")];
  assert.deepEqual(names(pickTargets(want("creature"), list).targets), ["orc"]);
  const { targets } = pickTargets(want("creature", { ask: true }), list);
  assert.deepEqual([names(targets), selected(targets)], [["bearer", "orc"], ["orc"]]);
});

test("unseen and secret creatures are only reported, and only when they would be valid", () => {
  const list = [token("orc"), token("ghost", { isSeen: false }), token("spy", { isSecret: true }), token("pal", { isSeen: false, relation: "ally" })];
  const { targets, unseen } = pickTargets(want("enemy"), list);
  assert.deepEqual(names(targets), ["orc"]);
  assert.deepEqual(names(unseen), ["ghost", "spy"]);
});

/* A small Foundry: one scene, one user, and an activity class that behaves like dnd5e's. */
function world({ isGM = false, gmOnline = true, targets = true, instant = false } = {}) {
  const hooks = {}, relayed = [], targeted = [], errors = [];
  const tokens = [];
  const scene = { tokens, regions: new Set(["r"]) };
  const add = (id, { level = "ground", inside = true, visible = true, hidden = false, faction = "monsters" } = {}) => {
    const doc = {
      id, uuid: `Token.${id}`, name: id, level, hidden, disposition: 0, flags: { [MOD]: { faction } }, object: { isVisible: visible },
      actor: { type: "npc", system: { isCreature: true }, statuses: new Set() },
      testInsideRegion: () => inside
    };
    tokens.push(doc);
    return doc;
  };
  const deleted = [];
  const region = { id: "r", uuid: "Region.r", flags: {}, delete() { deleted.push(this.id); }, parent: scene, levels: new Set(["ground"]), _source: { attachment: { token: null } } };
  class Activity {
    constructor(affects) {
      Object.assign(this, activity(affects), { item: { uuid: "Item.i" }, actor: { prototypeToken: { flags: { [MOD]: { faction: "players" } } } }, duration: { units: "inst" } });
    }
    getUsageToken() { return undefined; }
    #place() { hooks["dnd5e.createMeasuredTemplate"]?.(this, [region]); hooks["dnd5e.postCreateMeasuredTemplate"](this, [region]); return [region]; }
    async _finalizeUsage(config, results) { results.templates = config.place ? this.#place() : []; }
    async onChatAction(event) { if (event === "placeTemplate") this.#place(); }
  }
  Object.assign(globalThis, {
    Hooks: { on: (name, fn) => { hooks[name] = fn; } },
    CONFIG: { DND5E: { activityTypes: { save: { documentClass: Activity } } }, specialStatusEffects: { DEFEATED: "dead" } },
    CONST: { TOKEN_DISPOSITIONS: { SECRET: -2 } },
    foundry: { utils: { setProperty: (object, path, value) => {
      const keys = path.split("."), last = keys.pop();
      keys.reduce((node, key) => node[key] ??= {}, object)[last] = value;
    } } },
    canvas: { scene, tokens: { setTargets: (ids, options) => targeted.push([ids, options.mode]) } },
    game: {
      user: { id: "me", isGM }, users: { activeGM: gmOnline ? { isSelf: false } : null }, scenes: [],
      settings: { get: (_module, key) => key === "instantAreaSeconds" ? 5 : undefined }
    },
    ui: { notifications: { info: key => errors.push(key), error: key => errors.push(key) } }
  });
  class TargetsField { static getDescriptors(list) { return list.map(({ uuid }) => uuid); } }
  const message = {
    id: "m", updates: [], canUserModify: () => true, update(data) { this.updates.push(data); },
    system: { schema: { fields: { targets: new TargetsField() } } }
  };
  forgetFactions();
  registerAreas(async request => { relayed.push(request); }, { hasActions: () => false, targets, instant });
  return { region, deleted, Activity, add, message, relayed, targeted, errors };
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

test("an instantaneous area is removed after its time, by a GM when the user is a player", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const isGM of [true, false]) {
    const { Activity, message, relayed, deleted } = world({ isGM, instant: true, targets: false });
    await new Activity({ type: "creature" })._finalizeUsage({ place: true }, { message });
    t.mock.timers.tick(4999);
    assert.deepEqual([deleted, relayed], [[], []]);
    t.mock.timers.tick(1);
    assert.deepEqual(isGM ? deleted : relayed, isGM ? ["r"] : [{ handler: "areaExpired", regionUuid: "Region.r" }]);
  }
});

test("areas that last, have behaviors, or were already deleted are left alone", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  assert.equal(isInstant({ duration: { units: "minute" } }), false);
  assert.equal(isInstant({ duration: { units: "inst" }, applicableBehaviors: [{}] }), false);
  const data = [{}];
  markInstant({ duration: { units: "minute" } }, data);
  assert.deepEqual(data, [{}]);
  const { Activity, message, region, deleted } = world({ isGM: true, instant: true });
  await new Activity({ type: "creature" })._finalizeUsage({ place: true }, { message });
  region.parent.regions.clear();
  t.mock.timers.tick(5000);
  assert.deepEqual(deleted, []);
});

test("a GM only deletes marked areas, and clears the forgotten ones", async () => {
  const deleted = [];
  const region = marked => ({ id: `${marked}`, documentName: "Region", flags: marked ? { [MOD]: { instant: true } } : {}, delete() { deleted.push(this.id); } });
  globalThis.fromUuidSync = uuid => region(uuid === "marked");
  await handleExpiredRelay({ regionUuid: "marked" });
  await assert.rejects(handleExpiredRelay({ regionUuid: "other" }));
  assert.deepEqual(deleted, ["true"]);
  const removed = [];
  Object.assign(globalThis, { game: { users: { activeGM: { isSelf: true } }, scenes: [{
    regions: [region(true), region(false)], deleteEmbeddedDocuments: (type, ids) => removed.push([type, ids])
  }] } });
  await removeLeftovers();
  assert.deepEqual(removed, [["Region", ["true"]]]);
});

test("both languages have the same area and faction texts and placeholders", () => {
  const [en, pt] = ["en", "pt-BR"].map(lang => {
    const texts = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), "utf8")).FOUNDRY_AUTOMATION;
    const flatten = (node, prefix) => Object.entries(node).flatMap(([key, text]) => typeof text === "string"
      ? [[prefix + key, (text.match(/\{\w+\}/g) ?? []).sort()]] : flatten(text, `${prefix}${key}.`));
    return [...flatten(texts.AreaTargets, "AreaTargets."), ...flatten(texts.Factions, "Factions.")];
  });
  assert.deepEqual(pt, en);
});
