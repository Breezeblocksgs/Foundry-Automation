import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const EDGE = { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40 };
const stored = {}; // what the old modules saved in the world
const registered = new Map();
class Base {}

globalThis.CONST = { EDGE_SENSE_TYPES: EDGE };
globalThis.CONFIG = { Token: { movement: { actions: { walk: { walls: "move" }, displace: { walls: null } } } } };
globalThis.foundry = {
  applications: { api: { ApplicationV2: Base, HandlebarsApplicationMixin: base => base } },
  data: { fields: { StringField: class { constructor(options) { Object.assign(this, options); } } } },
  utils: {
    // Every path in these tests crosses every wall.
    lineSegmentIntersects: () => true
  }
};
globalThis.game = {
  system: { id: "dnd5e" },
  i18n: { localize: key => key },
  settings: {
    register: (namespace, key, data) => registered.set(key, data),
    registerMenu: (namespace, key, data) => registered.set(key, data),
    get: (namespace, key) => registered.get(key).default,
    storage: new Map([["world", { getSetting: key => key in stored ? { _source: { value: stored[key] } } : undefined }]])
  }
};
globalThis.ui = { notifications: { warn() {} } };

const { registerSettings } = await import("../scripts/settings.mjs");
const { SETTINGS_TABS } = await import("../scripts/ui/settings-tabs.mjs");
const { onPreMoveToken } = await import("../scripts/windows/vault-guard.mjs");
const { payingToken } = await import("../scripts/action-keeper/auto-spend.mjs");
const { spendSlot } = await import("../scripts/action-keeper/state.mjs");

test("choices made in the old modules become our defaults", () => {
  Object.assign(stored, {
    "better-windows.enabled": "false", "better-windows.defaultMaterial": '"opaque"', "action-keeper.language": '"pt-BR"'
  });
  registerSettings();
  assert.equal(registered.get("windows").default, false);
  assert.equal(registered.get("defaultMaterial").default, "opaque");
  assert.equal(registered.get("language").default, "pt-BR");
  assert.equal(registered.get("defaultVaultSize").default, "med", "never saved: the normal default");
  assert.equal(registered.get("autoOpenOnCombatStart").default, true);
});

test("every setting has one tab and a text in every main language", () => {
  registerSettings();
  assert.deepEqual(SETTINGS_TABS.flatMap(tab => tab.keys).sort(), [...registered.keys()].sort());
  const { languages } = json("module.json");
  for (const lang of ["en", "pt-BR"]) {
    const texts = Object.assign({}, ...languages.filter(l => l.lang === lang).map(l => json(l.path)));
    const find = key => key.split(".").reduce((node, part) => node?.[part], texts);
    for (const { name, hint } of registered.values()) {
      assert.ok(find(name), `${lang} ${name}`);
      assert.ok(find(hint), `${lang} ${hint}`);
    }
    for (const { id } of SETTINGS_TABS) assert.ok(find(`FOUNDRY_AUTOMATION.SettingsTabs.${id}`), `${lang} ${id}`);
  }
});

test("a window's size limit counts the larger of rider and mount", () => {
  const window = {
    enabled: true, schemaVersion: 2, material: "glass", closedMovement: "vaultable", maxVaultSize: "med"
  };
  const wall = { isOpen: true, c: [0, 0, 0, 1], flags: { "better-windows": { window } }, includedInLevel: () => true };
  const tokens = [];
  const token = (id, size, flags = {}) => {
    const doc = {
      id, flags: { "foundry-automation": flags }, actor: { system: { traits: { size } } },
      parent: { tokens: Object.assign(tokens, { get: id => tokens.find(t => t.id === id) }), walls: [wall] },
      getMovementOrigin: point => point
    };
    tokens.push(doc);
    return doc;
  };
  const move = (doc, action = "walk", rest = {}) => onPreMoveToken(doc, { origin: {}, passed: { waypoints: [{ action }] }, ...rest });
  const horse = token("horse", "lg", { mount: { enabled: true } });
  const rider = token("rider", "med", { riding: { mount: "horse", elevation: 0 } });
  assert.equal(move(rider), false, "a medium rider can't bring a large mount");
  assert.equal(move(token("walker", "med")), undefined);
  assert.equal(move(horse), false);
  assert.equal(move(horse, "displace"), undefined, "teleport ignores windows like it ignores walls");
  assert.equal(move(horse, "walk", { constrainOptions: { ignoreWalls: true } }), undefined, "and so does a follower");
});

test("an activity is paid by the actor's own combatant in a started combat", () => {
  const actor = { uuid: "Actor.hero" };
  const combatant = (id, uuid, { isOwner = true, scene = "a", controlled = false } = {}) =>
    ({ actor: { uuid }, token: { id, isOwner, parent: { id: scene }, object: { controlled } } });
  const pay = (combatants, started = true) => payingToken(actor, [{ started, combatants }], "b")?.id;
  assert.equal(pay([combatant("goblin", "Actor.goblin"), combatant("hero", actor.uuid)]), "hero");
  assert.equal(pay([combatant("hero", actor.uuid)], false), undefined, "combat not started");
  assert.equal(pay([combatant("hero", actor.uuid, { isOwner: false })]), undefined);
  assert.equal(pay([combatant("one", actor.uuid), combatant("two", actor.uuid, { scene: "b" })]), "two");
  assert.equal(pay([combatant("one", actor.uuid, { controlled: true }), combatant("two", actor.uuid, { scene: "b" })]), "one");
});

test("spending uses one available slot, and nothing when there is none", () => {
  const state = { main: [false, true, true], bonus: [false] };
  assert.deepEqual(spendSlot(state, "main").main, [false, false, true]);
  assert.equal(spendSlot(state, "bonus"), state);
});

test("everything the manifest and the code point to exists", () => {
  const { styles, esmodules, languages } = json("module.json");
  const files = [...styles, ...esmodules, ...languages.map(l => l.path), "templates/window-config.hbs", "templates/action-keeper.hbs",
    "icons/grid-2x2.svg", ...["open", "closed", "locked"].map(state => `icons/window-${state}.png`)];
  for (const file of files) assert.ok(readFileSync(new URL(`../${file}`, import.meta.url)).length, file);
});
