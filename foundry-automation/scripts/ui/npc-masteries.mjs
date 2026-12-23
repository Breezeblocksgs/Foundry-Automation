import { MODULE_ID, I18N } from "../constants.mjs";
import { NPC_FLAG, npcMasteries } from "../mastery/weapon-mastery.mjs";

const GROUP = `${MODULE_ID}-npc-masteries`;
const esc = value => foundry.utils.escapeHTML(value);
const label = () => game.i18n.localize("DND5E.WEAPON.Mastery.Label");

/** Same dialog as Vulnerabilities, stored in a flag: dnd5e's NPC data has no field for masteries. */
function createConfigClass() {
  return class NPCMasteryConfig extends dnd5e.applications.actor.BaseConfigSheetV2 {
    static DEFAULT_OPTIONS = { classes: ["trait-selector"], position: { width: 400 } };

    static PARTS = { traits: { template: "systems/dnd5e/templates/actors/config/traits-config.hbs" } };

    get title() {
      return label();
    }

    async _preparePartContext(partId, context, options) {
      context = await super._preparePartContext(partId, context, options);
      const chosen = npcMasteries(this.document);
      const children = Object.fromEntries(Object.entries(CONFIG.DND5E.weaponMasteries)
        .map(([key, mastery]) => [key, { label: mastery.label, chosen: chosen.includes(key) }]));
      return Object.assign(context, {
        keyPath: `flags.${MODULE_ID}.${NPC_FLAG}`,
        checkbox: new foundry.data.fields.BooleanField(),
        choices: { masteries: { label: label(), children } },
        fields: {}
      });
    }
  };
}

function onRenderNPCSheet(app, element, NPCMasteryConfig) {
  const sidebar = element.querySelector("div.sidebar");
  if (!sidebar) return;
  sidebar.querySelector(`.${GROUP}`)?.remove(); // still there when only other parts were rendered again
  const editing = app.isEditable && app.isEditMode;
  const masteries = npcMasteries(app.actor);
  if (!editing && !masteries.length) return;

  const group = document.createElement("div");
  group.className = `pills-group ${GROUP}${masteries.length ? "" : " empty"}`;
  const tooltip = game.i18n.format("DND5E.TRAIT.Action.Configure", { trait: label() });
  group.innerHTML = `
    <h3 class="icon">
      <i class="fa-solid fa-award"></i>
      <span class="roboto-upper">${esc(label())}</span>
      ${editing ? `<button type="button" class="config-button unbutton" data-tooltip aria-label="${esc(tooltip)}">
        <i class="fas fa-cog" inert></i>
      </button>` : ""}
    </h3>
    <ul class="pills">
      ${masteries.map(key => `<li class="pill"><span class="label">${esc(CONFIG.DND5E.weaponMasteries[key].label)}</span></li>`).join("")}
    </ul>`;
  group.querySelector("button")?.addEventListener("click", () => app._renderChild(new NPCMasteryConfig({ document: app.actor })));

  // Right after the damage traits, before Languages; at the end when the NPC has no languages.
  const languages = sidebar.querySelector(".pills-group > h3 > .fa-flag")?.closest(".pills-group");
  if (languages) languages.before(group);
  else sidebar.append(group);
}

export function registerNPCMasteries() {
  const NPCMasteryConfig = createConfigClass();
  Hooks.on("renderNPCActorSheet", (app, element) => onRenderNPCSheet(app, element, NPCMasteryConfig));
}
