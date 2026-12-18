import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorkflow } from "../scripts/engine/workflow.mjs";
import { profiles } from "../scripts/engine/registry.mjs";

function fakeActor({ owner = true, unconscious = true, sticky = false } = {}) {
  const statuses = new Set(unconscious ? ["unconscious", "prone"] : ["prone"]);
  return {
    isOwner: owner,
    statuses,
    calls: [],
    async toggleStatusEffect(id, opts) {
      this.calls.push([id, opts]);
      if (opts.active === false && !sticky) statuses.delete(id);
    }
  };
}

function setup({ targets, flagged = true, quantity = 3 } = {}) {
  const notes = [];
  const tokens = new Map(targets.map((actor, i) => [`Token.t${i}`, { name: `T${i}`, actor, document: { uuid: `Token.t${i}` } }]));
  const wf = createWorkflow({
    profiles,
    getTargets: () => new Set(tokens.values()),
    resolveUuid: uuid => tokens.get(uuid)?.document && { actor: tokens.get(uuid).actor },
    notify: (level, key) => notes.push(key)
  });
  const activity = {
    id: "act1",
    uuid: "Item.i.Activity.act1",
    item: {
      id: "item1",
      flags: flagged ? { "foundry-automation": { schemaVersion: 1, activities: { act1: { enabled: true, profile: "bandage.remove-unconscious" } } } } : {},
      system: { quantity, uses: { max: 1, spent: 0, autoDestroy: true } }
    },
    consumption: { targets: [{ type: "itemUses", target: "", value: "1" }], scaling: { allowed: false } }
  };
  const paidUpdates = { item: [{ _id: "item1", "system.uses.spent": 0, "system.quantity": quantity - 1 }], delete: [] };
  async function run(usageConfig = { consume: { resources: [0] } }, updates = paidUpdates) {
    if (wf.preUse(activity, usageConfig) === false) return "blocked-pre";
    if (wf.preConsume(activity, usageConfig) === false) return "blocked-consume";
    wf.postConsume(activity, usageConfig, {}, updates);
    await wf.postUse(activity, usageConfig, {});
    return "done";
  }
  return { wf, activity, notes, run, tokens };
}

test("unflagged item is ignored", async () => {
  const actor = fakeActor();
  const { run, notes } = setup({ targets: [actor], flagged: false });
  assert.equal(await run(), "done");
  assert.deepEqual(notes, []);
  assert.equal(actor.calls.length, 0);
});

test("zero or multiple targets block before payment", async () => {
  assert.equal(await setup({ targets: [] }).run(), "blocked-pre");
  assert.equal(await setup({ targets: [fakeActor(), fakeActor()] }).run(), "blocked-pre");
});

test("unowned target blocks before payment", async () => {
  const actor = fakeActor({ owner: false });
  const { run, notes } = setup({ targets: [actor] });
  assert.equal(await run(), "blocked-pre");
  assert.deepEqual(notes, ["Outcome.Permission"]);
});

test("unconscious target: exactly one set-inactive call, other statuses kept", async () => {
  const actor = fakeActor();
  const { run, notes } = setup({ targets: [actor] });
  await run();
  assert.deepEqual(actor.calls, [["unconscious", { active: false }]]);
  assert.ok(actor.statuses.has("prone"));
  assert.deepEqual(notes, ["Outcome.Removed"]);
});

test("conscious target: no status operation", async () => {
  const actor = fakeActor({ unconscious: false });
  const { run, notes } = setup({ targets: [actor] });
  await run();
  assert.equal(actor.calls.length, 0);
  assert.deepEqual(notes, ["Outcome.NotUnconscious"]);
});

test("status imposed elsewhere is reported, not faked", async () => {
  const actor = fakeActor({ sticky: true });
  const { run, notes } = setup({ targets: [actor] });
  await run();
  assert.deepEqual(notes, ["Outcome.Persisted"]);
});

test("deselected consumption blocks before payment", async () => {
  const actor = fakeActor();
  const { run } = setup({ targets: [actor] });
  assert.equal(await run({ consume: { resources: [] } }), "blocked-consume");
  assert.equal(await run({ consume: false }), "blocked-consume");
  assert.equal(actor.calls.length, 0);
});

test("unverified payment does not apply", async () => {
  const actor = fakeActor();
  const { run, notes } = setup({ targets: [actor] });
  await run(undefined, { item: [], delete: [] });
  assert.equal(actor.calls.length, 0);
  assert.deepEqual(notes, ["Outcome.Failed"]);
});

test("replayed postUse hook applies once", async () => {
  const a = fakeActor();
  const { wf, activity } = setup({ targets: [a] });
  const cfg = { consume: true };
  wf.preUse(activity, cfg);
  wf.preConsume(activity, cfg);
  wf.postConsume(activity, cfg, {}, { item: [{ _id: "item1", "system.quantity": 2, "system.uses.spent": 0 }], delete: [] });
  await Promise.all([wf.postUse(activity, cfg, {}), wf.postUse(activity, cfg, {})]);
  assert.equal(a.calls.length, 1);
});

test("two pending uses of the same activity do not alias", async () => {
  const a = fakeActor();
  const { wf, activity } = setup({ targets: [a] });
  const c1 = { consume: true }, c2 = { consume: true };
  wf.preUse(activity, c1);
  wf.preUse(activity, c2);
  wf.preConsume(activity, c1);
  wf.postConsume(activity, c1, {}, { item: [{ _id: "item1", "system.quantity": 2, "system.uses.spent": 0 }], delete: [] });
  await wf.postUse(activity, c2, {}); // c2 never paid
  assert.equal(a.calls.length, 0);
  await wf.postUse(activity, c1, {});
  assert.equal(a.calls.length, 1);
});

test("last dose deleted still applies once", async () => {
  const actor = fakeActor();
  const { run, notes } = setup({ targets: [actor], quantity: 1 });
  await run(undefined, { item: [], delete: ["item1"] });
  assert.deepEqual(notes, ["Outcome.Removed"]);
});
