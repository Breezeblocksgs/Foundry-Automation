import { STANDALONE, isStandaloneActive } from "../standalone.mjs";
import { onPostUseActivity } from "./auto-spend.mjs";
import { registerCombatHooks } from "./combat-coordinator.mjs";
import { registerSceneControls } from "./scene-controls.mjs";
import { isActionKeeperEnabled } from "./settings.mjs";

/** Call on init. */
export function registerActionKeeper() {
  if (!isActionKeeperEnabled() || isStandaloneActive(STANDALONE.actionKeeper)) return;
  registerCombatHooks();
  registerSceneControls();
  Hooks.on("dnd5e.postUseActivity", onPostUseActivity);
}
