import { test } from "node:test";
import assert from "node:assert/strict";
import { fitBox } from "../scripts/ui/status-names.mjs";

test("the status list stays whole on the screen", () => {
  const screen = { width: 1000, height: 600 };
  const fit = (left, top, width = 300, height = 400) => fitBox({ left, top, width, height }, screen);
  assert.deepEqual(fit(100, 100), { x: 0, y: 0, scale: 1 });
  assert.deepEqual(fit(100, 500), { x: 0, y: -308, scale: 1 }, "past the bottom");
  assert.deepEqual(fit(900, -50), { x: -208, y: 58, scale: 1 }, "past the right and the top");
  const big = fit(100, 100, 600, 1168);
  assert.deepEqual(big, { x: 0, y: -92, scale: 0.5 }, "taller than the screen");
});
