import { MODULE_ID, I18N } from "../constants.mjs";
import { canTargetSelf, inheritsTarget, TARGET_SELF } from "../targeting/rules.mjs";

/**
 * "Target Self" below "Choose Targets", which dnd5e also shows only for areas. Its flag path name lets the sheet's own
 * form save it. A spell's activities use the spell's own target until they override it.
 */
function addCheckbox(element, prefix, type, checked) {
  const name = `flags.${MODULE_ID}.${TARGET_SELF}`;
  element.querySelector(`[name="${name}"]`)?.closest(".form-group").remove(); // still there when only other parts were rendered again
  const choice = element.querySelector(`[name="${prefix}target.affects.choice"]`);
  const group = choice?.closest(".form-group");
  if (!group || !canTargetSelf(type)) return;
  const input = document.createElement(choice.tagName); // dnd5e has its own checkbox element
  if (choice.type === "checkbox") input.type = "checkbox";
  input.setAttribute("name", name);
  input.toggleAttribute("checked", checked);
  input.toggleAttribute("disabled", choice.matches(":disabled, [disabled], fieldset[disabled] *"));
  group.after(foundry.applications.fields.createFormGroup({
    label: game.i18n.localize(`${I18N}.AreaTargets.SelfLabel`),
    hint: game.i18n.localize(`${I18N}.AreaTargets.SelfHint`),
    input
  }));
}

const isOn = document => !!document.flags?.[MODULE_ID]?.[TARGET_SELF];

export function registerTargetSelfUI() {
  Hooks.on("renderActivitySheet", ({ activity, item }, element) => {
    if (activity) addCheckbox(element, "", activity.target?.affects?.type, isOn(inheritsTarget(activity) ? item : activity));
  });
  Hooks.on("renderItemSheet5e", ({ item }, element) => {
    addCheckbox(element, "system.", item.system.target?.affects?.type, isOn(item));
  });
}
