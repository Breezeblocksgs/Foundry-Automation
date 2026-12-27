import { MODULE_ID, I18N } from "../constants.mjs";
import { activeLights, availableLights, lightLabel, toggleLight } from "../light/light-on-demand.mjs";

const PALETTE = `${MODULE_ID}-lights`;

/** Core opens and closes the palette, through the button's action. */
function onRenderHUD(app, element) {
  element.querySelector(`.${PALETTE}`)?.remove();
  const token = app.object?.document;
  if (!token?.isOwner) return;
  const available = availableLights(token, game.user.isGM);
  if (!available.length) return;
  const active = activeLights(token);
  const open = app.activePalette === PALETTE;

  const wrapper = document.createElement("div");
  wrapper.className = PALETTE;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon";
  button.classList.toggle("active", open);
  Object.assign(button.dataset, { action: "togglePalette", palette: PALETTE, tooltip: "" });
  button.setAttribute("aria-label", game.i18n.localize(`${I18N}.LightOnDemand.Button`));
  button.innerHTML = '<i class="fa-solid fa-fire" inert></i>';

  const palette = document.createElement("div");
  palette.className = "palette";
  palette.classList.toggle("active", open);
  palette.dataset.palette = PALETTE;
  for (const id of available) {
    const entry = document.createElement("button");
    entry.type = "button";
    entry.textContent = lightLabel(id);
    entry.ariaPressed = `${active.includes(id)}`;
    entry.addEventListener("click", async event => {
      event.stopPropagation();
      try {
        await toggleLight(token, id);
        if (app.rendered) app.render();
      } catch (err) {
        console.error(`${MODULE_ID} |`, err);
        ui.notifications.error(game.i18n.localize(`${I18N}.LightOnDemand.Failed`));
      }
    });
    palette.append(entry);
  }
  wrapper.append(button, palette);
  element.querySelector("div.right")?.append(wrapper);
}

export function registerLightOnDemandUI() {
  Hooks.on("renderTokenHUD", onRenderHUD);
}
