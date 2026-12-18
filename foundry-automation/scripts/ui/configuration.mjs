import { MODULE_ID, SCHEMA_VERSION, I18N } from "../constants.mjs";
import { profiles } from "../engine/registry.mjs";
import { bandage } from "../profiles/bandage.mjs";
import { checkActivityConsumption, readActivityProfile } from "../engine/validation.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** GM panel: pick a consumable (world or actor-owned), toggle the Bandage profile per activity. */
export class ConfigurationApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-configuration`,
    tag: "form",
    classes: [MODULE_ID],
    window: { title: `${I18N}.Config.Title` },
    position: { width: 520 },
    form: { handler: ConfigurationApp.#onSubmit, closeOnSubmit: false }
  };

  static PARTS = { form: { template: `modules/${MODULE_ID}/templates/configuration.hbs` } };

  #itemUuid = null;

  async _prepareContext() {
    const toOption = (item, prefix = "") => ({
      uuid: item.uuid,
      label: `${prefix}${item.name}${item.flags?.[MODULE_ID]?.activities ? " ★" : ""}`,
      selected: item.uuid === this.#itemUuid
    });
    const consumables = c => c.filter(i => i.type === "consumable");
    const items = [
      ...consumables(game.items).map(i => toOption(i)),
      ...game.actors.contents.flatMap(a => consumables(a.items).map(i => toOption(i, `${a.name}: `)))
    ];
    const item = this.#itemUuid ? fromUuidSync(this.#itemUuid) : null;
    const activities = item?.system.activities?.map(a => ({
      id: a.id,
      name: a.name,
      compatible: checkActivityConsumption(a).ok,
      enabled: !!readActivityProfile(item.flags, a.id, profiles)
    })) ?? [];
    return { items, item, activities, profileLabel: bandage.label };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.element.querySelector("select[name=itemUuid]")?.addEventListener("change", event => {
      this.#itemUuid = event.target.value || null;
      this.render();
    });
  }

  static async #onSubmit(event, form, formData) {
    if (!game.user.isGM) return;
    const item = this.#itemUuid ? fromUuidSync(this.#itemUuid) : null;
    if (!item) return;
    const activities = {};
    for (const activity of item.system.activities) {
      if (formData.object[`activity-${activity.id}`] && checkActivityConsumption(activity).ok) {
        activities[activity.id] = { enabled: true, profile: bandage.id };
      }
    }
    // Replace only this module's flag scope; other modules' flags are untouched.
    await item.unsetFlag(MODULE_ID, "activities");
    if (Object.keys(activities).length) {
      await item.update({ [`flags.${MODULE_ID}`]: { schemaVersion: SCHEMA_VERSION, activities } });
    }
    ui.notifications.info(game.i18n.format(`${I18N}.Config.Saved`, { item: item.name }));
    this.render();
  }
}
