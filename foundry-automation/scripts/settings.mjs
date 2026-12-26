import { MODULE_ID, I18N } from "./constants.mjs";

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
  game.settings.register(MODULE_ID, "weaponMastery", {
    name: `${I18N}.Settings.WeaponMastery.Name`,
    hint: `${I18N}.Settings.WeaponMastery.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "playerTeleport", {
    name: `${I18N}.Settings.PlayerTeleport.Name`,
    hint: `${I18N}.Settings.PlayerTeleport.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "performance", {
    name: `${I18N}.Settings.Performance.Name`,
    hint: `${I18N}.Settings.Performance.Hint`,
    scope: "client",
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
}
