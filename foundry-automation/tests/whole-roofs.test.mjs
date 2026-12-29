import { test } from "node:test";
import assert from "node:assert/strict";
import { wrapCompute, wrapMaskRender } from "../scripts/regions/whole-roofs.mjs";

// Areas are lists of cell names, so the polygon library is just set operations.
class Tree {
  constructor(cells) { this.cells = cells; }
  get isEmpty() { return !this.cells.length; }
  get clipperPaths() { return [this.cells]; }
  intersectClipper(path) { return new Tree(this.cells.filter(cell => path.includes(cell))); }
  intersectPolygon(shape) { return this.intersectClipper(shape.cells); }
}
class Polygon { constructor(cells) { this.cells = cells; } }
globalThis.PIXI = { Polygon };
globalThis.foundry = { data: { PolygonTree: { fromClipperPolyTree: tree => new Tree(tree.cells) } } };
globalThis.ClipperLib = {
  PolyType: {}, ClipType: {}, PolyFillType: {}, PolyTree: class {},
  Clipper: class {
    cells = new Set();
    AddPaths(paths) { paths.flat().forEach(cell => this.cells.add(cell)); }
    Execute(type, tree) { tree.cells = [...this.cells].sort(); }
  }
};

const roof = (elevation, ...cells) => ({ elevation, region: { polygonTree: new Tree(cells) } });

function exposure(core, surfaces, { type = "sight", occluded = [], boundaryShapes = [] } = {}) {
  globalThis.canvas = { masks: { occlusion: { occludedSurfaces: new Set(occluded) } } };
  const polygon = {
    config: { type, boundaryShapes },
    level: { id: "ground", elevation: { base: 0 } },
    scene: { isView: true, getSurfaces: () => surfaces }
  };
  return wrapCompute(() => core && new Tree(core))(polygon)?.cells ?? null;
}

test("a roof seen in part is shown whole, and the others stay hidden", () => {
  const roofs = [roof(10, "a1", "a2", "a3"), roof(10, "b1", "b2")];
  assert.deepEqual(exposure(["a1"], roofs), ["a1", "a2", "a3"]);
  assert.equal(exposure(null, roofs), null, "nothing in sight");
});

test("lights, floors and the roof over the token keep the core result", () => {
  const above = roof(10, "a1", "a2");
  assert.deepEqual(exposure(["a1"], [above], { type: "light" }), ["a1"]);
  assert.deepEqual(exposure(["a1"], [roof(0, "a1", "a2")]), ["a1"]);
  assert.deepEqual(exposure(["a1"], [roof(Infinity, "a1", "a2")]), ["a1"]);
  assert.deepEqual(exposure(["a1"], [above], { occluded: [above] }), ["a1"]);
});

test("a limited field of view limits the roof", () => {
  const roofs = [roof(10, "a1", "a2", "a3")];
  assert.deepEqual(exposure(["a1"], roofs, { boundaryShapes: [new Polygon(["a1", "a2"])] }), ["a1", "a2"]);
});

test("roofs count as current sight only while the vision mask renders", () => {
  const roofs = [{ renderable: false }, { renderable: false }, { renderable: false }];
  const vision = {
    light: { surfaceExposure: roofs[0], mask: { surfaceExposure: roofs[1] } },
    sight: { surfaceExposure: roofs[2] }
  };
  const shown = () => roofs.map(roof => roof.renderable);
  let during;
  wrapMaskRender(() => { during = shown(); }).call({ vision });
  assert.deepEqual(during, [true, true, true]);
  assert.deepEqual(shown(), [false, false, false]);
  assert.throws(() => wrapMaskRender(() => { throw new Error("lost context"); }).call({ vision }));
  assert.deepEqual(shown(), [false, false, false]);
  assert.equal(wrapMaskRender(() => "drawn").call({}), "drawn", "no scene drawn");
});
