import { MODULE_ID, I18N } from "./constants.mjs";
import { ConfigurationApp } from "./ui/configuration.mjs";

export function registerSettings() {
  game.settings.register(MODULE_ID, "enabled", {
    name: `${I18N}.Settings.Enabled.Name`,
    hint: `${I18N}.Settings.Enabled.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "debug", {
    name: `${I18N}.Settings.Debug.Name`,
    hint: `${I18N}.Settings.Debug.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
  game.settings.registerMenu(MODULE_ID, "configuration", {
    name: `${I18N}.Config.Title`,
    label: `${I18N}.Config.Open`,
    hint: `${I18N}.Config.Hint`,
    icon: "fa-solid fa-bandage",
    type: ConfigurationApp,
    restricted: true
  });
}
