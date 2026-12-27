import { test } from "node:test";
import assert from "node:assert/strict";
import { lightAt, lightUpdates } from "../scripts/light/auto-light.mjs";

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should be ${expected}`);
const day = { min: 0.1, max: 1, darkest: 0, brightest: 12, dayLength: 24 };

test("light goes from the darkest hour to the brightest one and back", () => {
  near(lightAt(0, day), 0.1);
  near(lightAt(6, day), 0.55);
  near(lightAt(12, day), 1);
  near(lightAt(18, day), 0.55);
  near(lightAt(23.999999999999, day), 0.1);
});

test("hours that cross midnight, uneven halves and other day lengths", () => {
  const late = { ...day, darkest: 22, brightest: 14 };
  near(lightAt(22, late), 0.1);
  near(lightAt(6, late), 0.55);
  near(lightAt(14, late), 1);
  near(lightAt(18, late), 0.55);
  near(lightAt(15, { ...day, brightest: 10, dayLength: 20 }), 0.55);
});

test("the same hour for both still gives a valid light", () => {
  for (let hour = 0; hour < 24; hour++) {
    const light = lightAt(hour, { ...day, brightest: 0 });
    assert.ok(light >= 0.1 && light <= 1);
  }
});

test("only automatic, lit, unlocked scenes that differ are updated", () => {
  const scene = (id, { auto = true, enabled = true, darknessLock = false, darknessLevel = 0 } = {}) => ({
    id, getFlag: () => auto, _source: { environment: { globalLight: { enabled }, darknessLock, darknessLevel } }
  });
  const scenes = [
    scene("yes"), scene("manual", { auto: false }), scene("unlit", { enabled: false }),
    scene("locked", { darknessLock: true }), scene("same", { darknessLevel: 0.45 })
  ];
  assert.deepEqual(lightUpdates(scenes, 0.45), [{ _id: "yes", environment: { darknessLevel: 0.45 } }]);
});
