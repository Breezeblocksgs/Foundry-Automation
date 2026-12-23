import { MODULE_ID, I18N } from "../constants.mjs";

const FLAG = "elevationMode";
const MODES = ["minimum", "average", "maximum"];

/** Elevation a token should get on a level. Modes that need an unbounded edge fall back to the minimum. */
export function targetElevation({ bottom, top, base }, mode) {
  if (mode === "maximum" && Number.isFinite(top)) return top;
  if (mode === "average" && Number.isFinite(bottom) && Number.isFinite(top)) return (bottom + top) / 2;
  return base;
}

/** Wrap a Change Level move-in handler so a completed level change always ends at the configured elevation. */
export function withElevation(handler) {
  return async function (event) {
    const token = event.data.token;
    const origin = token._source.level;
    const result = await handler.call(this, event);
    if (!event.user.isSelf || token._source.level === origin) return result;
    const level = token.parent?.levels.get(token._source.level);
    if (!level) return result;
    const elevation = targetElevation(level.elevation, this.behavior.getFlag(MODULE_ID, FLAG));
    if (token._source.elevation !== elevation) {
      // Displacement costs no movement and never re-triggers the Change Level prompt.
      await token.move({ elevation, level: level.id, action: "displace" },
        { animate: false, constrainOptions: { ignoreWalls: true, ignoreCost: true } });
    }
    return result;
  };
}

/** Replaced in place, not subclassed: Better Levels wraps this same entry, and either order works. */
export function registerChangeLevel() {
  const { events } = CONFIG.RegionBehavior.dataModels.changeLevel;
  const name = CONST.REGION_EVENTS.TOKEN_MOVE_IN;
  events[name] = withElevation(events[name]);
  Hooks.on("renderRegionBehaviorConfig", onRenderRegionBehaviorConfig);
}

/** Add the elevation select to the Change Level sheet; its flag path name lets the core form save it. */
function onRenderRegionBehaviorConfig(app, element) {
  if (app.document.type !== "changeLevel") return;
  const name = `flags.${MODULE_ID}.${FLAG}`;
  if (element.querySelector(`[name="${name}"]`)) return;
  const { createFormGroup, createSelectInput } = foundry.applications.fields;
  const L = key => game.i18n.localize(`${I18N}.ChangeLevel.${key}`);
  const input = createSelectInput({
    name,
    value: app.document.getFlag(MODULE_ID, FLAG) ?? "minimum",
    options: MODES.map(value => ({ value, label: L(value) })),
    disabled: !app.isEditable
  });
  [...element.querySelectorAll("fieldset")].at(-1)?.append(createFormGroup({ label: L("Label"), hint: L("Hint"), input }));
}
