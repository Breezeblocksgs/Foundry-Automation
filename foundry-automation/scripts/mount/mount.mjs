import { MODULE_ID, I18N } from "../constants.mjs";

export const MOUNT_FLAG = "mount"; // on the mount: its settings
const RIDING_FLAG = "riding"; // on the rider: { mount: token id, elevation: height above the mount }, or null

const flagOf = token => token?.flags?.[MODULE_ID] ?? {};
const isOwnMove = operation => !!operation?.[MODULE_ID]?.follow;
/** Options of every move made here: they pass the lock, and never make the other token follow. */
const OWN_MOVE = {
  constrainOptions: { ignoreWalls: true, ignoreCost: true, ignoreTokens: true },
  [MODULE_ID]: { follow: true }
};

/** Mount settings of a token (or prototype token), complete with defaults. */
export function readMount(token) {
  const { enabled, approval, distance, elevation, control } = flagOf(token)[MOUNT_FLAG] ?? {};
  return {
    enabled: !!enabled,
    approval: approval !== false,
    distance: Math.max(1, Number(distance) || 1),
    elevation: Number(elevation) || 0,
    control: control === "mount" ? "mount" : "rider"
  };
}

/* ---------------------------------------- Who rides whom ---------------------------------------- */

const mountOf = token => {
  const id = flagOf(token)[RIDING_FLAG]?.mount;
  return (id && token.parent?.tokens?.get(id)) || null;
};

const riderOf = token => token.parent?.tokens?.find(t => flagOf(t)[RIDING_FLAG]?.mount === token.id) ?? null;

/** The mounted pair a token is part of, and which of the two decides the movement; null if it is not in one. */
export function pairOf(token) {
  const riding = mountOf(token);
  const rider = riding ? token : riderOf(token);
  if (!rider) return null;
  const mount = riding ?? token;
  const [leader, follower] = readMount(mount).control === "mount" ? [mount, rider] : [rider, mount];
  return { rider, mount, leader, follower };
}

export const isFollower = token => pairOf(token)?.follower === token;

/** Distance between two tokens in grid spaces, counting height: 1 is adjacent. */
export function spacesApart(a, b) {
  const { grid } = a.parent;
  const [from, to] = [a._source, b._source];
  const height = Math.abs(from.elevation - to.elevation) / grid.distance;
  if (grid.isGridless) {
    const [sizeA, sizeB] = [a.getSize(), b.getSize()];
    const dx = Math.max(0, from.x - to.x - sizeB.width, to.x - from.x - sizeA.width);
    const dy = Math.max(0, from.y - to.y - sizeB.height, to.y - from.y - sizeA.height);
    return Math.max(Math.hypot(dx, dy) / grid.size, height);
  }
  const flat = (token, source) => token.getOccupiedGridSpaceOffsets(source).map(({ i, j }) => ({ i, j }));
  const targets = flat(b, to);
  return Math.max(height, Math.min(...flat(a, from).flatMap(p => targets.map(q => grid.measurePath([p, q]).spaces))));
}

export function canMount(rider, mount) {
  const { enabled, distance } = readMount(mount);
  return enabled && rider !== mount && rider.parent === mount.parent && rider._source.level === mount._source.level
    && !pairOf(rider) && !pairOf(mount) && spacesApart(rider, mount) <= distance;
}

/* ---------------------------------------- Positions ---------------------------------------- */

/** From the mount's top-left corner to its rider's. Always floored, so going back and forth never drifts by a pixel. */
const riderOffset = (rider, mount) => ({
  x: Math.floor((mount.width - rider.width) / 2),
  y: Math.floor((mount.height - rider.height) / 2)
});

/** The leader's waypoints, shifted to keep the rider centered on the mount and at its height. */
export function followPath({ rider, leader, follower }, waypoints) {
  const riderLeads = leader === rider;
  const height = flagOf(rider)[RIDING_FLAG].elevation ?? 0;
  const own = follower.getSize();
  return waypoints.map(({ x, y, width, height: h, elevation, level, action }) => {
    const size = leader.getSize({ width, height: h });
    const offset = riderLeads ? riderOffset(size, own) : riderOffset(own, size);
    const sign = riderLeads ? -1 : 1;
    return {
      x: Math.round(x + sign * offset.x), y: Math.round(y + sign * offset.y),
      elevation: elevation + sign * height, level, ...(action && { action })
    };
  });
}

let coreSnap;

/** A mounted rider snaps where its mount would, or a larger mount would end up between spaces. */
export function wrapSnap(original) {
  coreSnap = original;
  return function (data = {}) {
    const mount = mountOf(this);
    if (!mount) return original.call(this, data);
    const { x, y, elevation } = { x: this.x, y: this.y, elevation: this.elevation, ...data };
    const offset = riderOffset(this.getSize(data), mount.getSize());
    const snapped = original.call(mount, { x: x - offset.x, y: y - offset.y, elevation });
    return { ...snapped, x: Math.round(snapped.x) + offset.x, y: Math.round(snapped.y) + offset.y };
  };
}

/** Closest free position next to the mount that no wall separates from it; undefined if there is none. */
function landingSpot(rider, mount) {
  const { grid, dimensions, tokens } = rider.parent;
  const start = rider._source;
  const size = rider.getSize();
  const others = tokens.filter(t => t !== rider && (t === mount || !t.hidden));
  const key = ({ i, j }) => `${i},${j}`;
  const taken = new Set(others.flatMap(t => t.getOccupiedGridSpaceOffsets(t._source).map(key)));
  const isFree = position => {
    if (!grid.isGridless) return !rider.getOccupiedGridSpaceOffsets({ ...start, ...position }).some(o => taken.has(key(o)));
    return others.every(t => {
      const other = t.getSize();
      return position.x >= t._source.x + other.width || position.x + size.width <= t._source.x
        || position.y >= t._source.y + other.height || position.y + size.height <= t._source.y;
    });
  };
  const { sceneX, sceneY, sceneWidth, sceneHeight } = dimensions;
  const inScene = ({ x, y }) => x >= sceneX && y >= sceneY
    && x + size.width <= sceneX + sceneWidth && y + size.height <= sceneY + sceneHeight;

  // Half steps, because hex rows and columns are closer together than a full space.
  const { width, height } = mount.getSize();
  const reach = Math.ceil((Math.max(width, height) + Math.max(size.width, size.height)) / grid.size) + 4;
  const spots = new Map();
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const point = { x: start.x + j * grid.sizeX / 2, y: start.y + i * grid.sizeY / 2, elevation: start.elevation };
      const snapped = coreSnap.call(rider, point);
      const spot = { x: Math.round(snapped.x), y: Math.round(snapped.y) };
      spots.set(`${spot.x},${spot.y}`, spot);
    }
  }
  const distance = spot => Math.hypot(spot.x - start.x, spot.y - start.y);
  return [...spots.values()].sort((a, b) => distance(a) - distance(b)).find(spot => inScene(spot) && isFree(spot)
    && !rider.object?.checkCollision(rider.getMovementOrigin({ ...start, ...spot }), { type: "move", mode: "any" }));
}

/* ---------------------------------------- Mount and dismount ---------------------------------------- */

/** The caller must own both tokens. Returns whether the rider is now mounted. */
export async function mountUp(rider, mount) {
  const { elevation } = readMount(mount);
  const { x, y, elevation: ground, level, rotation, sort } = mount._source;
  const offset = riderOffset(rider.getSize(), mount.getSize());
  await rider.move({
    x: x + offset.x, y: y + offset.y, elevation: ground + elevation, level, action: "displace", rotation,
    sort: Math.max(rider._source.sort, sort + 1), // drawn above the mount even at the same elevation
    flags: { [MODULE_ID]: { [RIDING_FLAG]: { mount: mount.id, elevation } } }
  }, OWN_MOVE);
  return mountOf(rider) === mount;
}

/** Ends the ride at the mount's own elevation. Without a mount, because it was deleted, the rider stays where it is. */
export function dismount(rider, mount) {
  const { elevation, level } = rider._source;
  return rider.move({
    ...(mount && landingSpot(rider, mount)),
    elevation: elevation - (flagOf(rider)[RIDING_FLAG]?.elevation ?? 0), level, action: "displace",
    flags: { [MODULE_ID]: { [RIDING_FLAG]: null } }
  }, OWN_MOVE);
}

/* ---------------------------------------- Moving together ---------------------------------------- */

/**
 * One client updates the follower: the user who moved the leader, or a GM if that user doesn't own the follower.
 * Trusts the riding flag, as on a trusted table: players can author flags on tokens they own.
 */
const isUpdater = (user, token) => !!(token.testUserPermission(user, "OWNER") ? user : game.users.activeGM)?.isSelf;

function warnFollower({ rider, mount, leader }) {
  if (leader.object?.controlled) return; // both selected and moved at once: it follows anyway
  ui.notifications.warn(game.i18n.format(`${I18N}.Mount.${leader === mount ? "MountLeads" : "RiderLeads"}`,
    { rider: rider.name, mount: mount.name }));
}

/** preMoveToken: the follower can't move on its own, but may still change size. */
export function lockMovement(token, { origin, destination }, operation) {
  if (isOwnMove(operation)) return;
  const pair = pairOf(token);
  if (pair?.follower !== token || ["width", "height", "depth", "shape"].some(k => origin[k] !== destination[k])) return;
  warnFollower(pair);
  return false;
}

/** preUpdateToken: nor rotate on its own. Everything else in the update is kept. */
export function lockRotation(token, changed, options) {
  if (!("rotation" in changed) || changed.rotation === token._source.rotation || isOwnMove(options)) return;
  const pair = pairOf(token);
  if (pair?.follower !== token) return;
  delete changed.rotation;
  warnFollower(pair);
}

async function matchRotation({ leader, follower }) {
  const { rotation } = leader._source;
  if (follower._source.rotation !== rotation) await follower.update({ rotation }, OWN_MOVE);
}

const logError = err => console.error(`${MODULE_ID} |`, err);

/** moveToken: runs for each part of a path as it is walked, so a stopped leader stops the follower too. */
async function onMove(token, movement, operation, user) {
  if (isOwnMove(operation)) return;
  const pair = pairOf(token);
  if (!pair || !isUpdater(user, pair.follower)) return;
  // The follower itself only gets here by changing size: center it again.
  const waypoints = token === pair.leader ? movement.passed.waypoints.filter(w => !w.intermediate) : [pair.leader._source];
  const { duration } = movement.animation ?? {};
  await pair.follower.move(followPath(pair, waypoints), {
    ...OWN_MOVE,
    animate: operation.animate !== false,
    autoRotate: movement.autoRotate,
    ...(duration > 0 && { animation: { duration } }) // tokens of different speeds must still arrive together
  });
  await matchRotation(pair);
}

/** updateToken: turning in place. Turning while moving is handled with the move. */
async function onUpdate(token, changed, options, userId) {
  if (!("rotation" in changed) || "x" in changed || "y" in changed || isOwnMove(options)) return;
  const pair = pairOf(token);
  if (pair?.leader === token && isUpdater(game.users.get(userId), pair.follower)) await matchRotation(pair);
}

async function onDelete(token, _options, userId) {
  const rider = riderOf(token);
  if (rider && isUpdater(game.users.get(userId), rider)) await dismount(rider);
}

/* ---------------------------------------- Ride as one creature ---------------------------------------- */

/** While its rider moves the pair, the ruler colors and movement costs are those of the mount. */
function useMountSpeed() {
  const ruler = CONFIG.Token.rulerClass.prototype;
  for (const name of ["_getWaypointStyle", "_getSegmentStyle", "_getGridHighlightStyle"]) {
    const original = ruler[name];
    ruler[name] = function (...args) {
      const actor = mountOf(this.token.document)?.actor;
      if (!actor) return original.apply(this, args);
      // dnd5e reads the speed from this.token.actor in a private method, so shadow it just for this call.
      Object.defineProperty(this.token, "actor", { value: actor, configurable: true });
      try {
        return original.apply(this, args);
      } finally {
        delete this.token.actor;
      }
    };
  }
  for (const action of Object.values(CONFIG.Token.movement.actions)) {
    const original = action.getCostFunction;
    if (original) action.getCostFunction = (token, options) => original.call(action, mountOf(token) ?? token, options);
  }
}

/** Call on init: the token classes and movement actions are the system's by then, and not yet in use. */
export function registerMounts() {
  const proto = CONFIG.Token.documentClass.prototype;
  proto.getSnappedPosition = wrapSnap(proto.getSnappedPosition);
  const isFalling = proto._isFalling; // dnd5e: a rider above the ground is held by its mount
  if (isFalling) proto._isFalling = function (...args) { return !mountOf(this) && isFalling.apply(this, args); };
  useMountSpeed();

  Hooks.on("preMoveToken", lockMovement);
  Hooks.on("preUpdateToken", lockRotation);
  Hooks.on("moveToken", (...args) => void onMove(...args).catch(logError));
  Hooks.on("updateToken", (...args) => void onUpdate(...args).catch(logError));
  Hooks.on("deleteToken", (...args) => void onDelete(...args).catch(logError));
  // A copy of a rider, or one that arrives from another scene, is not riding.
  Hooks.on("preCreateToken", token => {
    if (flagOf(token)[RIDING_FLAG]) token.updateSource({ flags: { [MODULE_ID]: { [RIDING_FLAG]: null } } });
  });
  // The pair never blocks or slows itself. dnd5e passes an array on gridless scenes, always empty.
  for (const kind of ["Blocking", "Difficult"]) {
    Hooks.on(`dnd5e.determineOccupiedGridSpace${kind}`, (_space, token, _options, found) => {
      const pair = pairOf(token.document);
      if (pair) found.delete?.((pair.rider === token.document ? pair.mount : pair.rider).object);
    });
  }
}
