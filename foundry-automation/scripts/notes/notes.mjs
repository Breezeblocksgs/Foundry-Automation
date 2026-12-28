import { MODULE_ID, I18N } from "../constants.mjs";
import { bindInTextFields } from "../ui/command-window.mjs";
import { createNotesClass } from "./notes-window.mjs";

const ACTION = "toggleNotes";
const DATA = "notes";

let app = null; // kept after closing, so it reopens in the same place, on the same page

const canUse = () => game.user.isGM || game.settings.get(MODULE_ID, "playerNotes");

/** onChange of "Players have notes": closes the window of players who just lost it. */
export function syncNotesAccess() {
  if (!canUse()) app?.close();
}

function toggleNotes() {
  if (!game.ready || !canUse()) return false;
  if (app?.rendered) app.close();
  else {
    app ??= new (createNotesClass())({
      read: () => game.settings.get(MODULE_ID, DATA),
      write: notes => game.settings.set(MODULE_ID, DATA, notes)
    });
    app.render({ force: true });
  }
  return true;
}

/** Call on init: keybindings and settings can't be registered later. */
export function registerNotes() {
  // User scope: saved on the server for this user. Foundry shows it to nobody else, but it isn't encrypted.
  game.settings.register(MODULE_ID, DATA, {
    scope: "user",
    config: false,
    type: Object,
    default: {},
    onChange: (_value, _options, userId) => {
      if (userId === game.userId) app?.receive();
    }
  });
  game.keybindings.register(MODULE_ID, ACTION, {
    name: `${I18N}.Notes.Toggle`,
    hint: `${I18N}.Notes.KeyHint`,
    editable: [{ key: "F9" }],
    onDown: toggleNotes
  });
  bindInTextFields(ACTION, toggleNotes);
}
