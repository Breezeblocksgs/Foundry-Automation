import { MODULE_ID, I18N } from "../constants.mjs";
import { COMMANDS } from "../commands/catalogue.mjs";
import { insertAtCaret, setEditor, trackEditor, trackTextFields } from "../commands/insert.mjs";

const APP_ID = `${MODULE_ID}-commands`;
const ACTION = "textCommands";
const L = key => game.i18n.localize(`${I18N}.Commands.${key}`);
const esc = value => foundry.utils.escapeHTML(value);

/** Lowercase without accents, so "salvaguarda magica" finds "mágica". */
export const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** True if every word of the query is somewhere in the (normalized) text. */
export const matchesSearch = (text, query) => normalize(query).split(/\s+/).every(word => text.includes(word));

/** Does a key press match one of the bindings? Combinations that type a character never match. */
export function matchesBinding(key, event, bindings) {
  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) return false;
  const pressed = { CONTROL: event.ctrlKey || event.metaKey, ALT: event.altKey, SHIFT: event.shiftKey };
  return bindings.some(binding => {
    const modifiers = (binding.modifiers ?? []).map(m => m.toUpperCase());
    return binding.key === key && Object.entries(pressed).every(([m, down]) => modifiers.includes(m) === down);
  });
}

/**
 * Foundry ignores keybindings while a text field has focus. This also runs `toggle` there.
 * It returns false when it did nothing, and then the key keeps its usual effect.
 */
export function bindInTextFields(action, toggle) {
  window.addEventListener("keydown", event => {
    if (event.repeat || event.isComposing || !event.key || !game.keyboard?.hasFocus) return;
    const { key } = foundry.helpers.interaction.KeyboardManager.getKeyboardEventContext(event);
    if (!matchesBinding(key, event, game.keybindings.get(MODULE_ID, action)) || !toggle()) return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
}

function renderCommand({ id, code, example }) {
  const name = L(`List.${id}.Name`);
  const hint = L(`List.${id}.Hint`);
  return `
    <details data-search="${esc(normalize(`${name} ${code} ${hint}`))}">
      <summary>
        <i class="fa-solid fa-chevron-right" inert></i>
        <button type="button" data-action="insert" data-code="${esc(code)}" title="${esc(code)}">
          <span>${esc(name)}</span><code>${esc(code)}</code>
        </button>
      </summary>
      <p>${esc(hint)}</p>
      <p><strong>${esc(L("Example"))}:</strong> <code>${esc(example)}</code></p>
    </details>`;
}

function createWindowClass() {
  return class CommandWindow extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: APP_ID,
      window: { title: `${I18N}.Commands.Title`, icon: "fa-solid fa-code", resizable: true },
      position: { width: 420, height: 560 },
      actions: {
        insert: (event, button) => {
          if (!insertAtCaret(button.dataset.code)) ui.notifications.warn(L("NoTarget"));
        }
      }
    };

    async _renderHTML() {
      const sections = Object.entries(COMMANDS).map(([category, commands]) => `
        <section>
          <h3>${esc(L(`Category.${category}`))}</h3>
          ${commands.map(renderCommand).join("")}
        </section>`).join("");
      return `
        <input type="search" placeholder="${esc(L("Search"))}" aria-label="${esc(L("Search"))}">
        <div class="commands">${sections}<p class="empty" hidden>${esc(L("Empty"))}</p></div>`;
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
      content.querySelector("input").addEventListener("input", event => this.#filter(content, event.target.value));
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.element.querySelector("input").focus();
    }

    #filter(content, query) {
      for (const section of content.querySelectorAll("section")) {
        const rows = [...section.querySelectorAll("details")];
        for (const row of rows) row.hidden = !matchesSearch(row.dataset.search, query);
        section.hidden = rows.every(row => row.hidden);
      }
      content.querySelector(".empty").hidden = !!content.querySelector("section:not([hidden])");
    }
  };
}

/** Call on init: keybindings can't be registered later. */
export function registerCommandWindow() {
  let CommandWindow;
  const open = () => new (CommandWindow ??= createWindowClass())().render({ force: true });
  const toggle = () => {
    const app = foundry.applications.instances.get(APP_ID);
    if (app) app.close();
    else open();
    return true;
  };

  game.keybindings.register(MODULE_ID, ACTION, {
    name: `${I18N}.Commands.Open`,
    hint: `${I18N}.Commands.KeyHint`,
    editable: [{ key: "F8" }],
    onDown: toggle
  });
  bindInTextFields(ACTION, toggle);

  trackTextFields();
  Hooks.on("createProseMirrorEditor", trackEditor);
  Hooks.on("getProseMirrorMenuItems", (menu, items) => items.push({
    action: APP_ID,
    title: `${I18N}.Commands.Open`,
    icon: '<i class="fa-solid fa-code fa-fw"></i>',
    scope: menu.constructor._MENU_ITEM_SCOPES.TEXT,
    cmd: () => {
      setEditor(menu.view);
      open();
    }
  }));
}
