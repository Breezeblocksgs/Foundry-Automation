import { MODULE_ID, I18N } from "../constants.mjs";
import { LIGHT_IDS, lightLabel, readLight } from "../light/light-on-demand.mjs";

/** What core's own light sheets add to the fields that don't describe their input completely. */
function inputOptions(path) {
  if (path === "animation.type") {
    return { choices: CONFIG.Canvas.lightAnimations, labelAttr: "label", blank: "COMMON.None" };
  }
  if (path === "coloration") {
    const { SHADER_TECHNIQUES } = foundry.canvas.rendering.shaders.AdaptiveLightingShader;
    return { options: Object.values(SHADER_TECHNIQUES).map(({ id, label }) => ({ value: id, label: game.i18n.localize(label) })) };
  }
  return {};
}

const LABELS = { "darkness.min": `${I18N}.Sound.DarknessMinLabel`, "darkness.max": `${I18N}.Sound.DarknessMaxLabel` };

/** One form group per light option, in the order of Foundry's own data. */
function createGroups(fields, id, light, parent = "") {
  return Object.entries(fields).flatMap(([key, field]) => {
    const path = parent + key;
    if (path === "negative") return []; // makes darkness instead of light
    if (field instanceof foundry.data.fields.SchemaField) return createGroups(field.fields, id, light, `${path}.`);
    return field.toFormGroup({ localize: true, rootId: `${MODULE_ID}-light`, ...(LABELS[path] && { label: LABELS[path] }) }, {
      name: `${id}.${path}`, value: foundry.utils.getProperty(light, path), localize: true, ...inputOptions(path)
    });
  });
}

/** The light made by each source of Light on Demand. */
export class LightSourcesConfig extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-light-sources`,
    tag: "form",
    classes: ["foundry-automation-light-sources"],
    window: { title: `${I18N}.Settings.LightSources.Name`, icon: "fa-solid fa-fire", contentClasses: ["standard-form"], resizable: true },
    position: { width: 520, height: 640 },
    form: { closeOnSubmit: true, handler: LightSourcesConfig.save }
  };

  async _renderHTML() {
    const { fields } = CONFIG.Token.documentClass.schema.fields.light;
    const sections = LIGHT_IDS.map(id => {
      const section = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = lightLabel(id);
      section.append(summary, ...createGroups(fields, id, readLight(id).toObject()));
      // The browser can't point at an invalid input in a closed section, and would refuse to save without a word.
      section.addEventListener("invalid", () => { section.open = true; }, true);
      return section;
    });
    const footer = document.createElement("footer");
    footer.className = "form-footer";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = game.i18n.localize(`${I18N}.LightOnDemand.Save`);
    footer.append(submit);
    return [...sections, footer];
  }

  _replaceHTML(result, content) {
    content.replaceChildren(...result);
  }

  static async save(_event, _form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    try {
      const lights = LIGHT_IDS.map(id => [id, new foundry.data.LightData(data[id], { strict: true }).toObject()]);
      await game.settings.set(MODULE_ID, "lightSources", Object.fromEntries(lights));
    } catch (err) {
      ui.notifications.error(err.message);
      throw err; // keeps the window open
    }
  }
}
