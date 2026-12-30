import { MODULE_ID } from "../constants.mjs";
import { relayError } from "../engine/socket.mjs";

const isMarked = region => !!region?.flags?.[MODULE_ID]?.instant;
const logError = err => console.error(`${MODULE_ID} |`, err);

/** Instantaneous, and without behaviors: those keep working for as long as the area exists. */
export function isInstant(activity) {
  return activity.duration?.units === "inst" && !activity.applicableBehaviors?.length;
}

/** dnd5e.createMeasuredTemplate: marks the areas about to be created. */
export function markInstant(activity, regionData) {
  if (!isInstant(activity)) return;
  for (const data of regionData) foundry.utils.setProperty(data, `flags.${MODULE_ID}.instant`, true);
}

const exists = region => region.parent?.regions.has(region.id);

/** Players may not be allowed to delete regions, so a GM does it for them when there is one. */
async function removeArea(region, relay) {
  if (!exists(region)) return; // already deleted by hand
  if (game.user.isGM || !game.users.activeGM) await region.delete();
  else await relay({ handler: "areaExpired", regionUuid: region.uuid });
}

export function removeLater(regions, relay) {
  const marked = regions?.filter(isMarked) ?? [];
  if (!marked.length) return;
  const seconds = game.settings.get(MODULE_ID, "instantAreaSeconds");
  setTimeout(() => marked.forEach(region => removeArea(region, relay).catch(logError)), seconds * 1000);
}

/** GM side: only areas marked as instantaneous can be deleted this way. */
export async function handleExpiredRelay({ regionUuid }) {
  const region = typeof regionUuid === "string" ? fromUuidSync(regionUuid, { strict: false }) : null;
  if (!region) return;
  if (region.documentName !== "Region" || !isMarked(region)) throw relayError("Outcome.Failed");
  await region.delete();
}

/** Areas whose timer was lost, because someone reloaded or left before it ended. */
export async function removeLeftovers() {
  if (!game.users.activeGM?.isSelf) return;
  for (const scene of game.scenes) {
    const ids = scene.regions.filter(isMarked).map(region => region.id);
    if (ids.length) await scene.deleteEmbeddedDocuments("Region", ids);
  }
}
