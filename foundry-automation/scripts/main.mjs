import { MODULE_ID, MIN_DND5E, I18N } from "./constants.mjs";
import { registerSettings } from "./settings.mjs";
import { profiles } from "./engine/registry.mjs";
import { createWorkflow } from "./engine/workflow.mjs";

Hooks.once("init", registerSettings);

Hooks.once("ready", () => {
  const supported = game.system.id === "dnd5e"
    && !foundry.utils.isNewerVersion(MIN_DND5E, game.system.version);
  if (!supported) {
    if (game.user.isGM) ui.notifications.warn(game.i18n.format(`${I18N}.Unsupported`, { min: MIN_DND5E }));
    return;
  }
  if (!game.settings.get(MODULE_ID, "enabled")) return;

  const workflow = createWorkflow({
    profiles,
    getTargets: () => game.user.targets,
    resolveUuid: uuid => fromUuidSync(uuid),
    notify: (level, key, data) => ui.notifications[level](game.i18n.format(`${I18N}.${key}`, data ?? {})),
    log: (...args) => game.settings.get(MODULE_ID, "debug") && console.debug(`${MODULE_ID} |`, ...args)
  });
  Hooks.on("dnd5e.preUseActivity", workflow.preUse);
  Hooks.on("dnd5e.preActivityConsumption", workflow.preConsume);
  Hooks.on("dnd5e.postActivityConsumption", workflow.postConsume);
  Hooks.on("dnd5e.postUseActivity", workflow.postUse);
  console.log(`${MODULE_ID} | ready: ${profiles.size} profile(s), dnd5e ${game.system.version}`);
});
