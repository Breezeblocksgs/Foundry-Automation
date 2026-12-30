import { MODULE_ID, I18N } from "../constants.mjs";

/** The settings of roofs and floors. */
export class BetterLevelsConfig extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-better-levels`,
    tag: "form",
    window: { title: `${I18N}.Settings.BetterLevels.Name`, icon: "fa-solid fa-layer-group", contentClasses: ["standard-form"] },
    position: { width: 520 },
    form: { closeOnSubmit: true, handler: BetterLevelsConfig.save }
  };

  async _renderHTML() {
    const { name, hint } = game.settings.settings.get(`${MODULE_ID}.wholeRoofs`);
    const field = new foundry.data.fields.BooleanField({ label: name, hint });
    const group = field.toFormGroup({ localize: true, rootId: this.id }, {
      name: "wholeRoofs", value: game.settings.get(MODULE_ID, "wholeRoofs")
    });
    const footer = document.createElement("footer");
    footer.className = "form-footer";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = game.i18n.localize(`${I18N}.LightOnDemand.Save`);
    footer.append(submit);
    return [group, footer];
  }

  _replaceHTML(result, content) {
    content.replaceChildren(...result);
  }

  static async save(_event, _form, formData) {
    const { wholeRoofs } = formData.object;
    if (wholeRoofs === game.settings.get(MODULE_ID, "wholeRoofs")) return;
    await game.settings.set(MODULE_ID, "wholeRoofs", wholeRoofs);
    // Foundry asks this only for the settings in its own window.
    await foundry.applications.settings.SettingsConfig.reloadConfirm({ world: true });
  }
}
