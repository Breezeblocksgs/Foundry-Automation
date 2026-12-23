import { test } from "node:test";
import assert from "node:assert/strict";
import { blockDragging, targetElevation, wrapMoveIn } from "../scripts/regions/change-level.mjs";

const bounded = { bottom: 10, top: 20, base: 10 };
const roof = { bottom: 30, top: Infinity, base: 30 };

test("targetElevation follows the mode, falling back to the minimum on unbounded levels", () => {
  assert.equal(targetElevation(bounded, undefined), 10);
  assert.equal(targetElevation(bounded, "minimum"), 10);
  assert.equal(targetElevation(bounded, "average"), 15);
  assert.equal(targetElevation(bounded, "maximum"), 20);
  assert.equal(targetElevation(roof, "average"), 30);
  assert.equal(targetElevation(roof, "maximum"), 30);
  assert.equal(targetElevation({ bottom: -Infinity, top: 0, base: 0 }, "average"), 0);
});

async function run({ mode, isSelf = true, change = { level: "one" } }) {
  const moves = [];
  const token = {
    _source: { level: "ground", elevation: 0 },
    parent: { levels: new Map([["one", { id: "one", elevation: bounded }]]) },
    move: async destination => { moves.push(destination); }
  };
  const system = { behavior: { getFlag: (_scope, key) => key === "elevationMode" ? mode : undefined } };
  await wrapMoveIn(async function () {
    assert.equal(this, system);
    Object.assign(token._source, change);
  }).call(system, { user: { isSelf }, data: { token } });
  return moves;
}

test("sets the elevation even when the level change left it untouched", async () => {
  assert.deepEqual(await run({}), [{ elevation: 10, level: "one", action: "displace" }]);
  assert.equal((await run({ mode: "average" }))[0].elevation, 15);
});

test("does nothing when declined, already correct, or moved by another user", async () => {
  assert.deepEqual(await run({ change: {} }), []);
  assert.deepEqual(await run({ change: { level: "one", elevation: 10 } }), []);
  assert.deepEqual(await run({ isSelf: false }), []);
});

/** Drive the wrapper through a fake core prompt; `answer` receives the dialog and the hooks. */
async function prompt(answer, { enabled = true, direction } = {}) {
  const hooks = {};
  globalThis.CONST = { MOVEMENT_DIRECTIONS: { UP: 1, DOWN: 2, UP_RIGHT: 9 } };
  globalThis.Hooks = {
    on: (name, fn) => { (hooks[name] ??= []).push(fn); return fn; },
    off: (name, fn) => { hooks[name] = hooks[name].filter(f => f !== fn); }
  };
  const log = [];
  const region = {};
  const at = x => ({ x, y: 0, elevation: 0, level: "ground" });
  const movement = { id: "m", origin: at(0), passed: { waypoints: [at(100), at(200), at(300)] } };
  const token = {
    id: "t", _source: { x: 290, y: 0, level: "ground", elevation: 0 }, movement, regions: new Set([region]),
    parent: {
      levels: new Map([["one", { id: "one", elevation: bounded }]]),
      grid: { getShiftedPoint: ({ x, y }, d) => ({ x: x + (d & 8 ? 100 : 0) - (d & 4 ? 100 : 0), y: y + (d & 2 ? 100 : 0) - (d & 1 ? 100 : 0) }) }
    },
    getSnappedPosition: ({ x, y }) => ({ x: Math.round(x / 100) * 100, y: Math.round(y / 100) * 100 }),
    // Region: columns 200-300, rows 0-100.
    testInsideRegion: (_region, { x, y }) => x >= 200 && x <= 300 && y >= 0 && y <= 100,
    stopMovement: () => log.push("stop"),
    move: async destination => { log.push(destination); }
  };
  const system = { region, behavior: { uuid: "b", getFlag: (_scope, key) => ({ stopOnDenial: enabled, returnDirection: direction })[key] } };
  const canMove = () => (hooks.preMoveToken ?? []).every(fn => fn(token) !== false);
  await wrapMoveIn(async () => {
    let close;
    const dialog = {
      id: "dialog-b-t", options: { buttons: { yes: { callback: () => ({ level: "one" }) }, no: { callback: () => false } } },
      addEventListener: (_type, fn) => { close = fn; }
    };
    for (const fn of hooks.renderDialogV2 ?? []) fn(dialog);
    log.push(canMove() ? "free" : "held");
    if (answer !== "close" && dialog.options.buttons[answer].callback()) token._source.level = "one";
    close?.();
    log.push("resume"); // core resumes the paused movement here
  }).call(system, { user: { isSelf: true }, data: { token, movement } });
  assert.ok(canMove());
  assert.equal(Object.values(hooks).flat().length, 0);
  return log;
}

test("denying or closing the prompt stops the movement and returns the token outside the region", async () => {
  const back = { x: 100, y: 0, elevation: 0, level: "ground", action: "displace" };
  assert.deepEqual(await prompt("no"), ["held", "stop", "resume", back]);
  assert.deepEqual(await prompt("close"), ["held", "stop", "resume", back]);
});

test("accepting still changes level and elevation", async () => {
  assert.deepEqual(await prompt("yes"), ["held", "resume", { elevation: 10, level: "one", action: "displace" }]);
});

test("denial leaves the token alone when the option is off", async () => {
  assert.deepEqual(await prompt("no", { enabled: false }), ["free", "resume"]);
});

test("a return direction lands on the first space outside the region that way", async () => {
  const landing = async direction => { const { x, y } = (await prompt("no", { direction })).at(-1); return [x, y]; };
  assert.deepEqual(await landing("UP"), [300, -100]);
  assert.deepEqual(await landing("DOWN"), [300, 200]); // row 100 is still inside
  assert.deepEqual(await landing("UP_RIGHT"), [400, -100]);
  assert.deepEqual(await landing("automatic"), [100, 0]);
});

test("blockDragging refuses only drags that enter a region set to block them", () => {
  const warnings = [];
  globalThis.ui = { notifications: { warn: message => warnings.push(message) } };
  globalThis.game = { i18n: { format: key => key } };
  const drag = ({ method = "dragging", action = "walk", from = 0, to = 200, flag = true, disabled = false, hidden = false } = {}) => blockDragging({
    name: "t",
    parent: { regions: [{ hidden, behaviors: [{ type: "changeLevel", disabled, getFlag: () => flag }] }] },
    testInsideRegion: (_region, { x }) => x >= 200
  }, { method, origin: { x: from }, destination: { x: to }, passed: { waypoints: [{ action }] } });
  assert.equal(drag(), false);
  assert.equal(warnings.length, 1);
  for (const allowed of [{ method: "keyboard" }, { action: "displace" }, { from: 200 }, { to: 100 }, { flag: false }, { disabled: true }, { hidden: true }]) {
    assert.notEqual(drag(allowed), false);
  }
  assert.equal(warnings.length, 1);
});
