import { MODULE_ID, I18N } from "../constants.mjs";
import { createSaver, locate, mergeRemote, normalizeNotes, removeItem } from "./notebook.mjs";

const L = (key, data) => data ? game.i18n.format(`${I18N}.Notes.${key}`, data) : game.i18n.localize(`${I18N}.Notes.${key}`);
const template = name => `modules/${MODULE_ID}/templates/notes/${name}.hbs`;
const createItem = type => ({ id: foundry.utils.randomID(), name: type === "tab" ? L("NewTab") : L("NewPage") });

/** `read` returns the saved notes and `write` saves them. */
export function createNotesClass() {
  const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

  return class NotesWindow extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: `${MODULE_ID}-notes`,
      window: { title: `${I18N}.Notes.Title`, icon: "fa-solid fa-note-sticky", resizable: true },
      position: { width: 720, height: 560 },
      actions: {
        openTab: NotesWindow.#openTab,
        addTab: NotesWindow.#addTab,
        renameTab: NotesWindow.#renameTab,
        deleteTab: NotesWindow.#deleteTab,
        openPage: NotesWindow.#openPage,
        addPage: NotesWindow.#addPage,
        deletePage: NotesWindow.#deletePage,
        toggleEdit: NotesWindow.#toggleEdit
      }
    };

    static PARTS = {
      tabs: { template: template("tabs") },
      pages: { template: template("pages"), scrollable: [""] },
      page: { template: template("page") }
    };

    #notes;
    #tab;
    #page;
    #editing = true;
    /** The rich text editor of the open page, while editing. */
    #editor = null;
    #saver;
    #onUnload = () => this.#saver.flush();

    constructor({ read, write, ...options }) {
      super(options);
      this.read = read;
      this.#notes = normalizeNotes(read(), createItem);
      this.#select();
      this.#saver = createSaver({
        collect: () => this.#collect(),
        write: () => write(this.#notes),
        onError: error => {
          console.error(`${MODULE_ID} | notes not saved`, error);
          ui.notifications.error(L("SaveFailed"));
        }
      });
    }

    /* Data */

    #select(target) {
      ({ tab: this.#tab, page: this.#page } = locate(this.#notes, target));
    }

    /** Copies unsaved text from the editor to the notes. Until the next render, the editor can still be of another page. */
    #collect() {
      if (this.#saver.pending && this.#editor?.dataset.page === this.#page.id) this.#page.text = this.#editor.value;
    }

    /** Runs a change of tabs or pages, saves it and shows the result. */
    #change(change) {
      this.#collect();
      change();
      this.#saver.schedule();
      this.#saver.flush();
      return this.render();
    }

    /** The saved notes changed: either our own save coming back, or this user writing in another browser. */
    receive() {
      this.#collect();
      const before = JSON.stringify(this.#notes);
      const { id: tab } = this.#tab;
      const { id: page, text } = this.#page;
      const remote = normalizeNotes(this.read(), createItem);
      const notes = mergeRemote(remote, this.#saver.pending ? this.#page : null);
      if (JSON.stringify(notes) === before) return;
      this.#notes = notes;
      this.#select({ tab, page });
      if (!this.rendered) return;
      // The editor is only replaced when its text is, so the caret isn't lost for nothing.
      const same = this.#page.id === page && this.#page.text === text;
      this.render(same ? { parts: ["tabs", "pages"] } : {});
    }

    /* Rendering */

    async _prepareContext(options) {
      const mark = active => ({ id, name }) => ({ id, name: name || L("Untitled"), active: id === active.id });
      return {
        ...await super._prepareContext(options),
        tabs: this.#notes.tabs.map(mark(this.#tab)),
        pages: this.#tab.pages.map(mark(this.#page)),
        page: this.#page,
        editing: this.#editing
      };
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      if (!options.parts.includes("page")) return;
      const part = this.element.querySelector(".notes-page");
      part.querySelector("input").addEventListener("input", event => {
        this.#page.name = event.target.value;
        this.element.querySelector(".notes-pages [aria-current] span").textContent = event.target.value || L("Untitled");
        this.#saver.schedule();
      });
      const body = part.querySelector(".notes-body");
      this.#editor = null;
      if (this.#editing) body.replaceWith(this.#editor = this.#createEditor());
      else body.innerHTML = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        foundry.utils.cleanHTML(this.#page.text), { secrets: true, rollData: game.user.character?.getRollData() ?? {} });
    }

    #createEditor() {
      const editor = foundry.applications.elements.HTMLProseMirrorElement.create({ name: "text", value: this.#page.text });
      editor.classList.add("notes-body");
      editor.dataset.page = this.#page.id;
      editor.addEventListener("plugins", ({ plugins }) => {
        plugins.foundryAutomationNotes = new ProseMirror.Plugin({
          view: () => ({
            update: (view, previous) => {
              if (!previous.doc.eq(view.state.doc)) this.#saver.schedule();
            }
          })
        });
      });
      // The HTML source view has its own text field, and the toolbar its own save button.
      editor.addEventListener("input", () => this.#saver.schedule());
      editor.addEventListener("save", () => {
        if (this.#editor === editor) this.#saver.flush();
      });
      return editor;
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      window.addEventListener("beforeunload", this.#onUnload);
    }

    async _preClose(options) {
      await super._preClose(options);
      this.#saver.flush(); // not awaited, so a slow server doesn't hold the window open
      this.#editor = null;
      window.removeEventListener("beforeunload", this.#onUnload);
    }

    /* Actions */

    #show(target) {
      this.#saver.flush();
      this.#select(target);
      return this.render();
    }

    async #askName(title, value) {
      const input = foundry.applications.fields.createTextInput({ name: "name", value, autofocus: true });
      input.ariaLabel = L("Name");
      input.maxLength = 60;
      const name = await DialogV2.prompt({
        window: { title },
        content: input.outerHTML,
        ok: { callback: (event, button) => button.form.elements.name.value.trim() },
        rejectClose: false
      });
      return name || null;
    }

    #confirm(title, content) {
      return DialogV2.confirm({
        window: { title }, content: `<p>${foundry.utils.escapeHTML(content)}</p>`, rejectClose: false
      });
    }

    static #openTab(_event, button) {
      if (button.dataset.id !== this.#tab.id) this.#show({ tab: button.dataset.id });
    }

    static #openPage(_event, button) {
      if (button.dataset.id !== this.#page.id) this.#show({ tab: this.#tab.id, page: button.dataset.id });
    }

    static async #addTab() {
      const name = await this.#askName(L("AddTab"), "");
      if (!name) return;
      this.#change(() => {
        const tab = { ...createItem("tab"), name, pages: [{ ...createItem("page"), text: "" }] };
        this.#notes.tabs.push(tab);
        this.#select({ tab: tab.id });
        this.#editing = true;
      });
    }

    static async #renameTab() {
      const { id } = this.#tab;
      const name = await this.#askName(L("RenameTab"), this.#tab.name);
      const tab = this.#notes.tabs.find(t => t.id === id);
      if (name && tab) this.#change(() => { tab.name = name; });
    }

    static async #deleteTab() {
      const { id, name, pages } = this.#tab;
      if (!await this.#confirm(L("DeleteTab"), L("DeleteTabConfirm", { name, count: pages.length }))) return;
      this.#change(() => {
        const next = removeItem(this.#notes.tabs, id);
        this.#notes = normalizeNotes(this.#notes, createItem);
        this.#select(this.#tab.id === id ? { tab: next?.id } : { tab: this.#tab.id, page: this.#page.id });
      });
    }

    static async #addPage() {
      await this.#change(() => {
        const page = { ...createItem("page"), text: "" };
        this.#tab.pages.push(page);
        this.#page = page;
        this.#editing = true;
      });
      this.element?.querySelector(".notes-page input")?.select();
    }

    static async #deletePage() {
      const tab = this.#tab.id;
      const { id, name } = this.#page;
      if (!await this.#confirm(L("DeletePage"), L("DeletePageConfirm", { name: name || L("Untitled") }))) return;
      this.#change(() => {
        const owner = this.#notes.tabs.find(t => t.id === tab);
        const next = owner && removeItem(owner.pages, id);
        this.#notes = normalizeNotes(this.#notes, createItem);
        this.#select({ tab: this.#tab.id, page: this.#page.id === id ? next?.id : this.#page.id });
      });
    }

    static #toggleEdit() {
      this.#saver.flush();
      this.#editing = !this.#editing;
      this.render({ parts: ["page"] });
    }
  };
}
