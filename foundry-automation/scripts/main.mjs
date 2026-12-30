import { MODULE_ID, MIN_DND5E, I18N } from "./constants.mjs";
import { registerSettings } from "./settings.mjs";
import { registerActionKeeper } from "./action-keeper/action-keeper.mjs";
import { actionTypes } from "./actions/registry.mjs";
import { createWorkflow } from "./engine/workflow.mjs";
import { registerSocket } from "./engine/socket.mjs";
import { readActivityActions } from "./engine/validation.mjs";
import { registerFactions } from "./factions/disposition.mjs";
import { registerFiles } from "./files/files.mjs";
import { registerChangeLevel } from "./regions/change-level.mjs";
import { registerFloorHoles } from "./regions/floor-holes.mjs";
import { registerWholeRoofs } from "./regions/whole-roofs.mjs";
import { handleMasteryRelay, handleSaveRelay, registerWeaponMastery } from "./mastery/weapon-mastery.mjs";
import { registerAutoLight } from "./light/auto-light.mjs";
import { registerLightOnDemand } from "./light/light-on-demand.mjs";
import { registerMounts } from "./mount/mount.mjs";
import { registerHiddenLevels } from "./levels/hidden-levels.mjs";
import { registerNotes } from "./notes/notes.mjs";
import { registerPerformance } from "./performance/performance.mjs";
import { registerTokenSounds } from "./sound/token-sound.mjs";
import { handleUnseenRelay, registerAreas } from "./targeting/area-targets.mjs";
import { handleExpiredRelay } from "./targeting/instant-areas.mjs";
import { registerSaveEffects } from "./targeting/save-effects.mjs";
import { registerTargetTracker } from "./targeting/target-tracker.mjs";
import { registerTurnExpiry } from "./targeting/turn-expiry.mjs";
import { registerTeleport } from "./teleport/teleport.mjs";
import { onRenderActivitySheet } from "./ui/activity-sheet.mjs";
import { registerAutoLightUI } from "./ui/auto-light.mjs";
import { registerCommandWindow } from "./ui/command-window.mjs";
import { registerLightOnDemandUI } from "./ui/light-on-demand.mjs";
import { registerMountUI } from "./ui/mount.mjs";
import { registerNPCMasteries } from "./ui/npc-masteries.mjs";
import { registerSettingsTabs } from "./ui/settings-tabs.mjs";
import { registerSheetTokenButton } from "./ui/sheet-token-button.mjs";
import { registerStatusNames } from "./ui/status-names.mjs";
import { registerTargetSelfUI } from "./ui/target-self.mjs";
import { registerTokenFactionUI } from "./ui/token-faction.mjs";
import { registerTokenSoundUI } from "./ui/token-sound.mjs";
import { registerWindows } from "./windows/windows.mjs";

Hooks.once("init", () => {
  registerSettings();
  registerSettingsTabs();
  if (!game.settings.get(MODULE_ID, "enabled")) return;
  registerChangeLevel();
  registerFloorHoles();
  registerCommandWindow();
  registerTokenSounds();
  registerTokenSoundUI();
  registerMounts();
  registerMountUI();
  registerTeleport();
  registerStatusNames();
  registerSheetTokenButton();
  registerAutoLight();
  registerAutoLightUI();
  registerLightOnDemand();
  registerLightOnDemandUI();
  registerWindows();
  registerActionKeeper();
  if (game.settings.get(MODULE_ID, "targetTracker")) registerTargetTracker();
  registerNotes();
  if (game.settings.get(MODULE_ID, "fileManager")) registerFiles();
  if (game.settings.get(MODULE_ID, "wholeRoofs")) registerWholeRoofs();
  if (game.settings.get(MODULE_ID, "performance")) registerPerformance();
});

// The first moment that knows whether the user is a GM, still before the canvas is drawn.
Hooks.once("setup", () => {
  if (!game.settings.get(MODULE_ID, "enabled")) return;
  registerHiddenLevels();
  // The system has its own classes in place by now, and no token exists yet.
  if (game.system.id === "dnd5e") {
    registerFactions();
    registerTokenFactionUI();
    registerSaveEffects();
    registerTurnExpiry();
  }
});

Hooks.once("ready", () => {
  const supported = game.system.id === "dnd5e"
    && !foundry.utils.isNewerVersion(MIN_DND5E, game.system.version);
  if (!supported) {
    if (game.user.isGM) ui.notifications.warn(game.i18n.format(`${I18N}.Unsupported`, { min: MIN_DND5E }));
    return;
  }
  if (!game.settings.get(MODULE_ID, "enabled")) return;

  const relay = registerSocket(actionTypes, { mastery: handleMasteryRelay, masterySave: handleSaveRelay, areaUnseen: handleUnseenRelay, areaExpired: handleExpiredRelay });
  const workflow = createWorkflow({
    actionTypes,
    getTargets: () => game.user.targets,
    resolveUuid: uuid => fromUuidSync(uuid),
    relay,
    notify: (level, key, data) => ui.notifications[level](game.i18n.format(`${I18N}.${key}`, data ?? {})),
    log: (...args) => game.settings.get(MODULE_ID, "debug") && console.debug(`${MODULE_ID} |`, ...args)
  });
  Hooks.on("dnd5e.preUseActivity", workflow.preUse);
  Hooks.on("dnd5e.postUseActivity", workflow.postUse);
  Hooks.on("renderActivitySheet", onRenderActivitySheet);
  const targets = game.settings.get(MODULE_ID, "areaTargets");
  registerAreas(relay, {
    hasActions: ({ id, item }) => readActivityActions(item.flags, id, actionTypes).length > 0,
    targets,
    instant: game.settings.get(MODULE_ID, "removeInstantAreas")
  });
  if (targets) registerTargetSelfUI();
  if (game.settings.get(MODULE_ID, "weaponMastery")) {
    registerWeaponMastery(relay);
    registerNPCMasteries();
  }
  console.log(`${MODULE_ID} | ready: ${actionTypes.size} action type(s), dnd5e ${game.system.version}`);
});
