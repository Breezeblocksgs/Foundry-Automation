import { test } from "node:test";
import assert from "node:assert/strict";
import {
  eligibleTargets, handleSaveRelay, npcMasteries, onPreRollAttack, pushPath, resolveMasteryRelay, shouldRemind, toppleDC
} from "../scripts/mastery/weapon-mastery.mjs";

const hit = { token: "T.hit", isMiss: false };
const miss = { token: "T.miss", isMiss: true };

test("a reminder is posted only when the mastery can apply", () => {
  const remind = data => shouldRemind({ targets: [], resultsVisible: true, ...data });
  assert.equal(remind({ mastery: "topple", targets: [hit] }), true);
  assert.equal(remind({ mastery: "topple", targets: [miss] }), false);
  assert.equal(remind({ mastery: "graze", targets: [miss] }), true);
  assert.equal(remind({ mastery: "graze", targets: [hit] }), false);
  assert.equal(remind({ mastery: "topple" }), true, "no target: result unknown");
  assert.equal(remind({ mastery: "topple", targets: [miss], resultsVisible: false }), true, "must not leak the miss");
  assert.equal(remind({ mastery: "nick", targets: [miss] }), true);
  assert.equal(remind({ mastery: "nick", mode: "thrown-offhand" }), false);
  assert.equal(remind({ mastery: "cleave", targets: [hit], used: ["cleave"] }), false);
  assert.equal(remind({ mastery: "homebrew" }), false);
  assert.equal(remind({ mastery: null }), false);
});

test("only hit targets are affected, or missed ones for Graze", () => {
  assert.deepEqual(eligibleTargets("sap", [hit, miss], true), [hit]);
  assert.deepEqual(eligibleTargets("graze", [hit, miss], true), [miss]);
  assert.deepEqual(eligibleTargets("sap", [hit, miss], false), [hit, miss]);
});

test("Topple DC", () => assert.equal(toppleDC(3, 2), 13));

test("pushPath moves straight away from the attacker", () => {
  const square = { isSquare: true, size: 100, distance: 5 };
  const base = { from: { x: 50, y: 50 }, position: { x: 100, y: 0 }, distance: 10 };
  assert.deepEqual(pushPath({ ...base, center: { x: 150, y: 50 }, grid: square }), [{ x: 200, y: 0 }, { x: 300, y: 0 }]);
  assert.deepEqual(pushPath({ ...base, center: { x: 150, y: 150 }, position: { x: 100, y: 100 }, grid: square }).at(-1),
    { x: 300, y: 300 }, "a diagonal push is two spaces");
  assert.deepEqual(pushPath({ ...base, center: { x: 150, y: 50 }, grid: { isGridless: true, size: 100, distance: 5 } }).at(-1),
    { x: 300, y: 0 });
  assert.deepEqual(pushPath({ ...base, center: base.from, grid: square }), [], "same spot has no direction");
});

test("relay: only the attack's author, on that attack's targets", () => {
  const attacker = { testUserPermission: user => user.id !== "stranger" };
  const message = {
    type: "attack", author: { id: "u1" }, getAssociatedActor: () => attacker,
    system: { mastery: "topple", targets: [{ token: "T.hit" }] }
  };
  const run = (request, sender = "u1", changes = {}) => resolveMasteryRelay({ messageId: "m", targetUuid: "T.hit", ...request },
    sender, { getUser: id => ({ id }), getMessage: id => id === "m" ? { ...message, ...changes } : undefined });
  assert.equal(run({}).attacker, attacker);
  assert.throws(() => run({ messageId: "x" }));
  assert.throws(() => run({ targetUuid: "T.other" }));
  assert.throws(() => run({}, "u2"));
  assert.throws(() => run({}, "stranger", { author: { id: "stranger" } }));
  assert.throws(() => run({}, "u1", { type: "damage" }));
  assert.throws(() => run({}, "u1", { system: { mastery: "cleave", targets: [] } }));
  assert.throws(() => run({}, "u1", { system: { mastery: "toString", targets: [] } }));
});

test("Vex grants advantage only against the vexed target", () => {
  const roll = (targets, active = true) => {
    const effects = [{ active, flags: { "foundry-automation": { masteryEffect: "vex", target: "A.goblin" } } }];
    const config = { subject: { actor: { effects } }, rolls: [{ options: { advantage: false } }] };
    onPreRollAttack(config, {}, { data: { system: { targets: targets.map(actor => ({ actor })) } } });
    return config.rolls[0].options.advantage;
  };
  assert.equal(roll(["A.goblin"]), true);
  assert.equal(roll(["A.orc"]), false);
  assert.equal(roll(["A.goblin", "A.orc"]), false);
  assert.equal(roll(["A.goblin"], false), false);
});

test("an NPC attacks with a mastery only if it was chosen and the weapon has it", () => {
  globalThis.CONFIG = { DND5E: { weaponMasteries: { topple: {}, vex: {} } } };
  const npc = {
    type: "npc", effects: [],
    flags: { "foundry-automation": { npcMastery: { value: { topple: true, vex: false, removed: true } } } }
  };
  assert.deepEqual(npcMasteries(npc), ["topple"]);
  assert.deepEqual(npcMasteries({ ...npc, type: "character" }), []);
  assert.deepEqual(npcMasteries({ type: "npc", flags: {} }), []);
  const attack = (actor, mastery, type = "weapon") => {
    const config = { subject: { actor, item: { type, system: { mastery } } }, rolls: [{}] };
    onPreRollAttack(config, {}, {});
    return config.mastery;
  };
  assert.equal(attack(npc, "topple"), "topple");
  assert.equal(attack(npc, "vex"), undefined);
  assert.equal(attack(npc, ""), undefined);
  assert.equal(attack({ ...npc, type: "character" }, "topple"), undefined);
});

test("only an owner of the target can close its save request", async () => {
  const flags = [];
  const message = {
    flags: { "foundry-automation": { mastery: { kind: "save", target: "T.hero" } } },
    setFlag: async (_scope, key, value) => { flags.push([key, value]); }
  };
  globalThis.game = {
    users: new Map([["owner", { id: "owner" }], ["other", { id: "other" }]]), messages: new Map([["m", message]])
  };
  globalThis.fromUuidSync = () => ({ actor: { testUserPermission: user => user.id === "owner" } });
  await assert.rejects(handleSaveRelay({ messageId: "m", outcome: "Toppled" }, "other"));
  await assert.rejects(handleSaveRelay({ messageId: "m", outcome: "Anything" }, "owner"));
  await assert.rejects(handleSaveRelay({ messageId: "missing", outcome: "Toppled" }, "owner"));
  assert.deepEqual(flags, []);
  await handleSaveRelay({ messageId: "m", outcome: "Toppled" }, "owner");
  assert.deepEqual(flags, [["mastery.done", "Toppled"]]);
});
