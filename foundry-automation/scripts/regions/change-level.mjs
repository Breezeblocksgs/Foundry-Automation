import { MODULE_ID, I18N } from "../constants.mjs";
import { isFollower } from "../mount/mount.mjs";

const FLAG = "elevationMode";
const DENY_FLAG = "stopOnDenial";
const DIRECTION_FLAG = "returnDirection";
const DRAG_FLAG = "blockDragging";
const MODES = ["minimum", "average", "maximum"];
const DIRECTIONS = ["UP", "DOWN", "LEFT", "RIGHT", "UP_LEFT", "UP_RIGHT", "DOWN_LEFT", "DOWN_RIGHT"]; // CONST.MOVEMENT_DIRECTIONS keys

/** Elevation a token should get on a level. Modes that need an unbounded edge fall back to the minimum. */
export function targetElevation({ bottom, top, base }, mode) {
  if (mode === "maximum" && Number.isFinite(top)) return top;
  if (mode === "average" && Number.isFinite(bottom) && Number.isFinite(top)) return (bottom + top) / 2;
  return base;
}

/** Displacement costs no movement and never re-triggers the Change Level prompt. */
const displace = (token, position) => token.move({ ...position, action: "displace" },
  { animate: false, constrainOptions: { ignoreWalls: true, ignoreCost: true } });

/** Last position on the path into a region that is still outside it. */
function lastOutside(token, region, { origin, passed }) {
  return [origin, ...passed.waypoints].findLast(position => !token.testInsideRegion(region, position));
}

/** First space outside the region going one way from where the token stands; undefined if there is no such space. */
function firstOutside(token, region, direction) {
  if (!DIRECTIONS.includes(direction)) return;
  const { grid } = token.parent;
  const { x, y, elevation, width, height, depth, shape, level } = token._source;
  const position = { x, y, elevation, width, height, depth, shape, level };
  const snap = () => {
    const snapped = token.getSnappedPosition(position);
    position.x = Math.round(snapped.x);
    position.y = Math.round(snapped.y);
  };
  snap();
  // shortcut: gives up after 100 spaces, raise it if a region is ever wider than that.
  for (let i = 0; i < 100; i++) {
    // Hex rows/columns need a 1px bias to step straight, as in core's PlaceableObject._getShiftedPosition.
    const bias = { x: grid.isHexagonal && !grid.columns ? 1 : 0, y: grid.isHexagonal && grid.columns ? 1 : 0 };
    Object.assign(position, grid.getShiftedPoint({ x: position.x + bias.x, y: position.y + bias.y },
      CONST.MOVEMENT_DIRECTIONS[direction]));
    snap();
    if (!token.testInsideRegion(region, position)) return position;
  }
}

/** preMoveToken: refuse a drag that would enter a Change Level region set to block dragging. */
export function blockDragging(token, movement) {
  // Core never prompts for displacement, so it stays allowed.
  if (movement.method !== "dragging" || movement.passed.waypoints.at(-1)?.action === "displace") return;
  // Core splits every path where it enters such a region, so the destination is inside it.
  const blocked = token.parent.regions.some(region => !region.hidden
    && region.behaviors.some(b => b.type === "changeLevel" && !b.disabled && b.getFlag(MODULE_ID, DRAG_FLAG))
    && !token.testInsideRegion(region, movement.origin) && token.testInsideRegion(region, movement.destination));
  if (!blocked) return;
  ui.notifications.warn(game.i18n.format(`${I18N}.ChangeLevel.DragBlocked`, { token: token.name }));
  return false;
}

/**
 * While core's Change Level prompt for this token is open, hold the token in place.
 * A denial (Don't Move, or closing the prompt) stops the rest of the movement before core can resume it.
 */
function watchPrompt(behavior, token, movement) {
  const id = `dialog-${behavior.uuid}-${token.id}`; // core's ChangeLevelRegionBehaviorType #getConfirmDialogId
  let state = null;
  const deny = () => {
    if (state !== "open") return;
    state = "denied";
    if (token.movement.id === movement.id) token.stopMovement();
  };
  const renderHook = Hooks.on("renderDialogV2", dialog => {
    if (dialog.id !== id || state) return;
    state = "open";
    const { yes, no } = dialog.options.buttons;
    const accept = yes.callback;
    yes.callback = (...args) => { state = "accepted"; return accept(...args); };
    no.callback = () => { deny(); return false; };
    dialog.addEventListener("close", deny);
  });
  const moveHook = Hooks.on("preMoveToken", document => !(document === token && state === "open"));
  return {
    get denied() { return state === "denied"; },
    stop() {
      Hooks.off("renderDialogV2", renderHook);
      Hooks.off("preMoveToken", moveHook);
    }
  };
}

/** Wrap a Change Level move-in handler so a denial can return the token, and so a completed level change always ends at the configured elevation. */
export function wrapMoveIn(handler) {
  return async function (event) {
    if (!event.user.isSelf) return handler.call(this, event);
    const { token, movement } = event.data;
    if (isFollower(token)) return; // the other token of a mounted pair is asked, and takes this one along
    const origin = token._source.level;
    const prompt = this.behavior.getFlag(MODULE_ID, DENY_FLAG) ? watchPrompt(this.behavior, token, movement) : null;
    let result;
    try {
      result = await handler.call(this, event);
    } finally {
      prompt?.stop();
    }
    if (prompt?.denied && token.regions.has(this.region)) {
      const back = firstOutside(token, this.region, this.behavior.getFlag(MODULE_ID, DIRECTION_FLAG))
        ?? lastOutside(token, this.region, movement);
      if (back) await displace(token, { x: back.x, y: back.y, elevation: back.elevation, level: back.level });
      return result;
    }
    if (token._source.level === origin) return result;
    const level = token.parent?.levels.get(token._source.level);
    if (!level) return result;
    const elevation = targetElevation(level.elevation, this.behavior.getFlag(MODULE_ID, FLAG));
    if (token._source.elevation !== elevation) await displace(token, { elevation, level: level.id });
    return result;
  };
}

/** Replaced in place, not subclassed: Better Levels wraps this same entry, and either order works. */
export function registerChangeLevel() {
  const { events } = CONFIG.RegionBehavior.dataModels.changeLevel;
  const name = CONST.REGION_EVENTS.TOKEN_MOVE_IN;
  events[name] = wrapMoveIn(events[name]);
  Hooks.on("preMoveToken", blockDragging);
  Hooks.on("renderRegionBehaviorConfig", onRenderRegionBehaviorConfig);
}

/** Add our fields to the Change Level sheet; their flag path names let the core form save them. */
function onRenderRegionBehaviorConfig(app, element) {
  if (app.document.type !== "changeLevel") return;
  const { document: behavior, isEditable } = app;
  const { createFormGroup, createSelectInput, createCheckboxInput } = foundry.applications.fields;
  const path = flag => `flags.${MODULE_ID}.${flag}`;
  if (element.querySelector(`[name="${path(FLAG)}"]`)) return;
  const L = key => game.i18n.localize(`${I18N}.ChangeLevel.${key}`);
  const field = (create, flag, key, config) => createFormGroup({
    label: L(`${key}Label`),
    hint: L(`${key}Hint`),
    input: create({ name: path(flag), value: behavior.getFlag(MODULE_ID, flag), disabled: !isEditable, ...config })
  });
  const options = values => values.map(value => ({ value, label: L(value) }));
  [...element.querySelectorAll("fieldset")].at(-1)?.append(
    field(createSelectInput, FLAG, "Elevation", { options: options(MODES) }),
    field(createCheckboxInput, DENY_FLAG, "Deny"),
    field(createSelectInput, DIRECTION_FLAG, "Direction", { options: options(["automatic", ...DIRECTIONS]) }),
    field(createCheckboxInput, DRAG_FLAG, "Drag")
  );
}
