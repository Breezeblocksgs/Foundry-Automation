import { MODULE_ID, I18N } from "./constants.mjs";
import { ActionKeeperApp } from "./action-keeper/action-keeper-app.mjs";
import { registerActionKeeperSettings } from "./action-keeper/settings.mjs";
import { refreshFactions } from "./factions/disposition.mjs";
import { INITIAL_FACTIONS } from "./factions/factions.mjs";
import { syncLight } from "./light/auto-light.mjs";
import { relight } from "./light/light-on-demand.mjs";
import { syncNotesAccess } from "./notes/notes.mjs";
import { BetterLevelsConfig } from "./ui/better-levels-config.mjs";
import { FactionsConfig } from "./ui/factions-config.mjs";
import { LightSourcesConfig } from "./ui/light-sources-config.mjs";
import { registerWindowSettings } from "./windows/settings.mjs";

function registerLightSetting(key, name, config) {
  game.settings.register(MODULE_ID, key, {
    name: `${I18N}.Settings.${name}.Name`,
    hint: `${I18N}.Settings.${name}.Hint`,
    scope: "world",
    config: true,
    onChange: syncLight,
    ...config
  });
}

function createTimeInput(field, config) {
  const input = foundry.applications.fields.createTextInput(config);
  input.type = "time";
  input.required = true;
  return input;
}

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
  game.settings.register(MODULE_ID, "areaTargets", {
    name: `${I18N}.Settings.AreaTargets.Name`,
    hint: `${I18N}.Settings.AreaTargets.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "removeInstantAreas", {
    name: `${I18N}.Settings.RemoveInstantAreas.Name`,
    hint: `${I18N}.Settings.RemoveInstantAreas.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "instantAreaSeconds", {
    name: `${I18N}.Settings.InstantAreaSeconds.Name`,
    hint: `${I18N}.Settings.InstantAreaSeconds.Hint`,
    scope: "world",
    config: true,
    type: Number,
    range: { min: 1, max: 60, step: 1 },
    default: 5
  });
  game.settings.register(MODULE_ID, "targetTracker", {
    name: `${I18N}.Settings.TargetTracker.Name`,
    hint: `${I18N}.Settings.TargetTracker.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "factions", {
    scope: "world", config: false, type: Object, default: INITIAL_FACTIONS, onChange: refreshFactions
  });
  game.settings.registerMenu(MODULE_ID, "factions", {
    name: `${I18N}.Settings.Factions.Name`,
    hint: `${I18N}.Settings.Factions.Hint`,
    label: `${I18N}.Settings.Factions.Label`,
    icon: "fa-solid fa-flag",
    type: FactionsConfig,
    restricted: true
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
  const range = { min: 0, max: 1, step: 0.05 };
  registerLightSetting("minLight", "MinLight", { type: Number, range, default: 0.1 });
  registerLightSetting("maxLight", "MaxLight", { type: Number, range, default: 1 });
  const hour = initial => ({
    type: new foundry.data.fields.StringField({
      required: true, blank: false, initial, validate: value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    }),
    input: createTimeInput,
    default: initial
  });
  registerLightSetting("darkestHour", "DarkestHour", hour("00:00"));
  registerLightSetting("brightestHour", "BrightestHour", hour("12:00"));
  game.settings.register(MODULE_ID, "lightSources", { scope: "world", config: false, type: Object, default: {}, onChange: relight });
  // Same key as its data, which is how the settings tabs find its row.
  game.settings.registerMenu(MODULE_ID, "lightSources", {
    name: `${I18N}.Settings.LightSources.Name`,
    hint: `${I18N}.Settings.LightSources.Hint`,
    label: `${I18N}.Settings.LightSources.Label`,
    icon: "fa-solid fa-fire",
    type: LightSourcesConfig,
    restricted: true
  });
  game.settings.register(MODULE_ID, "wholeRoofs", {
    name: `${I18N}.Settings.WholeRoofs.Name`,
    hint: `${I18N}.Settings.WholeRoofs.Hint`,
    scope: "world",
    config: false, // shown in the Better Levels window
    type: Boolean,
    default: true
  });
  game.settings.registerMenu(MODULE_ID, "betterLevels", {
    name: `${I18N}.Settings.BetterLevels.Name`,
    hint: `${I18N}.Settings.BetterLevels.Hint`,
    label: `${I18N}.Settings.BetterLevels.Label`,
    icon: "fa-solid fa-layer-group",
    type: BetterLevelsConfig,
    restricted: true
  });
  game.settings.register(MODULE_ID, "fileManager", {
    name: `${I18N}.Settings.FileManager.Name`,
    hint: `${I18N}.Settings.FileManager.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "playerNotes", {
    name: `${I18N}.Settings.PlayerNotes.Name`,
    hint: `${I18N}.Settings.PlayerNotes.Hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: syncNotesAccess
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
  registerActionKeeperSettings(() => ActionKeeperApp.refreshIfOpen());
  registerWindowSettings();
}
