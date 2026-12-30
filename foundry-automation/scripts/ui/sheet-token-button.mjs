import { MODULE_ID, I18N } from "../constants.mjs";

const BUTTON = `${MODULE_ID}-edit-token`;

/** The actor's linked token on the viewed scene, the selected one first if there are several. */
function placedToken(actor) {
  const tokens = actor.getActiveTokens(true, true);
  return tokens.find(token => token.object?.controlled) ?? tokens[0];
}

/** Shortcut in the sheet's title bar to Foundry's own token actions, which are otherwise inside the ⋮ menu. */
export function onRenderActorSheet(app, element) {
  const header = element.querySelector(".window-header");
  header?.querySelector(`.${BUTTON}`)?.remove(); // the title bar stays between renders
  const menu = header?.querySelector('[data-action="toggleControls"]');
  if (!menu || !app.isEditable) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = `header-control icon fa-solid fa-circle-user ${BUTTON}`;
  // An unlinked token's own sheet edits that token; any other, the linked token on the scene or else the prototype.
  button.dataset.action = app.token ? "configureToken" : "configurePrototypeToken";
  button.dataset.tooltip = "";
  button.dataset.tooltipDirection = "DOWN";
  button.setAttribute("aria-label", game.i18n.localize(`${I18N}.Sheet.EditToken`));
  button.addEventListener("click", event => {
    const token = app.token ? null : placedToken(app.actor);
    if (!token) return; // Foundry's action runs
    event.stopPropagation();
    token.sheet.render({ force: true });
  });
  menu.after(button);
}

export function registerSheetTokenButton() {
  for (const type of ["Character", "NPC"]) Hooks.on(`render${type}ActorSheet`, onRenderActorSheet);
}
