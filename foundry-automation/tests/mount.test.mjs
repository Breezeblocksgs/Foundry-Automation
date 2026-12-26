import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canMount, dismount, followPath, isFollower, lockMovement, lockRotation, mountUp, pairOf, readMount, registerMounts, wrapSnap
} from "../scripts/mount/mount.mjs";
import { resolveRequest } from "../scripts/ui/mount.mjs";

const ID = "foundry-automation";
const S = 75; // odd, so centering a Medium rider on a Large mount needs half pixels
const snap = wrapSnap(function ({ x, y, elevation }) {
  return { x: Math.round(x / S) * S, y: Math.round(y / S) * S, elevation };
});
const warnings = [];
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.game = { i18n: { format: key => key } };

/** Square-grid scene holding tokens at grid positions. */
function scene(...list) {
  const tokens = Object.assign([], { get: id => tokens.find(t => t.id === id) });
  const parent = {
    tokens,
    dimensions: { sceneX: 0, sceneY: 0, sceneWidth: S * 20, sceneHeight: S * 20 },
    grid: {
      size: S, sizeX: S, sizeY: S, distance: 5, isGridless: false,
      measurePath: ([a, b]) => ({ spaces: Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j)) })
    }
  };
  for (const { id, col, row, size = 1, mount, owners = [], ...rest } of list) {
    const source = { x: col * S, y: row * S, elevation: 0, level: "one", rotation: 0, sort: 0, ...rest };
    tokens.push({
      id, name: id, parent, documentName: "Token", flags: { [ID]: { mount: { ...mount } } }, _source: source,
      get x() { return source.x; },
      get y() { return source.y; },
      get elevation() { return source.elevation; },
      getSize: ({ width = size, height = size } = {}) => ({ width: width * S, height: height * S }),
      getSnappedPosition: snap,
      getMovementOrigin: position => position,
      getOccupiedGridSpaceOffsets: ({ x, y }) => Array.from({ length: size * size }, (_, n) => ({
        i: Math.floor(y / S) + Math.floor(n / size), j: Math.floor(x / S) + n % size, k: 0
      })),
      testUserPermission: user => owners.includes(user),
      async move({ flags, action, ...position }) {
        Object.assign(source, position);
        if (flags) Object.assign(this.flags[ID], flags[ID]);
      }
    });
  }
  return tokens;
}
const horse = { id: "horse", col: 5, row: 5, size: 2, mount: { enabled: true, elevation: 5 } };

test("mounts are off by default and blank numbers get defaults", () => {
  assert.deepEqual(readMount({}), { enabled: false, approval: true, distance: 1, elevation: 0, control: "rider" });
  assert.deepEqual(readMount({ flags: { [ID]: { mount: { enabled: true, distance: null, elevation: null, control: "mount" } } } }),
    { enabled: true, approval: true, distance: 1, elevation: 0, control: "mount" });
  assert.equal(readMount({ flags: { [ID]: { mount: { approval: false } } } }).approval, false);
});

test("only a rideable, free mount within reach can be mounted", async () => {
  const [mount, near, far, above, other] = scene(horse, { id: "near", col: 7, row: 7 }, { id: "far", col: 8, row: 5 },
    { id: "above", col: 7, row: 5, elevation: 10 }, { id: "other", col: 4, row: 4 });
  assert.equal(canMount(near, mount), true);
  assert.equal(canMount(far, mount), false);
  assert.equal(canMount(above, mount), false, "two spaces up");
  assert.equal(canMount(mount, mount), false);
  assert.equal(canMount(mount, near), false, "not a mount");
  mount.flags[ID].mount.distance = 2;
  assert.equal(canMount(far, mount), true);
  await mountUp(near, mount);
  assert.equal(canMount(other, mount), false, "already ridden");
});

test("the rider is centered and raised, and the follower stays aligned without drifting", async () => {
  const [mount, rider] = scene(horse, { id: "rider", col: 7, row: 5 });
  assert.equal(await mountUp(rider, mount), true);
  const { x, y, elevation, sort } = rider._source;
  assert.deepEqual({ x, y, elevation, sort }, { x: 5 * S + 37, y: 5 * S + 37, elevation: 5, sort: 1 });

  // Rider leads: it snaps where the mount fits the grid, and the mount lands exactly there.
  assert.equal(isFollower(mount), true);
  const to = rider.getSnappedPosition({ x: x + S + 10, y: y - 10, elevation: 5 });
  const [mountTo] = followPath(pairOf(rider), [{ ...to, level: "one", action: "walk" }]);
  assert.deepEqual(mountTo, { x: 6 * S, y: 5 * S, elevation: 0, level: "one", action: "walk" });

  // Mount leads: the same positions, the other way around.
  mount.flags[ID].mount.control = "mount";
  assert.equal(isFollower(rider), true);
  assert.deepEqual(followPath(pairOf(mount), [mountTo])[0], { x: to.x, y: to.y, elevation: 5, level: "one", action: "walk" });
});

test("the follower can't move or turn on its own, but can be resized", async () => {
  const [mount, rider] = scene({ ...horse, mount: { enabled: true, control: "mount" } }, { id: "rider", col: 7, row: 5 });
  await mountUp(rider, mount);
  const at = { width: 1, height: 1, x: 0 };
  const own = { [ID]: { follow: true } };
  assert.equal(lockMovement(rider, { origin: at, destination: { ...at, x: 100 } }, {}), false);
  assert.equal(lockMovement(rider, { origin: at, destination: { ...at, x: 100 } }, own), undefined);
  assert.equal(lockMovement(rider, { origin: at, destination: { ...at, width: 2 } }, {}), undefined);
  assert.equal(lockMovement(mount, { origin: at, destination: { ...at, x: 100 } }, {}), undefined);
  const changed = { rotation: 90, name: "New" };
  lockRotation(rider, changed, {});
  assert.deepEqual(changed, { name: "New" });
  const allowed = { rotation: 90 };
  lockRotation(rider, allowed, own);
  lockRotation(mount, allowed, {});
  assert.deepEqual(allowed, { rotation: 90 });
  assert.equal(warnings.length, 2);
});

test("dismounting lands on the nearest free space, or stays in place if walls surround it", async () => {
  const [mount, rider, blocker] = scene(horse, { id: "rider", col: 7, row: 5 }, { id: "blocker", col: 4, row: 5 });
  await mountUp(rider, mount);
  await dismount(rider, mount);
  assert.equal(pairOf(rider), null);
  assert.equal(rider._source.elevation, 0);
  const spaces = t => t.getOccupiedGridSpaceOffsets(t._source).map(({ i, j }) => `${i},${j}`);
  assert.equal(spaces(rider).some(s => [...spaces(mount), ...spaces(blocker)].includes(s)), false);
  assert.equal(rider._source.x % S + rider._source.y % S, 0, "on the grid");
  assert.equal(canMount(rider, mount), true, "adjacent");

  await mountUp(rider, mount);
  const { x, y } = rider._source;
  rider.object = { checkCollision: () => true };
  await dismount(rider, mount);
  assert.deepEqual([rider._source.x, rider._source.y, pairOf(rider)], [x, y, null]);
});

test("a request is only granted when its author owns both tokens and they are still in range", () => {
  const [mount, rider] = scene({ ...horse, owners: ["ana"] }, { id: "rider", col: 7, row: 5, owners: ["ana", "bob"] });
  const resolve = id => mount.parent.tokens.get(id);
  const request = (author, data) => resolveRequest(
    { author, flags: { [ID]: { mountRequest: { rider: "rider", mount: "horse", ...data } } } }, resolve);
  assert.deepEqual(request("ana"), { rider, mount });
  assert.equal(request("bob"), null);
  assert.equal(request(undefined), null);
  assert.equal(request("ana", { rider: "gone" }), null);
  rider._source.x = 0;
  assert.equal(request("ana"), null);
});

test("the follower is moved once, by the user who can, along the same path; the ruler uses the mount's speed", async () => {
  const hooks = {};
  globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
  class Ruler {
    _getWaypointStyle() { return this.token.actor; }
    _getSegmentStyle() { return this.token.actor; }
    _getGridHighlightStyle() { return this.token.actor; }
  }
  class TokenDoc { getSnappedPosition() {} _isFalling() { return true; } }
  const walk = { getCostFunction: token => token.id };
  globalThis.CONFIG = { Token: { documentClass: TokenDoc, rulerClass: Ruler, movement: { actions: { walk, blink: {} } } } };
  registerMounts();

  const ana = { isSelf: true };
  const gm = { isSelf: false };
  Object.assign(game, { users: { get: () => ana, activeGM: gm } });
  const [mount, rider] = scene({ ...horse, owners: [ana] }, { id: "rider", col: 7, row: 5, owners: [ana] });
  await mountUp(rider, mount);

  const moves = [];
  mount.move = async (path, options) => void moves.push({ path, options });
  mount.update = async ({ rotation }) => { mount._source.rotation = rotation; };
  const { x, y } = rider._source;
  const waypoint = (col, extra) => ({ x: x + col * S, y, elevation: 5, level: "one", action: "walk", ...extra });
  const movement = {
    passed: { waypoints: [waypoint(1, { intermediate: true }), waypoint(2)] }, autoRotate: true, animation: { duration: 400 }
  };
  const settle = () => new Promise(resolve => setImmediate(resolve));

  rider._source.rotation = 90;
  hooks.moveToken(rider, movement, {}, ana);
  await settle();
  assert.deepEqual(moves[0].path, [{ x: 7 * S, y: 5 * S, elevation: 0, level: "one", action: "walk" }]);
  assert.equal(moves[0].options.animation.duration, 400);
  assert.equal(mount._source.rotation, 90);

  hooks.moveToken(mount, movement, moves[0].options, ana); // our own move must not echo back
  await settle();
  assert.equal(moves.length, 1);

  mount.testUserPermission = () => false; // not the user's: left to the GM's client
  hooks.moveToken(rider, movement, {}, ana);
  await settle();
  assert.equal(moves.length, 1);
  gm.isSelf = true;
  hooks.moveToken(rider, movement, {}, ana);
  await settle();
  assert.equal(moves.length, 2);

  const ruler = Object.assign(new Ruler(), { token: Object.create({ actor: "slow" }, { document: { value: rider } }) });
  mount.actor = "fast";
  assert.equal(ruler._getSegmentStyle(), "fast");
  assert.equal(ruler.token.actor, "slow", "only while the style is computed");
  assert.equal(walk.getCostFunction(rider), "horse");
  assert.equal(walk.getCostFunction(mount), "horse");
  assert.equal(TokenDoc.prototype._isFalling.call(rider), false);
  assert.equal(TokenDoc.prototype._isFalling.call(mount), true);

  const copy = { flags: structuredClone(rider.flags), updateSource(data) { this.flags = data.flags; } };
  hooks.preCreateToken(copy);
  assert.equal(copy.flags[ID].riding, null);
});
