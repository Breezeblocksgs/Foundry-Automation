import { test } from "node:test";
import assert from "node:assert/strict";
import { wrapIsExpiryEvent } from "../scripts/targeting/turn-expiry.mjs";

const [orc, elf, bat] = ["orc", "elf", "bat"];
/** The orc's turn just ended and the elf's began; the bat is not fighting. */
const combatants = { orc: { id: "c-orc" }, elf: { id: "c-elf" } };
const combat = {
  combatant: combatants.elf, previous: { combatantId: "c-orc" },
  getCombatantsByActor: actor => combatants[actor] ? [combatants[actor]] : []
};
/** dnd5e's answer without a combat of its own: yes at anybody's matching turn edge. */
const expires = (special, actor, { event = special.endsWith("Start") ? "turnStart" : "turnEnd", source = null, start = { combat: null }, dnd5e = true } = {}) =>
  wrapIsExpiryEvent(() => dnd5e).call({ specialDuration: special, actor, start, getSourceActor: () => source }, event, { combat });

test("an effect from before the combat ends at its own creature's turn", () => {
  assert.equal(expires("targetEnd", orc), true);
  assert.equal(expires("targetEnd", elf), false);
  assert.equal(expires("targetStart", elf), true);
  assert.equal(expires("targetStart", orc), false);
  assert.equal(expires("sourceEnd", elf, { source: orc }), true);
  assert.equal(expires("sourceEnd", orc, { source: elf }), false);
  assert.equal(expires("sourceStart", orc, { source: elf }), true);
});

test("dnd5e decides everything else", () => {
  assert.equal(expires("targetEnd", bat), true, "not in the combat");
  assert.equal(expires("sourceEnd", elf, { source: null }), true, "the source is gone");
  assert.equal(expires("targetEnd", elf, { event: "updateWorldTime" }), true);
  assert.equal(expires("targetEnd", elf, { start: { combat } }), true, "it has its own combat");
  assert.equal(expires("targetEnd", orc, { dnd5e: false }), false);
});
