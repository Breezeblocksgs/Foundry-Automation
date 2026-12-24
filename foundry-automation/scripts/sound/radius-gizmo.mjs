import { MODULE_ID } from "../constants.mjs";
import { readSound } from "./token-sound.mjs";

const gizmos = new Map(); // Token placeable, drag and settings previews included -> { source, graphics }

/** GM only, like the outline of an ambient sound. Shown even while the token is hidden or silent. */
export const showsRadius = token => {
  const { enabled, showRadius, radius } = readSound(token);
  return !!(enabled && showRadius && radius > 0);
};

/**
 * Create, update or remove the outline of a token's sound. The outline is the shape of a sound source, so core cuts it
 * at walls. The source is never added to the canvas, so it makes no sound.
 * force: compute the shape again even if the token did not change, because the walls did.
 */
function syncGizmo(token, { force = false } = {}) {
  const { document } = token;
  let gizmo = gizmos.get(token);
  if (!game.user.isGM || !showsRadius(document)) {
    if (gizmo) removeGizmo(token);
    return;
  }
  if (!gizmo || gizmo.graphics.destroyed) {
    const source = new CONFIG.Canvas.soundSourceClass({ sourceId: `${MODULE_ID}.radius.${document.id}`, object: null });
    gizmo = { source, graphics: canvas.interface.addChild(new PIXI.Graphics()) };
    gizmo.graphics.eventMode = "none"; // clicks go through to the tokens
    gizmos.set(token, gizmo);
    force = true;
  }
  const { source, graphics } = gizmo;
  graphics.visible = document.includedInLevel(canvas.level);
  const { radius, walls } = readSound(document);
  const { x, y, elevation } = document.getSoundOrigin();
  const data = { x, y, elevation, level: document.level, walls, radius: radius * canvas.dimensions.distancePixels };
  if (!force && Object.entries(data).every(([key, value]) => source.data[key] === value)) return;
  source.initialize(data);
  graphics.clear().lineStyle(2, 0xFFFFFF, 0.5).beginFill(0xAADDFF, 0.15).drawShape(source.shape).endFill();
}

function removeGizmo(token) {
  const gizmo = gizmos.get(token);
  if (!gizmo) return;
  gizmos.delete(token);
  gizmo.source.destroy();
  if (!gizmo.graphics.destroyed) gizmo.graphics.destroy();
}

/** Call on init, before the first canvas is drawn. */
export function registerRadiusGizmos() {
  const syncAll = () => canvas.tokens?.placeables.forEach(token => syncGizmo(token, { force: true }));
  Hooks.on("canvasReady", syncAll);
  Hooks.on("initializeSoundSources", () => canvas.ready && syncAll()); // walls and doors
  Hooks.on("refreshToken", token => canvas.ready && syncGizmo(token)); // moves, drags, settings previews
  Hooks.on("updateToken", document => document.rendered && canvas.ready && syncGizmo(document.object));
  Hooks.on("destroyToken", removeGizmo);
}
