import { STANDALONE } from "../standalone.mjs";
import { migrateWindowFlag, normalizeWindowFlag, windowFromWall, windowRestrictions } from "./policy.mjs";
import { getSizeOptions } from "./size-adapter.mjs";

/** Not our module id: windows made with the standalone module keep working, also in compendiums. */
export const FLAG_SCOPE = STANDALONE.windows;
export const FLAG_KEY = "window";
export const FLAG_PATH = `flags.${FLAG_SCOPE}.${FLAG_KEY}`;

export function normalizeFlag(raw) {
  return normalizeWindowFlag(raw, getSizeOptions().map((option) => option.key), CONST);
}

/** The normalized window flag of a Wall document, or null when it is a regular wall. */
export function getWindowFlag(wall) {
  const raw = wall.flags?.[FLAG_SCOPE]?.[FLAG_KEY];
  return raw?.enabled === true ? normalizeFlag(migrateWindowFlag(raw, wall._source, CONST)) : null;
}

/** Core data of a brand-new window. */
export function buildWindowData(defaults) {
  const flag = normalizeFlag(defaults);
  return {
    door: CONST.WALL_DOOR_TYPES.DOOR,
    ds: CONST.WALL_DOOR_STATES.CLOSED,
    ...windowRestrictions(flag, false, CONST),
    flags: { [FLAG_SCOPE]: { [FLAG_KEY]: flag } },
  };
}

/** Update that turns a regular wall into a window (the Wall document fills in the core fields). */
export function buildConversion(wall, defaults) {
  const flag = normalizeFlag({ ...defaults, ...windowFromWall(wall._source, defaults.material, CONST) });
  return { _id: wall.id, flags: { [FLAG_SCOPE]: { [FLAG_KEY]: flag } } };
}
