import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  isHidden, levelsOf, onCanvasTearDown, toggleLevel, wrapDrawMeshes, wrapIsVisible, wrapTestCulled
} from "../scripts/levels/hidden-levels.mjs";

globalThis.ui = { nav: { render() {} } };
const scene = {};
const level = (id, bottom, top) => ({ id, parent: scene, elevation: { bottom, top } });
const [ground, upper, attic] = scene.levels = [level("ground", 0, 10), level("upper", 10, 20), level("attic", 20, 30)];
const doc = (elevation, levels = [], rest = {}) => ({ parent: scene, elevation, levels: new Set(levels), ...rest });
const ids = document => levelsOf(document).map(({ id }) => id);

beforeEach(() => {
  globalThis.canvas = { ready: false, level: ground };
  onCanvasTearDown(canvas); // leaving for a blank canvas shows everything
});

test("elevation picks the level something stands on", () => {
  assert.deepEqual(ids(doc(10, ["ground", "upper"])), ["upper"], "a floor also seen from below");
  assert.deepEqual(ids(doc(10, ["ground"])), ["upper"], "a roof listed only where it is seen from");
  assert.deepEqual(ids(doc(5)), ["ground"], "no list means every level");
  assert.deepEqual(ids(doc(30, ["ground", "attic"])), ["attic"], "the top of the highest level");
  assert.deepEqual(ids(doc({ bottom: 10, top: 20 }, ["ground", "upper"])), ["upper"], "regions use their bottom");
  assert.deepEqual(ids(doc({ bottom: -Infinity, top: Infinity }, ["upper"])), ["upper"]);
  assert.deepEqual(ids(doc(undefined, ["ground", "upper"])), ["ground", "upper"], "walls have no elevation");
  assert.deepEqual(ids(doc(99, ["ground"])), ["ground"], "outside every level");
  assert.deepEqual(ids(doc(5, [], { documentName: "Token", level: "upper", levels: undefined })), ["upper"]);
});

test("something is hidden only with all of its levels", () => {
  const wall = doc(undefined, ["ground", "upper"]);
  assert.equal(isHidden(wall), false);
  toggleLevel(upper);
  assert.equal(isHidden(wall), false);
  assert.equal(isHidden(doc(12)), true);
  toggleLevel(ground);
  assert.equal(isHidden(wall), true);
  toggleLevel(upper);
  assert.equal(isHidden(doc(12)), false, "a second click shows it");
});

test("entering a hidden level shows it, redrawing the current one doesn't", () => {
  toggleLevel(ground);
  toggleLevel(upper);
  toggleLevel(attic);
  onCanvasTearDown(canvas, { nextLevel: ground });
  assert.equal(isHidden(doc(5)), true);
  onCanvasTearDown(canvas, { nextLevel: upper });
  assert.equal(isHidden(doc(12)), false);
  assert.equal(isHidden(doc(22)), true, "the others stay hidden");
});

test("objects and lights of a hidden level aren't drawn, except previews", () => {
  const visible = wrapIsVisible(() => true);
  const doorVisible = wrapIsVisible(() => true, door => door.wall);
  const draw = wrapDrawMeshes(() => ({ illumination: 1 }));
  const object = { document: doc(12) };
  assert.equal(visible.call(object), true);
  toggleLevel(upper);
  assert.equal(visible.call(object), false);
  assert.equal(visible.call({ ...object, isPreview: true }), true);
  assert.equal(doorVisible.call({ wall: { document: doc(undefined, ["upper"]) } }), false);
  assert.deepEqual(draw.call({ object }), {});
  assert.deepEqual(draw.call({ object: null }), { illumination: 1 }, "the scene's own light");
  assert.equal(wrapIsVisible(() => false).call({ document: doc(5) }), false, "never shows more than core");
});

test("a hidden floor stops covering tokens, only during the check", () => {
  const getSurfaces = () => [{ region: doc({ bottom: 10, top: 10 }) }];
  const shown = Object.create({ getSurfaces });
  canvas.scene = shown;
  const culled = wrapTestCulled(() => canvas.scene.getSurfaces({}).length > 0);
  assert.equal(culled.call({}), true);
  toggleLevel(upper);
  assert.equal(culled.call({}), false);
  assert.equal(shown.getSurfaces, getSurfaces);
});
