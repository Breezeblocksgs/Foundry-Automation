import { test } from "node:test";
import assert from "node:assert/strict";
import { targetElevation, wrapMoveIn } from "../scripts/regions/change-level.mjs";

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
async function prompt(answer, { enabled = true } = {}) {
  const hooks = {};
  globalThis.Hooks = {
    on: (name, fn) => { (hooks[name] ??= []).push(fn); return fn; },
    off: (name, fn) => { hooks[name] = hooks[name].filter(f => f !== fn); }
  };
  const log = [];
  const region = {};
  const at = x => ({ x, y: 0, elevation: 0, level: "ground" });
  const movement = { id: "m", origin: at(0), passed: { waypoints: [at(100), at(200), at(300)] } };
  const token = {
    id: "t", _source: { level: "ground", elevation: 0 }, movement, regions: new Set([region]),
    parent: { levels: new Map([["one", { id: "one", elevation: bounded }]]) },
    testInsideRegion: (_region, { x }) => x >= 200,
    stopMovement: () => log.push("stop"),
    move: async destination => { log.push(destination); }
  };
  const system = { region, behavior: { uuid: "b", getFlag: (_scope, key) => key === "stopOnDenial" ? enabled : undefined } };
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
