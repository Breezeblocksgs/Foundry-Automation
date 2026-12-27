import { MODULE_ID } from "../constants.mjs";
import { STANDALONE, standaloneSetting } from "../standalone.mjs";
import { MATERIALS, CLOSED_MOVEMENTS } from "./policy.mjs";
import { getSizeOptions } from "./size-adapter.mjs";

const SETTINGS = {
  enabled: "windows",
  defaultVaultSize: "defaultVaultSize",
  defaultMaterial: "defaultMaterial",
  defaultClosedMovement: "defaultClosedMovement",
};

const saved = (key, fallback) => standaloneSetting(STANDALONE.windows, key, fallback);

/** Call once, first thing in init. */
export function registerWindowSettings() {
  game.settings.register(MODULE_ID, SETTINGS.enabled, {
    name: "BETTER_WINDOWS.Settings.Enabled.Name",
    hint: "BETTER_WINDOWS.Settings.Enabled.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: saved("enabled", true),
    requiresReload: true,
  });

  game.settings.register(MODULE_ID, SETTINGS.defaultVaultSize, {
    name: "BETTER_WINDOWS.Settings.DefaultVaultSize.Name",
    hint: "BETTER_WINDOWS.Settings.DefaultVaultSize.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: Object.fromEntries(getSizeOptions().map(({ key, label }) => [key, label])),
    default: saved("defaultVaultSize", "med"),
  });

  game.settings.register(MODULE_ID, SETTINGS.defaultMaterial, {
    name: "BETTER_WINDOWS.Settings.DefaultMaterial.Name",
    hint: "BETTER_WINDOWS.Settings.DefaultMaterial.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      glass: "BETTER_WINDOWS.Config.MaterialGlass",
      opaque: "BETTER_WINDOWS.Config.MaterialOpaque",
    },
    default: saved("defaultMaterial", MATERIALS[0]), // "glass"
  });

  game.settings.register(MODULE_ID, SETTINGS.defaultClosedMovement, {
    name: "BETTER_WINDOWS.Settings.DefaultClosedMovement.Name",
    hint: "BETTER_WINDOWS.Settings.DefaultClosedMovement.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      blocked: "BETTER_WINDOWS.Config.ClosedMovementBlocked",
      vaultable: "BETTER_WINDOWS.Config.ClosedMovementVaultable",
      impassable: "BETTER_WINDOWS.Config.ClosedMovementImpassable",
    },
    default: saved("defaultClosedMovement", CLOSED_MOVEMENTS[0]), // "blocked"
  });
}

export function areWindowsEnabled() {
  return game.settings.get(MODULE_ID, SETTINGS.enabled);
}

export function getDefaultVaultSize() {
  return game.settings.get(MODULE_ID, SETTINGS.defaultVaultSize);
}

export function getDefaultMaterial() {
  return game.settings.get(MODULE_ID, SETTINGS.defaultMaterial);
}

export function getDefaultClosedMovement() {
  return game.settings.get(MODULE_ID, SETTINGS.defaultClosedMovement);
}

/** The settings of a freshly drawn or converted window. */
export function getWindowDefaults() {
  return {
    enabled: true,
    material: getDefaultMaterial(),
    closedMovement: getDefaultClosedMovement(),
    maxVaultSize: getDefaultVaultSize(),
  };
}
