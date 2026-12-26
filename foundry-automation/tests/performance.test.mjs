import { test } from "node:test";
import assert from "node:assert/strict";
import { createPolygonCache, createRefreshFilter, wrapUpdateGeometry } from "../scripts/performance/performance.mjs";

test("light geometry is rebuilt only when its outline, place or edges change", () => {
  globalThis.canvas = { scene: { _source: { grid: { size: 100 } } } };
  let builds = 0;
  const update = wrapUpdateGeometry(function () { builds++; this._geometry ??= {}; });
  const shape = (points, x = 0, radius = 5) => ({ points, origin: { x, y: 0 }, config: { radius } });
  const source = { shape: shape([0, 0, 1, 1]), _flags: { renderSoftEdges: true } };
  const run = () => { const before = builds; update.call(source); return builds - before; };

  assert.equal(run(), 1);
  source.shape = shape([0, 0, 1, 1]);
  assert.equal(run(), 0, "same outline in a new shape");
  source.shape = shape([0, 0, 1, 2]);
  assert.equal(run(), 1, "a point moved");
  source.shape.points[3] = 3;
  assert.equal(run(), 1, "points edited in place");
  source.shape = shape([0, 0, 1, 3], 9);
  assert.equal(run(), 1, "the light moved");
  source.shape = shape([0, 0, 1, 3], 9, 6);
  assert.equal(run(), 1, "the radius changed");
  source._flags.renderSoftEdges = false;
  assert.equal(run(), 1, "soft edges changed");
  source._geometry = null;
  assert.equal(run(), 1, "the geometry was discarded");
  source.shape = {};
  assert.equal(run() + run(), 2, "other shapes always use the core path");
});

test("token wall sweeps are reused until a wall changes", () => {
  const cache = createPolygonCache();
  class Sweep {}
  let sweeps = 0;
  const create = cache.wrapCreate(() => ({ id: ++sweeps }), Sweep);
  const level = {};
  const box = { x: 0, y: 0, width: 100, height: 100 };
  const run = (origin = { x: 1, y: 1, elevation: 0 }, config = {}) =>
    create.call(Sweep, origin, { type: "move", level, boundingBox: box, ...config }).id;

  const first = run();
  assert.equal(run(), first);
  assert.notEqual(run({ x: 2, y: 1, elevation: 0 }), first);
  assert.notEqual(run(undefined, { level: {} }), first, "a cloned level has its own walls");
  assert.notEqual(run(undefined, { type: "sight" }), run(undefined, { type: "sight" }), "only movement sweeps");
  assert.notEqual(run(undefined, { radius: 5 }), first, "extra options are never cached");
  const walls = new Map();
  cache.wrapEdgeChange(Map.prototype.set).call(walls, "wall", 1);
  assert.equal(walls.get("wall"), 1);
  assert.notEqual(run(), first, "a wall changed");
});

test("refreshToken is skipped only when a visibility test changed nothing", () => {
  const calls = [];
  const filter = createRefreshFilter();
  const callAll = filter.wrapCallAll((hook, ...args) => calls.push([hook, ...args]));
  let visible = true;
  const apply = filter.wrapApply(function () {
    this.renderFlags.clear();
    this.visible = visible;
    callAll("sightRefresh");
    callAll("refreshToken", this);
  });
  const token = { visible: true, renderable: true, mesh: { visible: true }, detectionFilter: null };
  const run = (...flags) => {
    calls.length = 0;
    token.renderFlags = new Set(flags);
    apply.call(token);
    return calls.map(([hook]) => hook);
  };
  assert.deepEqual(run("refreshVisibility"), ["sightRefresh"]);
  assert.deepEqual(run("refreshVisibility", "refreshPosition"), ["sightRefresh", "refreshToken"]);
  visible = false;
  assert.deepEqual(run("refreshVisibility"), ["sightRefresh", "refreshToken"]);
  calls.length = 0;
  callAll("refreshToken", token);
  assert.equal(calls.length, 1, "calls from outside a refresh always pass");
});
