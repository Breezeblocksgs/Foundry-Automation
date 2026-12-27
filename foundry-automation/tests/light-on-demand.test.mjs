import { test } from "node:test";
import assert from "node:assert/strict";
import { LIGHT_IDS, availableLights, heldLights, registerLightOnDemand, toggledLights } from "../scripts/light/light-on-demand.mjs";

const PT = { torch: "Tocha", hoodedLantern: "Lanterna Coberta" };
globalThis.game = {
  i18n: { localize: key => PT[key.split(".").at(-1)] ?? key },
  settings: { get: () => ({}) }
};
const item = (name, { quantity = 1, identifier = "" } = {}) => ({ name, identifier, system: { quantity } });
const flags = lights => ({ "foundry-automation": { lights } });

test("light sources are found by name in any word order, by translated name and by identifier", () => {
  const held = (...items) => heldLights({ items });
  assert.deepEqual(held(item("Lantern, Hooded"), item("Bullseye Lantern")), ["hoodedLantern", "bullseyeLantern"]);
  assert.deepEqual(held(item("tocha"), item("Lanterna coberta")), ["hoodedLantern", "torch"]);
  assert.deepEqual(held(item("Vela", { identifier: "candle" })), ["candle"]);
  assert.deepEqual(held(item("Torch", { quantity: 0 }), item("Candle of Invocation"), { name: "Lamp", system: {} }), []);
  assert.deepEqual(heldLights(null), []);
});

test("players see what they carry or have lit; GMs see everything", () => {
  const token = { actor: { items: [item("Torch")] }, flags: flags(["lamp", "bogus"]) };
  assert.deepEqual(availableLights(token, false), ["lamp", "torch"]);
  assert.deepEqual(availableLights({ actor: { items: [] } }, false), []);
  assert.deepEqual(availableLights({ actor: null }, true), LIGHT_IDS);
});

test("a player swaps the light, a GM adds to it, and both put it out", () => {
  assert.deepEqual(toggledLights(["torch"], "lamp", false), ["lamp"]);
  assert.deepEqual(toggledLights(["torch"], "lamp", true), ["torch", "lamp"]);
  assert.deepEqual(toggledLights(["torch", "lamp"], "torch", false), ["lamp"]);
});

test("lights follow the token, and only a real change refreshes the canvas", () => {
  const hooks = {};
  let refreshes = 0;
  const alive = new Map();
  globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
  globalThis.foundry = {
    utils: { deepClone: structuredClone },
    data: { LightData: class {
      constructor(data) { Object.assign(this, { darkness: { min: 0, max: 1 } }, data); }
      toObject() { return { ...this }; }
    } }
  };
  globalThis.CONFIG = { Canvas: { lightSourceClass: class {
    constructor({ sourceId }) { this.sourceId = sourceId; }
    initialize(data) { this.data = data; }
    add() { alive.set(this.sourceId, this); }
    destroy() { alive.delete(this.sourceId); }
  } } };
  const document = {
    id: "t", rendered: true, hidden: false, level: "a", rotation: 0, flags: flags(["torch", "lamp"]), x: 0,
    getLightOrigin() { return { x: this.x, y: 0, elevation: 0 }; }
  };
  const token = document.object = { document, externalRadius: 50, getLightRadius: units => units * 10 };
  globalThis.canvas = {
    ready: true, environment: { darknessLevel: 0 }, tokens: { placeables: [token] },
    perception: { update: () => { refreshes += 1; } }
  };
  registerLightOnDemand();

  hooks.updateToken(document);
  assert.deepEqual([...alive.keys()].sort(), ["foundry-automation.t.lamp", "foundry-automation.t.torch"]);
  assert.equal(alive.get("foundry-automation.t.torch").data.dim, 400);
  hooks.refreshToken(token);
  assert.equal(refreshes, 1, "nothing changed");
  document.x = 100;
  hooks.refreshToken(token);
  assert.equal(alive.get("foundry-automation.t.torch").data.x, 100);
  assert.equal(refreshes, 2);
  document.flags = flags(["lamp"]);
  hooks.updateToken(document);
  assert.deepEqual([...alive.keys()], ["foundry-automation.t.lamp"]);
  document.hidden = true;
  hooks.updateToken(document);
  assert.equal(alive.size, 0);
});
