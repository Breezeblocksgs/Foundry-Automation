import { test } from "node:test";
import assert from "node:assert/strict";
import { checkActivityConsumption, consumeSelected, doseState, dosesConsumed, readActivityProfile } from "../scripts/engine/validation.mjs";

const known = new Set(["bandage.remove-unconscious"]);
const flags = (entry, schemaVersion = 1) => ({ "foundry-automation": { schemaVersion, activities: { act1: entry } } });

test("readActivityProfile ignores unflagged, disabled, unknown, wrong id, wrong schema", () => {
  assert.equal(readActivityProfile({}, "act1", known), null);
  assert.equal(readActivityProfile(flags({ enabled: false, profile: "bandage.remove-unconscious" }), "act1", known), null);
  assert.equal(readActivityProfile(flags({ enabled: true, profile: "evil.script" }), "act1", known), null);
  assert.equal(readActivityProfile(flags({ enabled: true, profile: "bandage.remove-unconscious" }), "other", known), null);
  assert.equal(readActivityProfile(flags({ enabled: true, profile: "bandage.remove-unconscious" }, 2), "act1", known), null);
  assert.equal(readActivityProfile(flags({ enabled: true, profile: "bandage.remove-unconscious" }), "act1", known), "bandage.remove-unconscious");
});

const activity = (targets, { scaling = false, max = 1 } = {}) => ({
  item: { id: "item1", system: { uses: { max } } },
  consumption: { targets, scaling: { allowed: scaling } }
});

test("checkActivityConsumption requires exactly one unscaled item-use of own item", () => {
  assert.deepEqual(checkActivityConsumption(activity([{ type: "itemUses", target: "", value: "1" }])), { ok: true, index: 0 });
  assert.deepEqual(checkActivityConsumption(activity([{ type: "hitDice" }, { type: "itemUses", target: "item1", value: "1" }])), { ok: true, index: 1 });
  assert.equal(checkActivityConsumption(activity([])).ok, false);
  assert.equal(checkActivityConsumption(activity([{ type: "itemUses", target: "", value: "2" }])).ok, false);
  assert.equal(checkActivityConsumption(activity([{ type: "itemUses", target: "otherItem", value: "1" }])).ok, false);
  assert.equal(checkActivityConsumption(activity([{ type: "itemUses", value: "1" }], { scaling: true })).ok, false);
  assert.equal(checkActivityConsumption(activity([{ type: "itemUses", value: "1" }], { max: 0 })).ok, false);
});

test("consumeSelected", () => {
  assert.equal(consumeSelected(true, 0), true);
  assert.equal(consumeSelected({ resources: true }, 0), true);
  assert.equal(consumeSelected({ resources: [0] }, 0), true);
  assert.equal(consumeSelected({ resources: [] }, 0), false);
  assert.equal(consumeSelected(false, 0), false);
  assert.equal(consumeSelected(undefined, 0), false);
});

const item = (quantity, spent = 0, autoDestroy = true) =>
  doseState({ system: { quantity, uses: { max: 1, spent, autoDestroy } } });

test("dosesConsumed reads committed dnd5e updates", () => {
  // stack of 3, auto-destroy: quantity drops by one, spent resets
  assert.equal(dosesConsumed(item(3), "item1", { item: [{ _id: "item1", "system.uses.spent": 0, "system.quantity": 2 }], delete: [] }), 1);
  // last dose deleted
  assert.equal(dosesConsumed(item(1), "item1", { item: [], delete: ["item1"] }), 1);
  // no auto-destroy: spent increments
  assert.equal(dosesConsumed(item(1, 0, false), "item1", { item: [{ _id: "item1", "system.uses.spent": 1 }], delete: [] }), 1);
  // nothing for this item / skipped consumption
  assert.equal(dosesConsumed(item(3), "item1", { item: [{ _id: "other", "system.uses.spent": 1 }], delete: [] }), 0);
  assert.equal(dosesConsumed(item(3), "item1", undefined), 0);
  // two doses spent: not exactly one
  assert.equal(dosesConsumed(item(3), "item1", { item: [{ _id: "item1", "system.uses.spent": 0, "system.quantity": 1 }], delete: [] }), 2);
});
