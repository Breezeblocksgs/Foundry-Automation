import { MODULE_ID, I18N } from "../constants.mjs";
import { defaultFactionOf, factionLabel, readFactions } from "../factions/factions.mjs";

const NAME = `flags.${MODULE_ID}.faction`;
const SECRET = "-2";
const L = (key, data) => game.i18n.format(`${I18N}.Factions.${key}`, data ?? {});

/** Identity tab: Faction and Secret in place of Token Disposition, which stays in the form to store Secret. */
export function onRenderTokenConfig(app, element) {
  const disposition = element.querySelector('select[name="disposition"]');
  const group = disposition?.closest(".form-group");
  if (!group) return;
  // Still there when only other parts were rendered again. Replacing it would close an open list and lose the choice.
  if (group.parentElement.querySelector(`.${MODULE_ID}-faction`)) return;
  group.hidden = true;
  group.style.display = "none"; // the sheet's own display would win over hidden

  const { createFormGroup, createCheckboxInput, createSelectInput } = foundry.applications.fields;
  const data = readFactions();
  const inherited = data.factions.find(({ id }) => id === defaultFactionOf(app.token, data));
  const disabled = app.isEditable === false;
  const chosen = app.token.flags?.[MODULE_ID]?.faction;
  const faction = createSelectInput({
    name: NAME, disabled,
    value: data.factions.some(({ id }) => id === chosen) ? chosen : "",
    options: [
      { value: "", label: L("SheetDefault", { faction: factionLabel(inherited) }) },
      ...data.factions.map(f => ({ value: f.id, label: factionLabel(f) }))
    ]
  });
  const secret = createCheckboxInput({ value: disposition.value === SECRET, disabled });
  // Its other options are ignored, so any of them means "not secret".
  const open = disposition.value === SECRET ? "0" : disposition.value;
  secret.addEventListener("change", () => {
    disposition.value = secret.checked ? SECRET : open;
    disposition.dispatchEvent(new Event("change", { bubbles: true }));
  });
  group.after(...[
    createFormGroup({ label: L("Label"), hint: L("Hint"), input: faction }),
    createFormGroup({ label: L("SecretLabel"), hint: L("SecretHint"), input: secret })
  ].map(row => { row.classList.add(`${MODULE_ID}-faction`); return row; }));
}

export function registerTokenFactionUI() {
  Hooks.on("renderTokenConfig", onRenderTokenConfig);
  Hooks.on("renderPrototypeTokenConfig", onRenderTokenConfig);
}
