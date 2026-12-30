import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorkflow } from "../scripts/engine/workflow.mjs";
import { resolveRelay } from "../scripts/engine/socket.mjs";
import { actionTypes } from "../scripts/actions/registry.mjs";

const MOD = "foundry-automation";

function fakeActor({ owner = true, statuses = ["unconscious", "prone"], sticky = [] } = {}) {
  const set = new Set(statuses);
  return {
    isOwner: owner,
    statuses: set,
    calls: [],
    async toggleStatusEffect(id, opts) {
      this.calls.push([id, opts]);
      if (opts.active === false && !sticky.includes(id)) set.delete(id);
    }
  };
}

function setup({ targets = [], self = fakeActor(), actions, relay, affects = "creature" } = {}) {
  const notes = [];
  const docs = new Map(targets.map((actor, i) => [`Token.t${i}`, { name: `T${i}`, actor, document: { uuid: `Token.t${i}` } }]));
  docs.set("Actor.self", self);
  const relayed = [];
  const wf = createWorkflow({
    actionTypes,
    getTargets: () => new Set([...docs.entries()].filter(([k]) => k.startsWith("Token")).map(([, v]) => v)),
    resolveUuid: uuid => uuid === "Actor.self" ? self : docs.get(uuid) && { actor: docs.get(uuid).actor },
    relay: relay ?? (async req => { relayed.push(req); return { removed: ["unconscious"], persisted: [] }; }),
    notify: (level, key, data) => notes.push([key, data?.target])
  });
  const activity = {
    id: "act1",
    uuid: "Item.i.Activity.act1",
    target: { affects: { type: affects } },
    item: {
      uuid: "Item.i",
      actor: { uuid: "Actor.self", name: "Me" },
      flags: actions ? { [MOD]: { schemaVersion: 2, activities: { act1: { actions } } } } : {}
    }
  };
  async function run(usageConfig = {}) {
    if (wf.preUse(activity, usageConfig) === false) return "blocked";
    await wf.postUse(activity, usageConfig, {});
    return "done";
  }
  return { wf, activity, notes, run, relayed };
}

const remove = conditions => ({ type: "removeConditions", conditions });

test("unconfigured activity is ignored", async () => {
  const actor = fakeActor();
  const { run, notes } = setup({ targets: [actor] });
  assert.equal(await run(), "done");
  assert.deepEqual(notes, []);
  assert.equal(actor.calls.length, 0);
});

test("targeted activity with no targets blocks the use", async () => {
  const { run, notes } = setup({ actions: [remove(["poisoned"])] });
  assert.equal(await run(), "blocked");
  assert.deepEqual(notes, [["Outcome.NoTargets", undefined]]);
});

test("removes only present chosen conditions on every target, others kept", async () => {
  const a = fakeActor({ statuses: ["poisoned", "frightened", "prone"] });
  const b = fakeActor({ statuses: ["prone"] });
  const { run, notes } = setup({ targets: [a, b], actions: [remove(["poisoned", "frightened"])] });
  await run();
  assert.deepEqual(a.calls.map(c => c[0]), ["poisoned", "frightened"]);
  assert.deepEqual(a.calls[0][1], { active: false, levels: -Infinity });
  assert.ok(a.statuses.has("prone"));
  assert.equal(b.calls.length, 0);
  assert.deepEqual(notes, [["Action.RemoveConditions.Removed", "T0"], ["Action.RemoveConditions.None", "T1"]]);
});

test("self-targeted activity ignores targets and runs without any target", async () => {
  const self = fakeActor({ statuses: ["frightened"] });
  const { run, notes } = setup({ self, affects: "self", actions: [remove(["frightened"])] });
  assert.equal(await run(), "done");
  assert.equal(self.statuses.has("frightened"), false);
  assert.deepEqual(notes, [["Action.RemoveConditions.Removed", "Me"]]);
});

test("condition imposed elsewhere is reported, not faked", async () => {
  const actor = fakeActor({ sticky: ["unconscious"] });
  const { run, notes } = setup({ targets: [actor], actions: [remove(["unconscious"])] });
  await run();
  assert.deepEqual(notes, [["Action.RemoveConditions.Persisted", "T0"]]);
});

test("unowned target is relayed with indexes, not the action payload", async () => {
  const actor = fakeActor({ owner: false });
  const { run, relayed, notes } = setup({ targets: [actor], actions: [remove(["unconscious"])] });
  await run();
  assert.equal(actor.calls.length, 0);
  assert.deepEqual(relayed, [{ itemUuid: "Item.i", activityId: "act1", index: 0, targetUuid: "Token.t0" }]);
  assert.deepEqual(notes, [["Action.RemoveConditions.Removed", "T0"]]);
});

test("relay failure surfaces its key", async () => {
  const relay = async () => { throw Object.assign(new Error(), { notifyKey: "Outcome.NoGM", notifyLevel: "warn" }); };
  const { run, notes } = setup({ targets: [fakeActor({ owner: false })], actions: [remove(["unconscious"])], relay });
  await run();
  assert.deepEqual(notes, [["Outcome.NoGM", "T0"]]);
});

test("replayed postUse hook applies once", async () => {
  const actor = fakeActor({ statuses: ["poisoned"] });
  const { wf, activity } = setup({ targets: [actor], actions: [remove(["poisoned"])] });
  const cfg = {};
  wf.preUse(activity, cfg);
  await Promise.all([wf.postUse(activity, cfg), wf.postUse(activity, cfg)]);
  assert.equal(actor.calls.length, 1);
});

test("resolveRelay: action from item flags, sender must own item actor", () => {
  const target = fakeActor({ owner: false });
  const owner = { id: "u1" };
  let affects = "creature";
  const item = {
    system: { activities: new Map([["act1", { get target() { return { affects: { type: affects } }; } }]]) },
    actor: { testUserPermission: (user, level) => user === owner && level === "OWNER" },
    flags: { [MOD]: { schemaVersion: 2, activities: { act1: { actions: [remove(["poisoned"])] } } } }
  };
  const deps = {
    getUser: id => (id === "u1" ? owner : { id }),
    resolveUuid: uuid => ({ "Item.i": item, "Token.t": { actor: target } })[uuid],
    actionTypes
  };
  const req = { itemUuid: "Item.i", activityId: "act1", index: 0, targetUuid: "Token.t" };
  const ok = resolveRelay(req, "u1", deps);
  assert.equal(ok.actor, target);
  assert.deepEqual(ok.action.conditions, ["poisoned"]);
  assert.throws(() => resolveRelay(req, "u2", deps));
  assert.throws(() => resolveRelay({ ...req, index: 5 }, "u1", deps));
  assert.throws(() => resolveRelay({ ...req, targetUuid: "Token.missing" }, "u1", deps));
  affects = "self"; // self-targeted activities never relay
  assert.throws(() => resolveRelay(req, "u1", deps));
});

test("an area activity reads its targets after use, when the area has been placed", async () => {
  const actor = fakeActor({ statuses: ["poisoned"] });
  const { wf, activity, notes } = setup({ targets: [actor], actions: [remove(["poisoned"])] });
  activity.target.template = { type: "sphere" };
  const usage = {};
  assert.notEqual(wf.preUse(activity, usage), false);
  await wf.postUse(activity, usage);
  assert.equal(actor.statuses.has("poisoned"), false);
  assert.equal(notes.length, 1);
});

test("an area with nobody in it is used, and says so", async () => {
  const { activity, notes, run } = setup({ actions: [remove(["poisoned"])] });
  activity.target.template = { type: "sphere" };
  assert.equal(await run(), "done");
  assert.deepEqual(notes, [["Outcome.NoTargets", undefined]]);
});
