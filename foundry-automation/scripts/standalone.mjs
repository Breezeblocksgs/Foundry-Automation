import { I18N } from "./constants.mjs";

/** Modules that are now part of this one. Their ids stay in use as flag scopes, so everything saved with them still works. */
export const STANDALONE = { windows: "better-windows", actionKeeper: "action-keeper" };

/** While the old module is still active it stays in charge, because two copies would fight over the same walls and tokens. */
export function isStandaloneActive(id) {
  const module = game.modules.get(id);
  if (!module?.active) return false;
  Hooks.once("ready", () => {
    if (game.user.isGM) ui.notifications.warn(game.i18n.format(`${I18N}.Standalone`, { module: module.title }), { permanent: true });
  });
  return true;
}

/** What the world had chosen in the old module, used as our default until the setting is saved here. */
export function standaloneSetting(id, key, fallback) {
  try {
    return JSON.parse(game.settings.storage.get("world").getSetting(`${id}.${key}`)?._source.value) ?? fallback;
  } catch {
    return fallback; // never saved
  }
}
