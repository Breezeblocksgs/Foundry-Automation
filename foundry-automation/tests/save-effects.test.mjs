import { test } from "node:test";
import assert from "node:assert/strict";
import { savedActors, wrapApplyEffects } from "../scripts/targeting/save-effects.mjs";

const save = (uuid, result, forceSuccess = false) => ({
  rolls: [{ isSuccess: result === "pass", isFailure: result === "fail" }], system: { forceSuccess }, getAssociatedActor: () => ({ uuid })
});

/** A card with a Poisoned effect and a Marked one that always applies, both ticked. The tray copies dnd5e's Apply. */
function card(saves, { targets = ["orc", "elf", "bat"], onSave = [false, true], checked = ["poison", "mark"], manual = false } = {}) {
  const applied = [], notes = [];
  globalThis.fromUuidSync = uuid => ({ name: uuid, actor: { uuid: `Actor.${uuid}` } });
  globalThis.game = { settings: { get: () => manual ? "manual" : "always" }, i18n: { format: (_key, { effects, names }) => `${effects}: ${names}` } };
  globalThis.ui = { notifications: { info: text => notes.push(text) } };
  const recorded = { get targets() { return Iterator.from(targets); } };
  const tray = {
    open: true, targetList: undefined,
    effects: [{ uuid: "Effect.poison", id: "poison", name: "poison" }, { uuid: "Effect.mark", id: "mark", name: "mark" }],
    effectChecked: uuid => checked.includes(uuid.split(".")[1]),
    closest: () => ({ querySelector: () => recorded }),
    chatMessage: {
      getAssociatedRolls: () => saves,
      getAssociatedActivity: () => ({ effects: [{ _id: "poison", onSave: onSave[0] }, { _id: "mark", onSave: onSave[1] }] })
    },
    apply: wrapApplyEffects(async function () {
      const effects = this.effects.filter(e => this.effectChecked(e.uuid));
      for (const uuid of (this.targetList ?? recorded).targets) {
        await null;
        for (const { id } of effects) applied.push(`${uuid} ${id}`);
      }
      if (!manual) this.open = !this.open;
    })
  };
  return { tray, notes, run: async () => { await tray.apply(); return applied.sort(); } };
}

test("whoever saved only gets the effects that always apply", async () => {
  const { tray, notes, run } = card([save("Actor.orc", "pass"), save("Actor.elf", "fail")]);
  assert.deepEqual(await run(), ["bat mark", "bat poison", "elf mark", "elf poison", "orc mark"], "the bat has not rolled");
  assert.deepEqual(notes, ["poison: orc"]);
  assert.equal(tray.open, false);
  assert.deepEqual([tray.effects.length, tray.targetList], [2, undefined], "the tray is left as it was");
});

test("nobody gets a poison everyone resisted", async () => {
  const { run, notes } = card(["orc", "elf", "bat"].map(name => save(`Actor.${name}`, "pass")), { checked: ["poison"] });
  assert.deepEqual(await run(), []);
  assert.deepEqual(notes, ["poison: orc, elf, bat"]);
});

test("nothing changes when every effect always applies, or the activity has no such option", async () => {
  for (const onSave of [[true, true], [undefined, undefined]]) {
    const { run, notes } = card([save("Actor.orc", "pass")], { targets: ["orc"], onSave });
    assert.deepEqual(await run(), ["orc mark", "orc poison"]);
    assert.deepEqual(notes, []);
  }
});

test("a tray the user closes by hand is not closed", async () => {
  const { tray, run } = card([save("Actor.orc", "pass")], { manual: true });
  await run();
  assert.equal(tray.open, true);
});

test("the last roll decides, and a forced success counts", () => {
  const saved = (...saves) => [...savedActors({ getAssociatedRolls: () => saves })];
  assert.deepEqual(saved(save("a", "pass"), save("a", "fail")), []);
  assert.deepEqual(saved(save("a", "fail"), save("a", "pass")), ["a"]);
  assert.deepEqual(saved(save("a", "fail", true)), ["a"]);
  assert.deepEqual(saved(save("a", "none")), []);
});
