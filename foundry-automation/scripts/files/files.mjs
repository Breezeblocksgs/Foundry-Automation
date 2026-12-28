import { MODULE_ID, I18N } from "../constants.mjs";
import { createHelperClient } from "./helper-client.mjs";
import { createFileWindowClass } from "./file-window.mjs";

const APP_ID = `${MODULE_ID}-files`;
const KEY_SETTING = "filesHelperKey";

async function read(path) {
  const response = await fetch(foundry.utils.getRoute(path), { cache: "no-store" }).catch(() => null);
  return response?.ok ? response.json().catch(() => null) : null;
}

/** Call on init: keybindings and settings can't be registered later. */
export function registerFiles() {
  game.settings.register(MODULE_ID, KEY_SETTING, { scope: "client", config: false, type: String, default: "" });
  const helper = createHelperClient({
    getKey: () => game.settings.get(MODULE_ID, KEY_SETTING),
    upload: (folder, file) => CONFIG.ux.FilePicker.upload("data", folder, file, {}, { notify: false }),
    read
  });
  helper.setKey = key => game.settings.set(MODULE_ID, KEY_SETTING, key.trim());

  let FileWindow;
  const open = () => {
    if (!game.user.can("FILES_BROWSE")) return;
    const app = foundry.applications.instances.get(APP_ID);
    if (app) app.bringToFront();
    else new FileWindow({ id: APP_ID, manager: true }).render({ force: true });
  };

  // On setup, so a module or a hosting service that replaced the picker on init is seen and stays in charge.
  Hooks.once("setup", () => {
    const { FilePicker } = foundry.applications.apps;
    FileWindow = createFileWindowClass(FilePicker, helper);
    if (CONFIG.ux.FilePicker === FilePicker) CONFIG.ux.FilePicker = FileWindow;
    else console.log(`${MODULE_ID} | another file picker is in use, so ours only opens as a manager`);
  });

  game.keybindings.register(MODULE_ID, "openFiles", {
    name: `${I18N}.Files.Open`,
    editable: [{ key: "F9", modifiers: ["Shift"] }],
    onDown: () => {
      const app = foundry.applications.instances.get(APP_ID);
      if (app) app.close();
      else open();
      return true;
    }
  });

  Hooks.on("renderSettings", (_app, element) => {
    const section = element.querySelector("section.settings");
    if (!section || section.querySelector(`.${APP_ID}`) || !game.user.can("FILES_BROWSE")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = APP_ID;
    const icon = document.createElement("i");
    icon.className = "fa-solid fa-folder-open";
    icon.inert = true;
    button.append(icon, ` ${game.i18n.localize(`${I18N}.Files.Title`)}`);
    button.addEventListener("click", open);
    section.append(button);
  });
}
