import { MODULE_ID, I18N } from "../constants.mjs";
import { AUTO_LIGHT_FLAG } from "../light/auto-light.mjs";

const NAME = `flags.${MODULE_ID}.${AUTO_LIGHT_FLAG}`;

/** Adds the checkbox under Global Illumination; its flag path name lets the scene's own form save it. */
function onRenderSceneConfig(app, element) {
  const light = element.querySelector('[name="environment.globalLight.enabled"]');
  const group = light?.closest(".form-group");
  if (!group) return;
  element.querySelector(`[name="${NAME}"]`)?.closest(".form-group").remove(); // still there when only other parts were rendered again
  const { createFormGroup, createCheckboxInput } = foundry.applications.fields;
  const auto = createCheckboxInput({
    name: NAME, value: app.document.getFlag(MODULE_ID, AUTO_LIGHT_FLAG) ?? false, disabled: !app.isEditable
  });
  group.after(createFormGroup({
    label: game.i18n.localize(`${I18N}.AutoLight.Label`),
    hint: game.i18n.localize(`${I18N}.AutoLight.Hint`),
    input: auto
  }));
  if (!app.isEditable) return;

  const darkness = element.querySelector('[name="environment.darknessLevel"]');
  const lock = element.querySelector('[name="environment.darknessLock"]');
  const refresh = () => {
    auto.disabled = !light.checked;
    // Disabled inputs aren't saved, so an old value in this form can't replace the clock's.
    if (darkness) darkness.disabled = !!lock?.checked || (light.checked && auto.checked);
  };
  // After the sheet's own handler, which enables the slider again when the lock is turned off.
  for (const input of [light, auto, lock]) input?.addEventListener("change", () => setTimeout(refresh));
  refresh();
}

export function registerAutoLightUI() {
  Hooks.on("renderSceneConfig", onRenderSceneConfig);
}
