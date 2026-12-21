import { MODULE_ID, I18N } from "../constants.mjs";
import { actionTypes } from "../actions/registry.mjs";
import { AFFECTS, buildFlagScope, readActivityActions } from "../engine/validation.mjs";

const localize = key => game.i18n.localize(key);
const L = key => localize(`${I18N}.${key}`);
const esc = value => Handlebars.escapeExpression(value);

/**
 * renderActivitySheet: append an "Automation" fieldset to the Effect tab of any dnd5e activity.
 * Inputs carry data-field, not name, so the activity's own form ignores them; changes are saved to item flags here.
 * GM only: the GM socket relay trusts these flags.
 */
export function onRenderActivitySheet(app, element) {
  if (!game.user.isGM || !app.isEditable) return;
  const tab = element.querySelector('section[data-tab="effect"]');
  const { item, activity } = app;
  if (!tab || !item || !activity) return;

  const fieldset = document.createElement("fieldset");
  fieldset.className = `${MODULE_ID}-actions`;
  fieldset.innerHTML = render(readActivityActions(item.flags, activity.id, actionTypes));
  tab.append(fieldset);

  const readAll = () => Array.from(fieldset.querySelectorAll("[data-action-index]"), el => ({
    type: el.dataset.type,
    affects: el.querySelector("[data-field=affects]").value,
    ...actionTypes.get(el.dataset.type).readConfig(el)
  }));
  const save = actions => item.update({ [`flags.${MODULE_ID}`]: buildFlagScope(item.flags, activity.id, actions, actionTypes) });

  fieldset.addEventListener("change", event => {
    event.stopPropagation(); // keep the activity form from submitting on our inputs
    if (event.target.dataset?.field !== "new-type") save(readAll());
  });
  fieldset.addEventListener("click", event => {
    const button = event.target.closest("button[data-fa]");
    if (!button) return;
    event.preventDefault();
    const actions = readAll();
    if (button.dataset.fa === "add") {
      const type = actionTypes.get(fieldset.querySelector("[data-field=new-type]").value);
      actions.push({ type: type.id, affects: "targets", ...type.defaults() });
    } else {
      actions.splice(Number(button.dataset.index), 1);
    }
    save(actions);
  });
}

function render(actions) {
  const rows = actions.map((action, index) => {
    const type = actionTypes.get(action.type);
    const affects = AFFECTS.map(v => `<option value="${v}" ${action.affects === v ? "selected" : ""}>${esc(L(`Affects.${v}`))}</option>`).join("");
    return `
      <div class="${MODULE_ID}-action" data-action-index="${index}" data-type="${esc(action.type)}">
        <div class="form-group">
          <label>${esc(localize(type.label))}</label>
          <div class="form-fields">
            <select data-field="affects" aria-label="${esc(L("Sheet.Affects"))}">${affects}</select>
            <button type="button" data-fa="delete" data-index="${index}" aria-label="${esc(L("Sheet.Delete"))}" data-tooltip="${esc(L("Sheet.Delete"))}">
              <i class="fa-solid fa-trash" inert></i>
            </button>
          </div>
        </div>
        ${type.renderConfig(action)}
      </div>`;
  }).join("");
  const types = [...actionTypes.values()].map(t => `<option value="${esc(t.id)}">${esc(localize(t.label))}</option>`).join("");
  return `
    <legend>${esc(L("Sheet.Legend"))}</legend>
    ${rows || `<p class="hint">${esc(L("Sheet.Empty"))}</p>`}
    <div class="form-group">
      <label>${esc(L("Sheet.Add"))}</label>
      <div class="form-fields">
        <select data-field="new-type" aria-label="${esc(L("Sheet.Add"))}">${types}</select>
        <button type="button" data-fa="add" aria-label="${esc(L("Sheet.Add"))}"><i class="fa-solid fa-plus" inert></i></button>
      </div>
    </div>`;
}
