import { STANDALONE, isStandaloneActive } from "../standalone.mjs";
import { onCreateChatMessage, onPostUseActivity } from "./auto-spend.mjs";
import { registerCombatHooks } from "./combat-coordinator.mjs";
import { limitMovement, trackMovement } from "./movement.mjs";
import { registerSceneControls } from "./scene-controls.mjs";
import { isActionKeeperEnabled } from "./settings.mjs";

/** Call on init. */
export function registerActionKeeper() {
  if (!isActionKeeperEnabled() || isStandaloneActive(STANDALONE.actionKeeper)) return;
  registerCombatHooks();
  registerSceneControls();
  trackMovement();
  Hooks.on("preMoveToken", limitMovement);
  // Not returned to the hook: dnd5e reads the result of its listeners.
  Hooks.on("dnd5e.postUseActivity", (activity) => {
    onPostUseActivity(activity).catch((err) => console.error("Action Keeper |", "failed to record a use", err));
  });
  if (game.modules.get("enhancedcombathud-dnd5e")?.active) Hooks.on("createChatMessage", onCreateChatMessage);
}
