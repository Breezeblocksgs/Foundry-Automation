import { MODULE_ID, I18N } from "../constants.mjs";
import {
  DEFAULT_FACTION, RELATIONS, SHEET_TYPES, factionLabel, normalizeFactions, readFactions
} from "../factions/factions.mjs";

const L = (key, data) => game.i18n.format(`${I18N}.Factions.${key}`, data ?? {});
const esc = value => foundry.utils.escapeHTML(value);
const options = (choices, value) => choices.map(([id, label]) =>
  `<option value="${id}" ${id === value ? "selected" : ""}>${esc(label)}</option>`).join("");

/** Factions, how each one feels about the others, and the default of each sheet type. Nothing is stored before saving. */
export class FactionsConfig extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-factions`,
    tag: "form",
    classes: ["foundry-automation-factions"],
    window: { title: `${I18N}.Settings.Factions.Name`, icon: "fa-solid fa-flag", contentClasses: ["standard-form"], resizable: true },
    position: { width: 720 },
    form: { closeOnSubmit: true, handler: FactionsConfig.save },
    actions: { addFaction: FactionsConfig.add, removeFaction: FactionsConfig.remove }
  };

  #draft = foundry.utils.deepClone(readFactions());

  async _renderHTML() {
    const { factions, relations, defaults } = this.#draft;
    const names = factions.map(f => [f.id, factionLabel(f)]);
    const moods = RELATIONS.map(id => [id, L(`Relation.${id}`)]);
    const rows = names.map(([of, name]) => `
      <tr>
        <th scope="row"><div>
          <input type="text" name="names.${of}" value="${esc(name)}" required aria-label="${esc(L("NameLabel"))}">
          <button type="button" class="icon fa-solid fa-trash" data-action="removeFaction" data-id="${of}"
            ${of === DEFAULT_FACTION ? "disabled" : ""} data-tooltip aria-label="${esc(L("Remove", { faction: name }))}"></button>
        </div></th>
        ${names.map(([toward, other]) => `<td>
          <select name="relations.${of}.${toward}" data-relation="${relations[of][toward]}"
            aria-label="${esc(L("Feels", { of: name, toward: other }))}" data-tooltip>${options(moods, relations[of][toward])}</select>
        </td>`).join("")}
      </tr>`).join("");
    const types = SHEET_TYPES.map(type => `
      <div class="form-group">
        <label for="${this.id}-${type}">${esc(game.i18n.localize(CONFIG.Actor.typeLabels[type]))}</label>
        <div class="form-fields"><select id="${this.id}-${type}" name="defaults.${type}">${options(names, defaults[type])}</select></div>
      </div>`).join("");
    const content = document.createElement("div");
    content.className = "standard-form";
    content.innerHTML = `
      <fieldset>
        <legend>${esc(L("Matrix"))}</legend>
        <p class="hint">${esc(L("MatrixHint"))}</p>
        <div class="matrix"><table>
          <thead><tr><td></td>${names.map(([, name]) => `<th scope="col">${esc(name)}</th>`).join("")}</tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        <button type="button" data-action="addFaction"><i class="fa-solid fa-plus" inert></i> ${esc(L("Add"))}</button>
      </fieldset>
      <fieldset>
        <legend>${esc(L("Defaults"))}</legend>
        <p class="hint">${esc(L("DefaultsHint"))}</p>
        ${types}
      </fieldset>
      <footer class="form-footer"><button type="submit"><i class="fa-solid fa-floppy-disk" inert></i> ${esc(game.i18n.localize(`${I18N}.LightOnDemand.Save`))}</button></footer>`;
    content.addEventListener("change", ({ target }) => {
      if (target.dataset.relation) target.dataset.relation = target.value;
    });
    return content;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  /** The form as faction data. */
  #read(object = new foundry.applications.ux.FormDataExtended(this.element).object) {
    const { names, relations, defaults } = foundry.utils.expandObject(object);
    const factions = this.#draft.factions.map(({ id }) => {
      const name = names[id].trim();
      const builtIn = `${I18N}.Factions.Name.${id}`;
      return { id, name: game.i18n.has(builtIn) && name === game.i18n.localize(builtIn) ? "" : name };
    });
    return normalizeFactions({ factions, relations, defaults });
  }

  static async add() {
    const draft = this.#read();
    draft.factions.push({ id: foundry.utils.randomID(), name: L("New") });
    this.#draft = normalizeFactions(draft);
    await this.render();
    const added = [...this.element.querySelectorAll('input[name^="names."]')].at(-1);
    added.focus();
    added.select();
  }

  static async remove(_event, target) {
    const draft = this.#read();
    draft.factions = draft.factions.filter(({ id }) => id !== target.dataset.id);
    this.#draft = normalizeFactions(draft);
    await this.render();
  }

  static async save(_event, _form, formData) {
    await game.settings.set(MODULE_ID, "factions", this.#read(formData.object));
  }
}
