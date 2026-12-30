import { MODULE_ID, I18N } from "../constants.mjs";

const GROUP = `${MODULE_ID}-settings`;
/** Tabs in order, with their settings. A setting that isn't listed goes to the first tab. */
export const SETTINGS_TABS = [
  { id: "general", icon: "fa-solid fa-gear", keys: ["enabled", "performance", "debug"] },
  { id: "automation", icon: "fa-solid fa-wand-magic-sparkles", keys: ["areaTargets", "removeInstantAreas", "instantAreaSeconds", "targetTracker", "weaponMastery", "playerTeleport"] },
  { id: "factions", icon: "fa-solid fa-flag", keys: ["factions"] },
  {
    id: "actions", icon: "fa-solid fa-clipboard-clock",
    keys: ["actionKeeper", "autoSpendActions", "extraActions", "limitMovement", "autoOpenOnCombatStart", "autoCloseOnCombatEnd", "labeledButtons", "language"]
  },
  { id: "windows", icon: "fa-solid fa-window-frame", keys: ["windows", "defaultMaterial", "defaultClosedMovement", "defaultVaultSize"] },
  { id: "light", icon: "fa-solid fa-sun", keys: ["minLight", "maxLight", "darkestHour", "brightestHour", "lightSources"] },
  { id: "levels", icon: "fa-solid fa-layer-group", keys: ["betterLevels", "wholeRoofs"] },
  { id: "files", icon: "fa-solid fa-folder-open", keys: ["fileManager"] },
  { id: "notes", icon: "fa-solid fa-note-sticky", keys: ["playerNotes"] }
];

const tabOf = key => SETTINGS_TABS.find(tab => tab.keys.includes(key)) ?? SETTINGS_TABS[0];

/** Splits our page of Configure Settings into tabs. The inputs stay in Foundry's form, which still saves them. */
function onRenderSettingsConfig(app, element) {
  // Submenu buttons have their key in the dataset instead of a name.
  const inputs = [...element.querySelectorAll(`[name^="${MODULE_ID}."], button[data-key^="${MODULE_ID}."]`)];
  const page = inputs[0]?.closest("[data-category]");
  if (!page || page.querySelector(`[data-group="${GROUP}"]`)) return;
  const groups = new Map(SETTINGS_TABS.map(tab => [tab, []]));
  for (const input of inputs) {
    const key = (input.name || input.dataset.key).slice(MODULE_ID.length + 1);
    groups.get(tabOf(key)).push({ key, row: input.closest(".form-group") });
  }
  const tabs = SETTINGS_TABS.filter(tab => groups.get(tab).length);
  if (tabs.length < 2) return; // players only see the settings of their own device

  const active = tabs.some(tab => tab.id === app.tabGroups[GROUP]) ? app.tabGroups[GROUP] : tabs[0].id;
  app.tabGroups[GROUP] = active;
  const nav = document.createElement("nav");
  nav.className = `tabs ${GROUP}`;
  const panels = tabs.map(tab => {
    const button = document.createElement("button");
    button.type = "button";
    Object.assign(button.dataset, { action: "tab", group: GROUP, tab: tab.id });
    button.classList.toggle("active", tab.id === active);
    button.ariaPressed = `${tab.id === active}`;
    const icon = document.createElement("i");
    icon.className = tab.icon;
    icon.inert = true;
    button.append(icon, game.i18n.localize(`${I18N}.SettingsTabs.${tab.id}`));
    nav.append(button);

    const panel = document.createElement("div");
    panel.className = `tab ${GROUP}`;
    panel.classList.toggle("active", tab.id === active);
    Object.assign(panel.dataset, { group: GROUP, tab: tab.id });
    const order = ({ key }) => tab.keys.indexOf(key);
    panel.append(...groups.get(tab).sort((a, b) => order(a) - order(b)).map(({ row }) => row));
    return panel;
  });
  page.prepend(nav, ...panels);
}

export function registerSettingsTabs() {
  Hooks.on("renderSettingsConfig", onRenderSettingsConfig);
}
