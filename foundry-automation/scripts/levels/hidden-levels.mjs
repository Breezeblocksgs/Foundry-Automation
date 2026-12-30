import { I18N } from "../constants.mjs";

/** Levels this GM hid. Only in memory: nothing is saved or sent, so players never notice. */
const hidden = new Set();

/**
 * The levels something stands on. Its own list of levels also has those it is only seen from, so its elevation decides.
 * Without one that fits, as with walls, every level it belongs to counts.
 */
export function levelsOf(doc) {
  const all = [...doc.parent.levels];
  if (doc.documentName === "Token") return all.filter(level => level.id === doc.level);
  const own = doc.levels?.size ? all.filter(level => doc.levels.has(level.id)) : all;
  const elevation = doc.elevation?.bottom ?? doc.elevation;
  if (!Number.isFinite(elevation)) return own;
  const holds = ({ elevation: { bottom, top } }) => elevation === bottom || (elevation > bottom && elevation < top);
  // The last one is for a roof exactly at the top of the highest level.
  const fits = [own.filter(holds), all.filter(holds), all.filter(level => level.elevation.top === elevation)];
  return fits.find(levels => levels.length) ?? own;
}

/** Something shared with a level that is still shown stays. */
export function isHidden(doc) {
  if (!hidden.size || !doc?.parent?.levels) return false;
  const levels = levelsOf(doc);
  return levels.length > 0 && levels.every(level => hidden.has(level));
}

const isHiddenObject = object => !!object?.document && !object.isPreview && isHidden(object.document);

export function wrapIsVisible(isVisible, objectOf = object => object) {
  return function () {
    const visible = isVisible.call(this); // always runs: a token's getter also resets its detection filter
    return visible && !isHiddenObject(objectOf(this));
  };
}

/** Only the drawing of a light is skipped. Turning the source off would change the edges that saved regions are cut by. */
export function wrapDrawMeshes(drawMeshes) {
  return function () {
    return isHiddenObject(this.object) ? {} : drawMeshes.call(this);
  };
}

/** Core doesn't draw tokens under a floor. A hidden floor no longer covers them. */
export function wrapTestCulled(testCulled) {
  return function () {
    if (!hidden.size) return testCulled.call(this);
    const { scene } = canvas;
    const getSurfaces = scene.getSurfaces;
    scene.getSurfaces = options => getSurfaces.call(scene, options).filter(({ region }) => !isHidden(region));
    try {
      return testCulled.call(this);
    } finally {
      delete scene.getSurfaces; // back to the one of the class
    }
  };
}

let backgrounds = new Map(); // level images on the canvas, with their level

/** Core names each level image after the index of its level, which can change later, so this runs right after a draw. */
function onCanvasReady() {
  const levels = [...canvas.scene.levels];
  backgrounds = new Map(canvas.primary.levelTextures.map(mesh =>
    [mesh, levels.find(level => level.index === Number(mesh.name.split(".")[1]))]));
  if (hidden.size) refresh();
}

function refresh() {
  for (const [mesh, level] of backgrounds) {
    mesh.visible = mesh.texture !== PIXI.Texture.EMPTY && !hidden.has(level);
  }
  for (const layer of canvas.layers) {
    for (const object of layer.placeables ?? []) {
      // A selected object that can't be seen could still be moved or deleted.
      if (object.controlled && isHiddenObject(object)) object.release();
      object.renderFlags.set({ refreshVisibility: true });
    }
  }
  for (const door of canvas.controls.doors.children) door.visible = door.isVisible;
  canvas.perception.update({ refreshLighting: true, refreshVision: true, refreshPrimary: true, refreshOcclusion: true });
}

export function toggleLevel(level) {
  if (!hidden.delete(level)) hidden.add(level);
  if (canvas.ready && level.parent === canvas.scene) refresh();
  ui.nav.render();
}

/** Entering a hidden level shows it again. A redraw of the level already in view keeps it hidden. */
export function onCanvasTearDown(canvas, { nextLevel } = {}) {
  if (!nextLevel) hidden.clear();
  else if (nextLevel !== canvas.level) hidden.delete(nextLevel);
}

function onRenderSceneNavigation(_app, element) {
  for (const row of element.querySelectorAll(".scene-level[data-level-id]")) {
    const level = game.scenes.get(row.dataset.sceneId)?.levels.get(row.dataset.levelId);
    if (!level || row.querySelector(".foundry-automation-hide-level")) continue;
    const isOff = hidden.has(level);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `foundry-automation-hide-level inline-control icon fa-solid ${isOff ? "fa-eye-slash" : "fa-eye"}`;
    button.dataset.tooltip = "";
    button.ariaLabel = game.i18n.format(`${I18N}.BetterLevels.${isOff ? "Show" : "Hide"}`, { level: level.name });
    button.addEventListener("click", event => {
      event.stopPropagation(); // the row itself switches to the level
      toggleLevel(level);
    });
    row.classList.toggle("foundry-automation-hidden-level", isOff);
    row.append(button);
  }
}

function patchGetter(prototype, name, wrap) {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
  Object.defineProperty(prototype, name, { ...descriptor, get: wrap(descriptor.get) });
}

export function registerHiddenLevels() {
  if (!game.user.isGM) return;
  const { placeables, sources, containers } = foundry.canvas;
  // The classes with their own version of the getter. The others inherit the first one.
  for (const cls of [placeables.PlaceableObject, placeables.Token, placeables.Region, placeables.Note]) {
    patchGetter(cls.prototype, "isVisible", wrapIsVisible);
  }
  patchGetter(containers.DoorControl.prototype, "isVisible", get => wrapIsVisible(get, door => door.wall));
  const token = placeables.Token.prototype;
  token._testCulled = wrapTestCulled(token._testCulled);
  const source = sources.RenderedEffectSource.prototype;
  source.drawMeshes = wrapDrawMeshes(source.drawMeshes);
  Hooks.on("canvasTearDown", onCanvasTearDown);
  Hooks.on("canvasReady", onCanvasReady);
  Hooks.on("renderSceneNavigation", onRenderSceneNavigation);
}
