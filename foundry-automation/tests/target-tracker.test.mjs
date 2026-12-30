import { test } from "node:test";
import assert from "node:assert/strict";
import { createTargetMemory } from "../scripts/targeting/target-memory.mjs";

/** A user whose targets change like Foundry's: one report per token. */
function user() {
  const targets = new Set();
  let changes = 0;
  const set = (id, on) => {
    if (targets.has(id) === on) return;
    targets[on ? "add" : "delete"](id);
    memory.record();
  };
  const memory = createTargetMemory({
    current: () => [...targets],
    apply: ids => {
      for (const id of [...targets]) if (!ids.includes(id)) set(id, false);
      for (const id of ids) set(id, true);
    },
    changed: () => changes++
  });
  return { memory, now: () => [...targets], target: (...ids) => ids.forEach(id => set(id, true)), changes: () => changes };
}

test("each token gets its own targets back", () => {
  const { memory, now, target } = user();
  memory.select("griffon");
  target("arthur", "mads");
  memory.select("goblin");
  assert.deepEqual(now(), []);
  target("nolan");
  memory.select("griffon");
  assert.deepEqual(now(), ["arthur", "mads"]);
  assert.deepEqual(memory.of("goblin"), ["nolan"]);
  assert.deepEqual(memory.all(), [["griffon", ["arthur", "mads"]], ["goblin", ["nolan"]]]);
});

test("a swap counts as one change", () => {
  const { memory, target, changes } = user();
  memory.select("griffon");
  target("arthur", "mads");
  const before = changes();
  memory.select("goblin");
  assert.equal(changes(), before + 1);
  memory.select("goblin");
  memory.select(undefined);
  assert.equal(changes(), before + 1, "nothing new was selected");
});

test("targets chosen before selecting a token go to the first one", () => {
  const { memory, now, target } = user();
  target("arthur");
  memory.select("griffon");
  assert.deepEqual([now(), memory.of("griffon")], [["arthur"], ["arthur"]]);
});

test("untargeting works for the selected token and for another", () => {
  const { memory, now, target } = user();
  memory.select("goblin");
  target("arthur", "mads");
  memory.select("griffon");
  target("arthur", "mads");
  memory.remove("griffon", "arthur");
  assert.deepEqual([now(), memory.of("griffon")], [["mads"], ["mads"]]);
  memory.remove("goblin", "mads");
  assert.deepEqual([now(), memory.of("goblin")], [["mads"], ["arthur"]]);
});

test("a deleted token is nobody's target, and leaves none of its own", () => {
  const { memory, now, target } = user();
  memory.select("goblin");
  target("arthur", "mads");
  memory.select("griffon");
  target("nolan");
  memory.forget("arthur");
  assert.deepEqual(memory.of("goblin"), ["mads"]);
  memory.forget("griffon");
  assert.deepEqual([now(), memory.active], [[], null]);
  memory.select("bat");
  assert.deepEqual(memory.of("bat"), [], "it does not inherit them");
});
