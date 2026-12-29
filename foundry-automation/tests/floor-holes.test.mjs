import { test } from "node:test";
import assert from "node:assert/strict";
import { wrapSurfaceCollision } from "../scripts/regions/floor-holes.mjs";

// A floor at 10 covering x 0-100, open where x is 40-60.
const floor = (hole = true, elevation = 10) => ({
  elevation,
  region: {
    shapes: [{ hole: false }, { hole }],
    polygonTree: { testPoint: ({ x }) => x >= 0 && x <= 100 && !(hole && x > 40 && x < 60) }
  }
});
const at = (x, elevation) => ({ x, y: 0, elevation });

function blocked(origin, destination, surfaces = [floor()], { core = true, ...options } = {}) {
  const scene = { getSurfaces: () => surfaces };
  return wrapSurfaceCollision(() => core).call(scene, origin, destination, { type: "sight", mode: "any", ...options });
}

test("from above, a target under the hole is seen and one under solid floor is not", () => {
  assert.equal(blocked(at(80, 12), at(50, 2)), false);
  assert.equal(blocked(at(80, 12), at(20, 2)), true);
});

test("from below, the floor blocks as in core", () => {
  assert.equal(blocked(at(50, 2), at(80, 12)), true);
});

test("a floor without holes, or a second solid floor in between, still blocks", () => {
  assert.equal(blocked(at(80, 12), at(50, 2), [floor(false)]), true);
  assert.equal(blocked(at(80, 22), at(50, 2), [floor(), floor(false, 20)]), true);
});

test("other checks and unexplained hits keep the core answer", () => {
  assert.equal(blocked(at(80, 12), at(50, 2), undefined, { type: "light" }), true);
  assert.equal(blocked(at(80, 12), at(50, 2), undefined, { core: false }), false);
  assert.equal(blocked(at(80, 12), at(50, 2), []), true);
  assert.equal(blocked(at(80, 12), at(50, 2), undefined, { tMax: 0.1 }), true, "the floor is outside the tested part");
});
