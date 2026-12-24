import { test } from "node:test";
import assert from "node:assert/strict";
import { hasSound, isEmitting, onPlayMessage, readSound } from "../scripts/sound/token-sound.mjs";
import { showsRadius } from "../scripts/sound/radius-gizmo.mjs";

const token = (sound, extra) => ({ flags: { "foundry-automation": { sound } }, ...extra });
const on = { enabled: true, path: "growl.ogg" };

test("sounds are off by default and partial settings get defaults", () => {
  assert.equal(readSound({}).enabled, false);
  assert.equal(hasSound({}), false);
  assert.equal(hasSound(token({ enabled: true })), false, "no file chosen");
  const sound = readSound(token({ ...on, darkness: { min: 0.5 }, effects: { base: { type: "lowpass" } } }));
  assert.deepEqual(sound.darkness, { min: 0.5, max: 1 });
  assert.deepEqual(sound.effects, { base: { type: "lowpass", intensity: 5 }, muffled: { type: "", intensity: 5 } });
});

test("a token emits only when enabled, continuous, visible and in its darkness range", () => {
  assert.equal(isEmitting(token(on), 0), true);
  assert.equal(isEmitting(token({ ...on, enabled: false }), 0), false);
  assert.equal(isEmitting(token({ ...on, continuous: false }), 0), false);
  assert.equal(isEmitting(token({ ...on, radius: null }), 0), false);
  assert.equal(isEmitting(token(on, { hidden: true }), 0), false);
  const night = token({ ...on, darkness: { min: 0.7, max: 1 } });
  assert.equal(isEmitting(night, 0.5), false);
  assert.equal(isEmitting(night, 0.7), true);
});

test("a play message only works for a token the sender owns", () => {
  const owned = { documentName: "Token", testUserPermission: user => user.id === "owner" };
  globalThis.fromUuidSync = uuid => uuid === "t" ? owned : null;
  globalThis.game = { users: new Map([["owner", { id: "owner" }], ["other", { id: "other" }]]) };
  const played = [];
  const send = (message, sender) => onPlayMessage(message, sender, t => played.push(t));
  send({ kind: "playSound", tokenUuid: "t" }, "other");
  send({ kind: "playSound", tokenUuid: "missing" }, "owner");
  send({ kind: "request", tokenUuid: "t" }, "owner");
  send({ kind: "playSound", tokenUuid: "t" }, undefined);
  assert.equal(played.length, 0);
  send({ kind: "playSound", tokenUuid: "t" }, "owner");
  assert.deepEqual(played, [owned]);
});

test("the radius shows only when asked, even for a hidden token without a file", () => {
  assert.equal(showsRadius(token(on)), false);
  assert.equal(showsRadius(token({ enabled: false, showRadius: true })), false);
  assert.equal(showsRadius(token({ enabled: true, showRadius: true, radius: 0 })), false);
  assert.equal(showsRadius(token({ enabled: true, showRadius: true }, { hidden: true })), true);
});
