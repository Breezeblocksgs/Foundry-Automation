import { MODULE_ID, I18N } from "../constants.mjs";

const FLAG = "elevationMode";
const DENY_FLAG = "stopOnDenial";
const MODES = ["minimum", "average", "maximum"];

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
export function lastOutside(token, region, { origin, passed }) {
  return [origin, ...passed.waypoints].findLast(position => !token.testInsideRegion(region, position));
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
    const origin = token._source.level;
    const prompt = this.behavior.getFlag(MODULE_ID, DENY_FLAG) ? watchPrompt(this.behavior, token, movement) : null;
    let result;
    try {
      result = await handler.call(this, event);
    } finally {
      prompt?.stop();
    }
    if (prompt?.denied && token.regions.has(this.region)) {
      const back = lastOutside(token, this.region, movement);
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
  Hooks.on("renderRegionBehaviorConfig", onRenderRegionBehaviorConfig);
}

/** Add our fields to the Change Level sheet; their flag path names let the core form save them. */
function onRenderRegionBehaviorConfig(app, element) {
  if (app.document.type !== "changeLevel") return;
  const name = `flags.${MODULE_ID}.${FLAG}`;
  if (element.querySelector(`[name="${name}"]`)) return;
  const { createFormGroup, createSelectInput, createCheckboxInput } = foundry.applications.fields;
  const L = key => game.i18n.localize(`${I18N}.ChangeLevel.${key}`);
  const input = createSelectInput({
    name,
    value: app.document.getFlag(MODULE_ID, FLAG) ?? "minimum",
    options: MODES.map(value => ({ value, label: L(value) })),
    disabled: !app.isEditable
  });
  const deny = createCheckboxInput({
    name: `flags.${MODULE_ID}.${DENY_FLAG}`,
    value: app.document.getFlag(MODULE_ID, DENY_FLAG) ?? false,
    disabled: !app.isEditable
  });
  [...element.querySelectorAll("fieldset")].at(-1)?.append(
    createFormGroup({ label: L("Label"), hint: L("Hint"), input }),
    createFormGroup({ label: L("DenyLabel"), hint: L("DenyHint"), input: deny })
  );
}
