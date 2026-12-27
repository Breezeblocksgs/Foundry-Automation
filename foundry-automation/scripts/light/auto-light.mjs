import { MODULE_ID } from "../constants.mjs";

export const AUTO_LIGHT_FLAG = "autoLight";
const ANIMATION_MS = 2000;

/** "HH:MM" as a number of hours. shortcut: only the first 24 hours can be picked, upgrade for calendars with longer days. */
function toHours(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours + minutes / 60;
}

/** Light at an hour: rises steadily from the darkest hour to the brightest one, then falls back. */
export function lightAt(hour, { min, max, darkest, brightest, dayLength }) {
  const since = to => (((to - darkest) % dayLength) + dayLength) % dayLength;
  const rise = since(brightest);
  const now = since(hour);
  const progress = now < rise ? now / rise : 1 - (now - rise) / (dayLength - rise);
  return min + (max - min) * progress;
}

function currentDarkness() {
  const get = key => game.settings.get(MODULE_ID, key);
  const { hoursPerDay, minutesPerHour } = game.time.calendar.days;
  const { hour, minute } = game.time.components;
  const light = lightAt(hour + minute / minutesPerHour, {
    min: get("minLight"), max: get("maxLight"),
    darkest: toHours(get("darkestHour")), brightest: toHours(get("brightestHour")),
    dayLength: hoursPerDay
  });
  // Two decimals, so a clock that ticks every second doesn't save the scene every second.
  return Math.round((1 - light) * 100) / 100;
}

/** Scene updates needed for the automatic scenes to match the clock. A locked darkness level pauses the automation. */
export function lightUpdates(scenes, darknessLevel) {
  return scenes.filter(scene => {
    // The source, because the prepared value changes while the canvas animates.
    const { environment } = scene._source;
    return scene.getFlag(MODULE_ID, AUTO_LIGHT_FLAG) && environment.globalLight.enabled
      && !environment.darknessLock && environment.darknessLevel !== darknessLevel;
  }).map(scene => ({ _id: scene.id, environment: { darknessLevel } }));
}

let timer;
/** Waits a moment, because saving the module settings calls this once per setting. */
export function syncLight() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!game.user?.isActiveGM || !game.settings.get(MODULE_ID, "enabled")) return;
    const updates = lightUpdates(game.scenes.contents, currentDarkness());
    if (!updates.length) return;
    try {
      // No sheet render: it would discard what a GM is typing in an open scene configuration.
      await getDocumentClass("Scene").updateDocuments(updates, { animateDarkness: ANIMATION_MS, render: false });
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
    }
  }, 50);
}

export function registerAutoLight() {
  Hooks.once("ready", syncLight);
  Hooks.on("updateWorldTime", syncLight);
  Hooks.on("updateScene", (scene, changed) => {
    const { globalLight, darknessLock } = changed.environment ?? {};
    if (globalLight || darknessLock !== undefined || changed.flags?.[MODULE_ID]) syncLight();
  });
}
