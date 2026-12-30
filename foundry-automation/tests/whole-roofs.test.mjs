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
// A wall stands on the cell `a` = `b` and hides the cells in `hides`. A cell's point is its index in CELLS.
const CELLS = ["a1", "a2", "a3", "b1", "b2"];
const point = cell => ({ x: CELLS.indexOf(cell), y: 0 });
const wall = (cell, hides, type = "wall") => ({ type, a: point(cell), b: point(cell), hides });
class Sight {
  initialize(origin, config) { this.config = config; }
  _testEdgeInclusion() { return true; }
  compute() {
    const hidden = this.config.walls.filter(edge => this._testEdgeInclusion(edge)).flatMap(edge => edge.hides);
    this.cells = CELLS.filter(cell => !hidden.includes(cell));
    return this;
  }
}
globalThis.CONST = { CLIPPER_SCALING_FACTOR: 1 };
globalThis.PIXI = { Polygon };
globalThis.foundry = { data: { PolygonTree: { fromClipperPolyTree: tree => new Tree(tree.cells) } } };
globalThis.ClipperLib = {
  PolyType: { ptSubject: 0, ptClip: 1 }, ClipType: { ctUnion: 0, ctDifference: 1 }, PolyFillType: {}, PolyTree: class {},
  JoinType: {}, EndType: {},
  ClipperOffset: class {
    AddPaths(paths) { this.paths = paths; }
    Execute(solution) { solution.push(...this.paths); }
  },
  Clipper: class {
    static PointInPolygon({ X }, path) { return path.includes(CELLS[X]) ? 1 : 0; }
    sets = [new Set(), new Set()];
    AddPaths(paths, role) { paths.flat().forEach(cell => this.sets[role].add(cell)); }
    Clear() { this.sets.forEach(set => set.clear()); }
    Execute(type, tree) { tree.cells = [...this.sets[0]].filter(cell => !type || !this.sets[1].has(cell)).sort(); }
  }
};

const roof = (elevation, ...cells) => ({ elevation, region: { polygonTree: new Tree(cells) } });

function exposure(core, surfaces, { type = "sight", occluded = [], boundaryShapes = [], walls = [] } = {}) {
  globalThis.canvas = { masks: { occlusion: { occludedSurfaces: new Set(occluded) } } };
  const polygon = Object.assign(new Sight(), {
    config: { type, boundaryShapes, walls },
    level: { id: "ground", elevation: { base: 0 } },
    scene: { isView: true, getSurfaces: () => surfaces, grid: { size: 100 } }
  });
  return wrapCompute(() => core && new Tree(core))(polygon)?.cells ?? null;
}

test("a roof seen in part is shown whole, and the others stay hidden", () => {
  const roofs = [roof(10, "a1", "a2", "a3"), roof(10, "b1", "b2")];
  assert.deepEqual(exposure(["a1"], roofs), ["a1", "a2", "a3"]);
  assert.equal(exposure(null, roofs), null, "nothing in sight");
});

test("another building's walls cut the roof behind them, its own walls don't", () => {
  const roofs = [roof(10, "a1", "a2", "a3"), roof(10, "b1", "b2")];
  const own = wall("b1", ["b1", "b2"]), front = wall("a1", ["a2", "a3", "b2"]);
  assert.deepEqual(exposure(["a1", "b1"], roofs, { walls: [own, front] }), ["a1", "a2", "a3", "b1"]);
  assert.deepEqual(exposure(["b1"], [roofs[1]], { walls: [wall("b1", ["b2"], "source")] }), ["b1"], "darkness still hides");
});

test("lights, floors and the roof over the token keep the core result", () => {
  const above = roof(10, "a1", "a2");
  assert.deepEqual(exposure(["a1"], [above], { type: "light" }), ["a1"]);
  assert.deepEqual(exposure(["a1"], [roof(0, "a1", "a2")]), ["a1"]);
  assert.deepEqual(exposure(["a1"], [roof(Infinity, "a1", "a2")]), ["a1"]);
  assert.deepEqual(exposure(["a1"], [above], { type: "light", occluded: [above] }), ["a1"]);
});

test("an opened building shows no more than its walls allow, even with a second surface above", () => {
  const floor = roof(10, "a1", "a2"), top = roof(20, "a1", "a2"), other = roof(10, "b1", "b2");
  assert.equal(exposure(["a1"], [floor, top], { occluded: [floor] }), null);
  assert.deepEqual(exposure(["a1", "b1"], [floor, other, top], { occluded: [floor] }), ["b1", "b2"]);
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
