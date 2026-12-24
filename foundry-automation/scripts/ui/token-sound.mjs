import { MODULE_ID, I18N } from "../constants.mjs";
import { SOUND_FLAG, hasSound, promptPlay, readSound } from "../sound/token-sound.mjs";

const TAB = `${MODULE_ID}-sound`;
const BUTTON = `${MODULE_ID}-play-sound`;
const L = key => game.i18n.localize(`${I18N}.Sound.${key}`);

/** The Sound tab's fields; their flag path names let the token's own form save them. */
function createFields(token, disabled) {
  const { createFormGroup, createCheckboxInput, createNumberInput, createSelectInput } = foundry.applications.fields;
  const { HTMLFilePickerElement, HTMLRangePickerElement } = foundry.applications.elements;
  const sound = readSound(token);
  const field = (create, path, key, config) => createFormGroup({
    label: L(`${key}Label`),
    hint: L(`${key}Hint`),
    input: create({
      name: `flags.${MODULE_ID}.${SOUND_FLAG}.${path}`,
      value: foundry.utils.getProperty(sound, path),
      disabled,
      ...config
    })
  });
  const range = config => HTMLRangePickerElement.create(config);
  const unit = { min: 0, max: 1, step: 0.05 };
  const effects = Object.entries(CONFIG.soundEffects).map(([value, { label }]) => ({ value, label: game.i18n.localize(label) }));
  const effect = (path, key) => [
    field(createSelectInput, `effects.${path}.type`, key, { options: effects, blank: L("NoEffect") }),
    field(range, `effects.${path}.intensity`, `${key}Intensity`, { min: 1, max: 10, step: 1 })
  ];
  return [
    field(createCheckboxInput, "enabled", "Enabled"),
    field(createCheckboxInput, "continuous", "Continuous"),
    field(config => HTMLFilePickerElement.create(config), "path", "Path", { type: "audio" }),
    field(createNumberInput, "radius", "Radius", { min: 0, step: "any" }),
    field(createCheckboxInput, "showRadius", "ShowRadius"),
    field(range, "volume", "Volume", unit),
    field(createCheckboxInput, "easing", "Easing"),
    field(createCheckboxInput, "walls", "Walls"),
    field(range, "darkness.min", "DarknessMin", unit),
    field(range, "darkness.max", "DarknessMax", unit),
    ...effect("base", "BaseEffect"),
    ...effect("muffled", "MuffledEffect")
  ];
}

/** renderTokenConfig / renderPrototypeTokenConfig: add the Sound tab after the last one. */
function addTab(app, element) {
  const nav = [...element.querySelectorAll('[data-action="tab"][data-group="sheet"]')].filter(a => a.dataset.tab !== TAB).at(-1);
  const last = [...element.querySelectorAll('.tab[data-group="sheet"]')].filter(tab => tab.dataset.tab !== TAB).at(-1);
  if (!nav || !last) return;
  element.querySelectorAll(`[data-tab="${TAB}"]`).forEach(old => old.remove()); // still there when only other parts were rendered again
  const active = app.tabGroups.sheet === TAB;

  const link = document.createElement("a");
  Object.assign(link.dataset, { action: "tab", group: "sheet", tab: TAB });
  link.classList.toggle("active", active);
  link.innerHTML = `<i class="fa-solid fa-volume-high" inert></i> <span>${foundry.utils.escapeHTML(L("Tab"))}</span>`;
  nav.after(link);

  const tab = document.createElement(last.tagName);
  tab.className = last.className;
  tab.classList.toggle("active", active);
  Object.assign(tab.dataset, { group: "sheet", tab: TAB });
  tab.append(...createFields(app.token, app.isEditable === false));
  last.after(tab);
}

function createButton(token, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `${className} ${BUTTON}`;
  button.dataset.tooltip = "";
  button.setAttribute("aria-label", L("Play"));
  button.addEventListener("click", event => {
    event.stopPropagation();
    promptPlay(token);
  });
  return button;
}

/** Window header button, for the token's settings and its actor's sheet. */
function syncHeaderButton(app, token) {
  const header = app.element?.querySelector(".window-header");
  if (!header) return;
  header.querySelector(`.${BUTTON}`)?.remove();
  if (!token?.isOwner || !hasSound(token)) return;
  const button = createButton(token, "header-control icon fa-solid fa-volume-high");
  const close = header.querySelector('[data-action="close"]');
  if (close) close.before(button);
  else header.append(button);
}

/** The sheet's own token; for a linked actor, the first of its tokens on this scene that has a sound. */
const sheetToken = app => [app.token, ...app.actor.getActiveTokens(false, true)].find(hasSound);

export function registerTokenSoundUI() {
  Hooks.on("renderTokenConfig", (app, element) => {
    addTab(app, element);
    syncHeaderButton(app, app.document);
  });
  Hooks.on("renderPrototypeTokenConfig", addTab);
  Hooks.on("renderActorSheetV2", app => syncHeaderButton(app, sheetToken(app)));
  Hooks.on("updateToken", token => {
    const sheet = token.actor?.sheet;
    if (sheet?.rendered) syncHeaderButton(sheet, sheetToken(sheet));
  });
  Hooks.on("renderTokenHUD", (app, element) => {
    const token = app.object?.document;
    element.querySelector(`.${BUTTON}`)?.remove();
    if (!token?.isOwner || !hasSound(token)) return;
    const button = createButton(token, "control-icon");
    button.innerHTML = '<i class="fa-solid fa-volume-high" inert></i>';
    element.querySelector("div.right")?.append(button);
  });
}
