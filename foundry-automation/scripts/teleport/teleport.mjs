import { MODULE_ID, I18N } from "../constants.mjs";

/** Where a token goes to stand centered on a point of the viewed level, snapped to the grid. */
export function teleportPosition(token, point, level) {
  const source = token._source;
  const { width, height, shape } = source;
  const center = token.getCenterPoint({ x: 0, y: 0, width, height, shape });
  // On its own level the token keeps its height; on another one it lands on the floor.
  const elevation = source.level === level.id ? source.elevation : level.elevation.base;
  const { x, y } = token.getSnappedPosition({ x: point.x - center.x, y: point.y - center.y, elevation, width, height, shape });
  return { x: Math.round(x), y: Math.round(y), elevation, level: level.id };
}

/** Moves the one selected token to the cursor. Returns whether the key press was used. */
export function teleportSelected() {
  if (!canvas.ready || !canvas.tokens.controlled.length) return false;
  const [token, ...others] = canvas.tokens.controlled;
  const { document } = token;
  const point = canvas.mousePosition;
  if (others.length) ui.notifications.warn(`${I18N}.Teleport.OnlyOne`, { localize: true });
  else if (game.paused && !game.user.isGM) ui.notifications.warn("GAME.PausedWarning", { localize: true });
  else if (document.locked) ui.notifications.warn(game.i18n.format(`${I18N}.Teleport.Locked`, { token: document.name }));
  else if (canvas.dimensions.sceneRect.contains(point.x, point.y)) {
    document.move({ ...teleportPosition(document, point, canvas.level), action: "displace" }, {
      animate: false, pan: false, autoRotate: false, showRuler: false,
      constrainOptions: { ignoreWalls: true, ignoreCost: true }
    }).catch(err => console.error(`${MODULE_ID} |`, err));
  }
  return true;
}

/** Call on init: keybindings can't be registered later. */
export function registerTeleport() {
  game.keybindings.register(MODULE_ID, "teleport", {
    name: `${I18N}.Teleport.Name`,
    hint: `${I18N}.Teleport.Hint`,
    editable: [{ key: "KeyM" }],
    restricted: !game.settings.get(MODULE_ID, "playerTeleport"),
    onDown: teleportSelected
  });
}
