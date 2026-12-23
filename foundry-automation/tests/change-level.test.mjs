import { test } from "node:test";
import assert from "node:assert/strict";
import { targetElevation, withElevation } from "../scripts/regions/change-level.mjs";

const bounded = { bottom: 10, top: 20, base: 10 };
const roof = { bottom: 30, top: Infinity, base: 30 };

test("targetElevation follows the mode, falling back to the minimum on unbounded levels", () => {
  assert.equal(targetElevation(bounded, undefined), 10);
  assert.equal(targetElevation(bounded, "minimum"), 10);
  assert.equal(targetElevation(bounded, "average"), 15);
  assert.equal(targetElevation(bounded, "maximum"), 20);
  assert.equal(targetElevation(roof, "average"), 30);
  assert.equal(targetElevation(roof, "maximum"), 30);
  assert.equal(targetElevation({ bottom: -Infinity, top: 0, base: 0 }, "average"), 0);
});

async function run({ mode, isSelf = true, change = { level: "one" } }) {
  const moves = [];
  const token = {
    _source: { level: "ground", elevation: 0 },
    parent: { levels: new Map([["one", { id: "one", elevation: bounded }]]) },
    move: async destination => { moves.push(destination); }
  };
  const system = { behavior: { getFlag: () => mode } };
  await withElevation(async function () {
    assert.equal(this, system);
    Object.assign(token._source, change);
  }).call(system, { user: { isSelf }, data: { token } });
  return moves;
}

test("sets the elevation even when the level change left it untouched", async () => {
  assert.deepEqual(await run({}), [{ elevation: 10, level: "one", action: "displace" }]);
  assert.equal((await run({ mode: "average" }))[0].elevation, 15);
});

test("does nothing when declined, already correct, or moved by another user", async () => {
  assert.deepEqual(await run({ change: {} }), []);
  assert.deepEqual(await run({ change: { level: "one", elevation: 10 } }), []);
  assert.deepEqual(await run({ isSelf: false }), []);
});
