import { test } from "node:test";
import assert from "node:assert/strict";
import { readActivityActions, sanitizeAction, buildFlagScope, recipientMode } from "../scripts/engine/validation.mjs";
import { actionTypes } from "../scripts/actions/registry.mjs";

const MOD = "foundry-automation";
const v2 = activities => ({ [MOD]: { schemaVersion: 2, activities } });

test("reads schema 1 Bandage profile as Remove Unconscious", () => {
  const flags = { [MOD]: { schemaVersion: 1, activities: { a: { enabled: true, profile: "bandage.remove-unconscious" }, b: { enabled: false, profile: "bandage.remove-unconscious" } } } };
  assert.deepEqual(readActivityActions(flags, "a", actionTypes), [{ type: "removeConditions", conditions: ["unconscious"] }]);
  assert.deepEqual(readActivityActions(flags, "b", actionTypes), []);
});

test("ignores unflagged, unknown schema, unknown activity", () => {
  assert.deepEqual(readActivityActions({}, "a", actionTypes), []);
  assert.deepEqual(readActivityActions({ [MOD]: { schemaVersion: 9, activities: { a: { actions: [{ type: "removeConditions" }] } } } }, "a", actionTypes), []);
  assert.deepEqual(readActivityActions(v2({}), "a", actionTypes), []);
});

test("sanitizeAction drops unknown types and junk fields", () => {
  assert.equal(sanitizeAction({ type: "runScript", code: "x" }, actionTypes), null);
  assert.deepEqual(
    sanitizeAction({ type: "removeConditions", affects: "everyone", conditions: ["poisoned", "poisoned", 3, "<b>"], extra: 1 }, actionTypes),
    { type: "removeConditions", conditions: ["poisoned"] }
  );
});

test("recipientMode follows the activity's own targeting", () => {
  assert.equal(recipientMode({ target: { affects: { type: "self" } } }), "self");
  for (const type of ["creature", "ally", "enemy", "", undefined]) {
    assert.equal(recipientMode({ target: { affects: { type } } }), "targets");
  }
  assert.equal(recipientMode({}), "targets");
});

test("buildFlagScope migrates other activities and keeps cleared lists as []", () => {
  const flags = { [MOD]: { schemaVersion: 1, activities: { old: { enabled: true, profile: "bandage.remove-unconscious" }, cur: { enabled: true, profile: "bandage.remove-unconscious" } } } };
  const scope = buildFlagScope(flags, "cur", [], actionTypes);
  assert.equal(scope.schemaVersion, 2);
  assert.deepEqual(scope.activities.cur, { actions: [] });
  assert.deepEqual(scope.activities.old.actions[0].conditions, ["unconscious"]);
  assert.deepEqual(readActivityActions({ [MOD]: scope }, "old", actionTypes), scope.activities.old.actions);
});
