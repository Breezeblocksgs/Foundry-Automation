import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { INITIAL_FACTIONS, factionOf, forgetFactions, normalizeFactions, relationOf } from "../scripts/factions/factions.mjs";
import {
  dispositionOf, fromViewpoint, wrapBehaviorTest, wrapCreateBehaviorData, wrapOccupied, wrapPrepareBaseData
} from "../scripts/factions/disposition.mjs";

const MOD = "foundry-automation";
const HOSTILE = -1, NEUTRAL = 0, FRIENDLY = 1, SECRET = -2;
// The user's example: goblins are hostile to bandits, who are only neutral to them.
const BANDITS = {
  factions: [...INITIAL_FACTIONS.factions, { id: "bandits", name: "Bandits" }, { id: "goblins", name: "Goblins" }],
  relations: {
    ...INITIAL_FACTIONS.relations,
    bandits: { players: "hostile", goblins: "neutral" }, goblins: { bandits: "hostile", players: "neutral" }
  },
  defaults: INITIAL_FACTIONS.defaults
};
const actors = new Map(["character", "npc", "group", "vehicle", "encounter"].map(type => [type, { type }]));
const token = (faction, { type = "npc", stored = FRIENDLY } = {}) =>
  ({ actorId: type, _source: { disposition: stored }, flags: faction ? { [MOD]: { faction } } : {} });

beforeEach(() => {
  let stored = BANDITS;
  globalThis.game = { actors, settings: { get: () => stored }, store: data => { stored = data; forgetFactions(); } };
  globalThis.foundry = { utils: { setProperty(object, path, value) {
    const keys = path.split("."), last = keys.pop();
    keys.reduce((node, key) => node[key] ??= {}, object)[last] = value;
  } } };
  forgetFactions();
});

test("relations have a direction, and unset ones are ally to itself and neutral to others", () => {
  const data = normalizeFactions(BANDITS);
  assert.equal(relationOf(data, "goblins", "bandits"), "hostile");
  assert.equal(relationOf(data, "bandits", "goblins"), "neutral");
  assert.equal(relationOf(data, "bandits", "bandits"), "ally");
  assert.equal(relationOf(data, "default", "players"), "neutral");
});

test("bad data and deleted factions leave a working matrix", () => {
  const data = normalizeFactions({
    factions: [{ id: "a", name: " A " }, { id: "a" }, { id: "x.y" }], relations: { a: { a: "love", gone: "ally" } },
    defaults: { npc: "gone", character: "a" }
  });
  assert.deepEqual(data.factions, [{ id: "a", name: "A" }, { id: "default", name: "" }]);
  assert.deepEqual(data.relations, { a: { a: "ally", default: "neutral" }, default: { a: "neutral", default: "ally" } });
  assert.deepEqual(data.defaults, { character: "a", npc: "default", group: "default", vehicle: "default" });
  assert.deepEqual(normalizeFactions(undefined).factions.length, 1);
});

test("a token without a faction, or with a deleted one, uses its sheet type's default", () => {
  assert.equal(factionOf(token("goblins")), "goblins");
  assert.equal(factionOf(token("gone")), "monsters");
  assert.deepEqual(["character", "npc", "vehicle", "encounter"].map(type => factionOf(token(null, { type }))),
    ["players", "monsters", "default", "default"]);
  assert.equal(factionOf({ parent: { type: "character" } }), "players", "prototype token");
  assert.equal(factionOf({ actorId: null, parent: {} }), "default", "no actor");
});

test("disposition is the relation to the players, and only Secret is kept from the token", () => {
  assert.equal(dispositionOf(token(null)), HOSTILE);
  assert.equal(dispositionOf(token(null, { type: "character", stored: HOSTILE })), FRIENDLY);
  assert.equal(dispositionOf(token("goblins")), NEUTRAL);
  assert.equal(dispositionOf(token("goblins", { stored: SECRET })), SECRET);
  const changed = structuredClone(BANDITS);
  changed.relations.goblins.players = "ally";
  game.store(changed);
  assert.equal(dispositionOf(token("goblins")), FRIENDLY);
});

test("the token's own value is replaced without touching what is stored", () => {
  class Token {
    constructor() { Object.assign(this, token("bandits")); this.disposition = this._source.disposition; this.prepareBaseData(); }
  }
  Token.prototype.prepareBaseData = wrapPrepareBaseData(function () { this.prepared = true; });
  const doc = new Token();
  assert.deepEqual([doc.prepared, doc.disposition, doc._source.disposition], [true, HOSTILE, FRIENDLY]);
  doc.disposition = FRIENDLY; // a later preparation
  assert.equal(doc.disposition, HOSTILE);
});

test("movement compares every creature with the mover's faction", () => {
  const mover = token("bandits"), orc = token("goblins"), pal = token("bandits");
  const isSame = wrapOccupied((_space, { document }) => [orc, pal].map(t => dispositionOf(t) === dispositionOf(document)));
  assert.deepEqual(isSame({}, { document: mover }), [false, true]);
});

test("the view goes back after an error", () => {
  assert.throws(() => fromViewpoint("goblins", null, () => { throw new Error("test"); }));
  assert.equal(dispositionOf(token("bandits")), HOSTILE);
});

test("an area's behavior affects the caster's allies, whoever they are", () => {
  const goblin = Object.assign(token("goblins"), { disposition: HOSTILE });
  const create = wrapCreateBehaviorData((_activity, { token: caster }) => ({ system: { dispositions: [caster.disposition] } }));
  const data = create({}, { token: goblin });
  assert.deepEqual(data, { system: { dispositions: [FRIENDLY] }, flags: { [MOD]: { viewpoint: "goblins" } } });
  const affects = wrapBehaviorTest(function (t) { return this.dispositions.includes(dispositionOf(t)); });
  const behavior = { parent: { flags: data.flags }, dispositions: data.system.dispositions };
  assert.deepEqual([token("goblins"), token("bandits"), token(null, { type: "character" })].map(t => affects.call(behavior, t)), [true, false, false]);
  assert.equal(affects.call({ parent: {}, dispositions: [FRIENDLY] }, token(null, { type: "character" })), true, "made by hand: the players' view");
});
