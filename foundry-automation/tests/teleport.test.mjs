import { test } from "node:test";
import assert from "node:assert/strict";
import { teleportPosition, teleportSelected } from "../scripts/teleport/teleport.mjs";

const S = 100;
const ground = { id: "ground", elevation: { base: 0 } };
const roof = { id: "roof", elevation: { base: 20 } };

function token(size = 1, rest = {}) {
  const moves = [];
  return {
    moves, name: "token", locked: false,
    _source: { x: 0, y: 0, width: size, height: size, shape: 4, elevation: 5, level: "ground" },
    getCenterPoint: ({ width, height }) => ({ x: width * S / 2, y: height * S / 2 }),
    getSnappedPosition: ({ x, y }) => ({ x: Math.round(x / S) * S, y: Math.round(y / S) * S }),
    move: async (...args) => moves.push(args),
    ...rest
  };
}

test("the token lands under the cursor, whatever its size", () => {
  assert.deepEqual(teleportPosition(token(), { x: 730, y: 210 }, ground), { x: 700, y: 200, elevation: 5, level: "ground" });
  assert.deepEqual(teleportPosition(token(2), { x: 730, y: 210 }, ground), { x: 600, y: 100, elevation: 5, level: "ground" });
});

test("on another level it lands on the floor", () => {
  assert.deepEqual(teleportPosition(token(), { x: 50, y: 50 }, roof), { x: 0, y: 0, elevation: 20, level: "roof" });
});

test("only one unlocked token inside the scene, and not for players while paused", () => {
  const warnings = [];
  globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
  globalThis.game = { paused: false, user: { isGM: false }, i18n: { format: key => key } };
  const press = (documents, x = 50) => {
    warnings.length = 0;
    globalThis.canvas = {
      ready: true, level: ground, mousePosition: { x, y: 50 },
      dimensions: { sceneRect: { contains: x => x >= 0 } },
      tokens: { controlled: documents.map(document => ({ document })) }
    };
    return teleportSelected();
  };
  const one = token();
  assert.equal(press([]), false, "nothing selected: other uses of the key still work");
  assert.equal(press([one]), true);
  assert.equal(one.moves.length, 1);
  const [position, options] = one.moves[0];
  assert.equal(position.action, "displace");
  assert.equal(options.constrainOptions.ignoreWalls, true);

  press([one, token()]);
  assert.match(warnings[0], /OnlyOne/);
  press([one], -5);
  const locked = token(1, { locked: true });
  press([locked]);
  assert.match(warnings[0], /Locked/);
  game.paused = true;
  press([one]);
  assert.match(warnings[0], /Paused/);
  assert.equal(one.moves.length + locked.moves.length, 1);
  game.user.isGM = true;
  press([one]);
  assert.equal(one.moves.length, 2, "a pause doesn't stop the GM");
});
