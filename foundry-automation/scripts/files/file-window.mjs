import { MODULE_ID, I18N } from "../constants.mjs";
import { folderCache, thumbnails } from "./cache.mjs";
import { CHANNEL, HelperError } from "./helper-client.mjs";
import {
  baseName, decode, filterEntries, joinPath, parentOf, rangeKeys, resolveConflicts, runPool, sortEntries, splitName, trimPath, visibleRange
} from "./listing.mjs";
import { applyChanges, countByType, findAllChanges } from "./references.mjs";
import { readDropped, toUpload } from "./upload.mjs";

const L = (key, data) => (data ? game.i18n.format(`${I18N}.Files.${key}`, data) : game.i18n.localize(`${I18N}.Files.${key}`));
const esc = text => foundry.utils.escapeHTML(String(text));

const DRAG_TYPE = "application/x-foundry-automation-files";
/** Results from several folders also show the folder, which needs one more line. */
const GRID = { rowHeight: 132, withFolder: 152, width: 128 };
const LIST = { rowHeight: 34, withFolder: 34, width: Infinity };
const MAX_RECENT = 6;
const FORBIDDEN_NAME = /[\\/:*?"<>|#%\0-\x1f]|^\.|[. ]$/;

const KIND_ICONS = {
  dir: "fa-solid fa-folder", image: "fa-solid fa-file-image", video: "fa-solid fa-file-video", audio: "fa-solid fa-file-audio",
  text: "fa-solid fa-file-lines", other: "fa-solid fa-file"
};
const KINDS = Object.keys(KIND_ICONS).slice(1);

function kindOf(ext) {
  if (ext in CONST.IMAGE_FILE_EXTENSIONS) return "image";
  if (ext in CONST.VIDEO_FILE_EXTENSIONS) return "video";
  if (ext in CONST.AUDIO_FILE_EXTENSIONS) return "audio";
  if (ext in CONST.TEXT_FILE_EXTENSIONS) return "text";
  return "other";
}

function toEntry(type, path) {
  const name = decode(baseName(path));
  const ext = type === "file" ? splitName(name)[1].slice(1).toLowerCase() : "";
  return { key: `${type}:${path}`, type, path, name, ext, kind: type === "dir" ? "dir" : kindOf(ext) };
}

function toEntries(result) {
  const hidden = new Set(result.privateDirs);
  return [
    ...result.dirs.filter(path => trimPath(path) !== CHANNEL).map(path => ({ ...toEntry("dir", path), private: result.private || hidden.has(path) })),
    ...result.files.map(path => toEntry("file", path))
  ];
}

function element(tag, className, properties = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  const { dataset, ...rest } = properties;
  Object.assign(node, rest);
  if (dataset) Object.assign(node.dataset, dataset);
  return node;
}

const icon = className => element("i", className, { inert: true });

function actionButton(action, iconClass, label, dataset = {}) {
  const button = element("button", "", { type: "button", dataset: { action, ...dataset } });
  button.append(icon(iconClass), ` ${label}`);
  return button;
}

/** What is being dragged, because the browser hides the data until it is dropped. */
let dragged = null;
/** Shared by every window of this session. */
const recent = [];
let helperState = null;
const preferences = { view: "grid", sort: "name" };

/**
 * Our window, on top of Foundry's picker so everything that opens a picker gets it.
 * @param {typeof foundry.applications.apps.FilePicker} Base
 * @param {ReturnType<import("./helper-client.mjs").createHelperClient> & {setKey: Function}} helper
 */
export function createFileWindowClass(Base, helper) {
  return class FileWindow extends Base {
    static DEFAULT_OPTIONS = {
      classes: ["foundry-automation-files"],
      window: { resizable: true },
      position: { width: Math.min(1000, window.innerWidth - 40), height: Math.min(680, window.innerHeight - 40) },
      actions: {
        filesBack() { this._goHistory(-1); },
        filesForward() { this._goHistory(1); },
        filesUp() { this._goUp(); },
        filesEditPath() { this._editPath(); },
        filesFavorite() { return this._toggleFavorite(this.activeSource, trimPath(this.target)); },
        filesPrivacy() { return this._togglePrivacy(); },
        filesUpload() { this.element.querySelector(".files-input").click(); },
        filesView(_event, button) { this._setView(button.dataset.view); },
        filesRefresh() { return this._refresh(); },
        filesGo(_event, button) { return this._go(button.dataset.source, button.dataset.path, button.dataset.bucket); },
        filesExpand(_event, button) { return this._toggleExpanded(button.dataset.source, button.dataset.path); },
        filesMove() { return this._chooseMove(); },
        filesCopy() { return this._chooseCopy(); },
        filesRename() { return this._rename(); },
        filesTrash() { return this._trash(); },
        filesShowTrash() { return this._showTrash(); },
        filesRestore() { return this._restore(); },
        filesEmptyTrash() { return this._emptyTrash(); },
        filesSetup() { return this._setupHelper(); },
        filesUses() { return this._showUses(); },
        filesCopyPath() { this._copyPath(); },
        filesOpenImage() { this._open(this._selection[0]); },
        filesOpenDocument: async (_event, button) => (await fromUuid(button.dataset.uuid))?.sheet?.render({ force: true })
      }
    };

    static PARTS = { files: { template: `modules/${MODULE_ID}/templates/file-window.hbs` } };

    /** Everything goes through here, other modules included, so the cache always hears about changes. */
    static async browse(source, target, { cached, ...options } = {}) {
      if (!cached) return super.browse(source, target, options);
      const path = trimPath(target);
      let result = cached.refresh ? null : folderCache.get(source, options.bucket, path, options.type);
      cached.hit = !!result;
      if (!result) {
        result = await super.browse(source, target, options);
        folderCache.set(source, options.bucket, path, options.type, result);
      }
      return { ...result };
    }

    static async upload(source, path, file, body, options) {
      const response = await super.upload(source, path, file, body, options);
      if (source && !path?.startsWith(CHANNEL)) {
        folderCache.forget(source, trimPath(path));
        if (response?.path) await thumbnails.forget([response.path]);
      }
      return response;
    }

    static async createDirectory(source, target, options) {
      const result = await super.createDirectory(source, target, options);
      folderCache.forget(source, parentOf(trimPath(target)));
      return result;
    }

    entries = [];
    view = [];
    selected = new Set();
    anchor = null;
    active = null;
    history = [];
    historyIndex = -1;
    expanded = new Set(["data:"]);
    /** Entries of the trash while it is shown. */
    trash = null;
    /** What a search in subfolders found so far. */
    deep = null;

    get title() {
      return this.options.manager ? L("Title") : super.title;
    }

    get _isFolderPicker() {
      return this.type === "folder";
    }

    get _selection() {
      return this.view.filter(entry => this.selected.has(entry.key));
    }

    /** Can the helper work on what is shown? */
    get _canManage() {
      return game.user.isGM && helperState === "ready" && this.activeSource === "data" && !this.trash;
    }

    /** Foundry's own upload rule, for a folder other than the open one. */
    _canUploadTo(source, path) {
      return Object.create(this, { activeSource: { value: source }, source: { value: { target: path } } }).canUpload;
    }

    /* ---------------------------------------- Folders ---------------------------------------- */

    async browse(target = this.target, { refresh = false, render = true, history = true, ...options } = {}) {
      const cached = { refresh };
      this._stopSearch();
      this.trash = null;
      await super.browse(target, { ...options, cached, render: false });
      if (!this.result) return this; // not allowed to browse
      this._readResult(history);
      if (cached.hit) this._revalidate();
      if (!render) return this;
      if (!this.rendered) return this.render({ force: true });
      this._showFolder();
      return this;
    }

    _browseOptions(cached = {}) {
      return { type: this.type, extensions: this.extensions, wildcard: false, bucket: this.source.bucket, cached };
    }

    _readResult(history) {
      this.entries = toEntries(this.result);
      const place = { source: this.activeSource, bucket: this.source.bucket, path: trimPath(this.target) };
      const same = other => other && other.source === place.source && other.bucket === place.bucket && other.path === place.path;
      if (history && !same(this.history[this.historyIndex])) {
        this.history.splice(++this.historyIndex, Infinity, place);
      }
      if (!place.path) return;
      const known = recent.findIndex(same);
      if (known >= 0) recent.splice(known, 1);
      recent.unshift(place);
      recent.length = Math.min(recent.length, MAX_RECENT);
    }

    /** The folder came from the cache: look for changes made elsewhere while it is already on screen. */
    async _revalidate() {
      const { activeSource, target, result } = this;
      const fresh = await this.constructor.browse(activeSource, target, this._browseOptions({ refresh: true })).catch(() => null);
      if (!fresh || this.result !== result || foundry.utils.equals(fresh, result)) return;
      this.result = fresh;
      this.entries = toEntries(fresh);
      if (this.rendered) this._applyView();
    }

    async _go(source, path, bucket) {
      this.activeSource = source;
      if (bucket) this.source.bucket = bucket;
      await this.browse(path);
      this._list?.focus();
    }

    async _goHistory(step) {
      const place = this.history[this.historyIndex + step];
      if (!place) return;
      this.historyIndex += step;
      this.activeSource = place.source;
      if (place.bucket) this.source.bucket = place.bucket;
      await this.browse(place.path, { history: false });
    }

    async _goUp() {
      if (this.trash) return this.browse();
      const path = trimPath(this.target);
      if (!path) return;
      await this.browse(parentOf(path));
      this._select(this.view.find(entry => trimPath(entry.path) === path)?.key);
    }

    async _refresh() {
      if (this.trash) return this._showTrash();
      await thumbnails.forget(this.entries.filter(entry => entry.kind === "image").map(entry => entry.path));
      folderCache.forget(this.activeSource, trimPath(this.target));
      await this.browse(this.target, { refresh: true });
    }

    /* ---------------------------------------- Rendering ---------------------------------------- */

    async _prepareContext() {
      const folder = this._isFolderPicker;
      return {
        isGM: game.user.isGM,
        hasS3: "s3" in this.sources,
        canSelect: !this.options.manager && !this.options.tileSize,
        isFolder: folder,
        selected: folder ? this.target : this.request,
        selectLabel: folder ? "FILES.SelectFolder" : "FILES.SelectFile",
        tileSize: this.options.tileSize ? (this.constructor.LAST_TILE_SIZE || canvas.dimensions?.size || 100) : null,
        kinds: [{ value: "", label: `${I18N}.Files.Kind.all` }, ...KINDS.map(value => ({ value, label: `${I18N}.Files.Kind.${value}` }))],
        sorts: ["name", "name-desc", "type"].map(value => ({ value, label: `${I18N}.Files.SortBy.${value}`, selected: value === preferences.sort }))
      };
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      const root = this.element;
      const find = selector => root.querySelector(selector);
      this._list = find(".files-list");
      this._rows = find(".files-rows");
      this._searchInput = find(".files-search");
      this._deepInput = find(".files-deep input");

      this._searchInput.addEventListener("input", () => {
        this._list.scrollTop = 0;
        const query = this._searchInput.value.trim();
        if (!query) this._stopSearch();
        if (query && this._deepInput.checked && !this.deep) this._searchSubfolders();
        else this._applyView();
      });
      this._searchInput.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== "ArrowDown") return;
        event.preventDefault(); // Enter would submit the picker
        this._list.focus();
        if (!this.selected.size) this._select(this.view[0]?.key);
      });
      this._deepInput.addEventListener("change", () => {
        if (this._deepInput.checked && this._searchInput.value.trim()) this._searchSubfolders();
        else {
          this._stopSearch({ keepQuery: true });
          this._applyView();
        }
      });
      find(".files-kind").addEventListener("change", () => this._applyView());
      find(".files-sort").addEventListener("change", event => {
        preferences.sort = event.target.value;
        this._applyView();
      });
      const target = root.elements.target;
      target.addEventListener("keydown", event => {
        if (event.key === "Escape") event.stopPropagation();
        if (event.key === "Enter" || event.key === "Escape") this._editPath(false);
      });
      target.addEventListener("blur", () => this._editPath(false));
      find(".files-input").addEventListener("change", async event => {
        const files = [...event.target.files].map(file => toUpload(file));
        event.target.value = "";
        await this._upload(files, trimPath(this.target));
      });

      this._list.addEventListener("scroll", () => this._drawRows(), { passive: true });
      this._list.addEventListener("click", event => this._onClick(event));
      this._list.addEventListener("dblclick", event => this._open(this._entryAt(event)));
      this._list.addEventListener("keydown", event => this._onKeyDown(event));
      for (const [type, handler] of Object.entries({
        dragstart: "_onDragStart", dragover: "_onDragOver", dragleave: "_onDragLeave", drop: "_onDropFiles", dragend: "_onDragEnd"
      })) root.addEventListener(type, event => this[handler](event));
      this._createMenu();

      this._resizer?.disconnect();
      this._resizer = new ResizeObserver(() => requestAnimationFrame(() => this._drawRows(true)));
      this._resizer.observe(this._list);

      this._setView(preferences.view);
      this._showFolder();
      this._select(this.entries.find(entry => entry.type === "file" && decode(entry.path) === decode(this.request))?.key);
      this._list.focus();
      if (game.user.isGM && helperState === null) this._checkHelper();
    }

    _tearDown(options) {
      super._tearDown(options);
      this._resizer?.disconnect();
      this._stopSearch();
    }

    /** Draws everything that depends on which folder is open. */
    _showFolder() {
      const { elements } = this.element;
      this.selected.clear();
      this.anchor = this.active = null;
      this._searchInput.value = "";
      this._list.scrollTop = 0;
      elements.target.value = decode(this.target);
      if (elements.bucket) {
        elements.bucket.hidden = this.activeSource !== "s3";
        elements.bucket.replaceChildren(...(this.sources.s3.buckets ?? []).map(name => new Option(name, name, false, name === this.sources.s3.bucket)));
      }
      if (this._isFolderPicker && elements.file) elements.file.value = this.target;
      this._drawCrumbs();
      this._drawPlaces();
      this._applyView();
      this._expandTo(this.activeSource, trimPath(this.target));
    }

    _applyView() {
      const kind = this.element.querySelector(".files-kind").value;
      const [by, order] = preferences.sort.split("-");
      const entries = this.trash ?? this.deep ?? this.entries;
      this.view = sortEntries(filterEntries(entries, { query: this._searchInput.value, kind }), { by, descending: order === "desc" });
      const shown = new Set(this.view.map(entry => entry.key));
      for (const key of this.selected) if (!shown.has(key)) this.selected.delete(key);
      if (!shown.has(this.active)) this.active = null;

      const empty = this.element.querySelector(".files-empty");
      empty.hidden = this.view.length > 0;
      if (!this.view.length) {
        const filtered = entries.length > 0;
        empty.textContent = this._searching ? "" : L(this.trash && !filtered ? "EmptyTrashHint" : filtered || this.deep ? "NoMatch" : this.canUpload ? "EmptyUpload" : "Empty");
      }
      this._drawRows(true);
      this._drawTools();
      this._onSelectionChange();
    }

    _layout() {
      const { rowHeight, withFolder, width } = preferences.view === "grid" ? GRID : LIST;
      return { rowHeight: this.deep || this.trash ? withFolder : rowHeight, columns: Math.max(1, Math.floor(this._list.clientWidth / width)) };
    }

    /** Only what is on screen exists in the page, so a folder with thousands of files opens at once. */
    _drawRows(force = false) {
      if (!this._list?.isConnected) return;
      const { rowHeight, columns } = this._layout();
      const range = visibleRange({ scrollTop: this._list.scrollTop, height: this._list.clientHeight, rowHeight, columns, count: this.view.length });
      if (!force && this._drawn?.start === range.start && this._drawn.end === range.end) return;
      this._drawn = range;
      this._rows.parentElement.style.height = `${range.total}px`;
      this._rows.style.transform = `translateY(${range.top}px)`;
      this._rows.style.setProperty("--files-columns", columns);
      this._rows.style.setProperty("--files-row", `${rowHeight}px`);
      this._rows.replaceChildren(...this.view.slice(range.start, range.end).map((entry, i) => this._createRow(entry, range.start + i)));
      this._markSelection();
    }

    _createRow(entry, index) {
      const row = element("div", `files-entry files-${entry.kind}`, { id: `${this.id}-entry-${index}`, role: "option", draggable: !entry.trashed, dataset: { key: entry.key, tooltipText: entry.name } });
      row.ariaSetSize = this.view.length;
      row.ariaPosInSet = index + 1;
      if (entry.type === "dir" && !entry.trashed) row.dataset.drop = entry.path;
      const thumb = element("span", "files-thumb");
      if (entry.kind === "image") {
        const img = element("img", "", { alt: "", draggable: false });
        const ready = thumbnails.peek(entry.path);
        if (ready) img.src = ready;
        else thumbnails.get(entry.path, () => img.isConnected).then(src => { if (src) img.src = src; });
        img.addEventListener("error", () => img.replaceWith(icon(KIND_ICONS.image)), { once: true });
        thumb.append(img);
      } else thumb.append(icon(KIND_ICONS[entry.kind]));
      if (entry.private) thumb.append(icon("fa-solid fa-mask files-private"));
      row.append(thumb, element("span", "files-name", { textContent: entry.name }));
      const where = entry.trashed ? entry.original : this.deep && decode(parentOf(entry.path));
      if (where) row.append(element("span", "files-where", { textContent: where }));
      return row;
    }

    _drawCrumbs() {
      const nav = this.element.querySelector(".files-crumbs");
      if (this.trash) {
        nav.replaceChildren(element("span", "", { textContent: L("Trash") }));
        return;
      }
      const parts = trimPath(this.target).split("/").filter(Boolean);
      const places = [{ name: game.i18n.localize(`FILES.TABS.${this.activeSource}`), path: "" },
        ...parts.map((part, i) => ({ name: decode(part), path: parts.slice(0, i + 1).join("/") }))];
      nav.replaceChildren(...places.flatMap(({ name, path }, i) => {
        const button = element("button", "", { type: "button", textContent: name, dataset: { action: "filesGo", source: this.activeSource, path } });
        if (this.activeSource === "data") button.dataset.drop = path;
        if (i === places.length - 1) button.ariaCurrent = "page";
        return i ? [icon("fa-solid fa-chevron-right"), button] : [button];
      }));
      nav.scrollLeft = nav.scrollWidth;
    }

    _editPath(editing = true) {
      const { target } = this.element.elements;
      if (target.hidden !== editing) return;
      target.hidden = !editing;
      this.element.querySelector(".files-crumbs").hidden = editing;
      if (editing) {
        target.value = decode(this.target);
        target.focus();
        target.select();
      }
    }

    /* ---------------------------------------- Places ---------------------------------------- */

    _drawPlaces() {
      const nav = this.element.querySelector(".files-places");
      const scroll = nav.scrollTop;
      const here = trimPath(this.target);
      const link = ({ source, path, bucket, label, iconClass }) => {
        const button = actionButton("filesGo", iconClass, label, { source, path });
        if (bucket) button.dataset.bucket = bucket;
        if (source === "data") button.dataset.drop = path;
        if (!this.trash && source === this.activeSource && path === here && (!bucket || bucket === this.source.bucket)) button.ariaCurrent = "page";
        return button;
      };
      const section = (title, links) => {
        if (!links.length) return [];
        const list = element("ul");
        list.append(...links.map(node => {
          const item = element("li");
          item.append(node);
          return item;
        }));
        return [element("h4", "", { textContent: title }), list];
      };
      const branch = (source, path, label, iconClass) => {
        const item = element("li");
        const row = element("div", "files-branch");
        const key = `${source}:${path}`;
        const open = this.expanded.has(key);
        const children = folderCache.get(source, undefined, path, "folder")?.dirs.filter(dir => trimPath(dir) !== CHANNEL);
        const toggle = element("button", `icon fa-solid fa-chevron-${open ? "down" : "right"}`, {
          type: "button", ariaExpanded: `${open}`, ariaLabel: L("Expand", { name: label }), dataset: { action: "filesExpand", source, path }
        });
        if (children && !children.length) toggle.style.visibility = "hidden";
        row.append(toggle, link({ source, path, label, iconClass }));
        item.append(row);
        if (open && children?.length) {
          const list = element("ul");
          list.append(...children.map(dir => ({ dir, name: decode(baseName(dir)) }))
            .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang, { numeric: true }))
            .map(({ dir, name }) => branch(source, trimPath(dir), name, "fa-solid fa-folder")));
          item.append(list);
        }
        return item;
      };

      const tree = element("ul");
      for (const source of ["data", "public"]) {
        if (source in this.sources) tree.append(branch(source, "", game.i18n.localize(`FILES.TABS.${source}`), source === "data" ? "fa-solid fa-database" : "fa-solid fa-server"));
      }
      if ("s3" in this.sources) {
        const item = element("li");
        item.append(link({ source: "s3", path: "", label: game.i18n.localize("FILES.TABS.s3"), iconClass: "fa-solid fa-cloud" }));
        tree.append(item);
      }
      nav.replaceChildren(
        ...section(game.i18n.localize("FILES.FavoritesLabel"), Object.values(this.favorites).filter(({ source }) => source in this.sources)
          .map(({ source, path, label }) => link({ source, path: trimPath(path), label: decode(label), iconClass: "fa-solid fa-star" }))),
        ...section(L("Recent"), recent.map(place => link({ ...place, label: decode(baseName(place.path)), iconClass: "fa-solid fa-clock-rotate-left" }))),
        element("h4", "", { textContent: L("Folders") }), tree
      );
      if (game.user.isGM) {
        const ready = helperState === "ready";
        const button = ready ? actionButton("filesShowTrash", "fa-solid fa-trash", L("Trash")) : actionButton("filesSetup", "fa-solid fa-plug", L("SetUp"));
        if (this.trash) button.ariaCurrent = "page";
        const item = element("ul", "files-extra");
        item.append(element("li"));
        item.firstChild.append(button);
        nav.append(item);
      }
      nav.scrollTop = scroll;
    }

    async _loadBranch(source, path) {
      await this.constructor.browse(source, path, { type: "folder", extensions: [], wildcard: false, cached: {} }).catch(() => null);
    }

    async _toggleExpanded(source, path) {
      const key = `${source}:${path}`;
      if (this.expanded.has(key)) this.expanded.delete(key);
      else {
        this.expanded.add(key);
        await this._loadBranch(source, path);
      }
      this._drawPlaces();
    }

    /** Opens the tree down to the current folder. */
    async _expandTo(source, path) {
      if (source === "s3") return;
      const parts = path.split("/");
      const above = ["", ...parts.map((_, i) => parts.slice(0, i).join("/")).slice(1)];
      for (const folder of above) this.expanded.add(`${source}:${folder}`);
      await Promise.all([...this.expanded].map(key => key.split(/:(.*)/s)).map(([from, folder]) => this._loadBranch(from, folder)));
      if (this.rendered) this._drawPlaces();
    }

    async _toggleFavorite(source, path) {
      // Same keys and paths as Foundry's own favorites, which this setting belongs to.
      const key = `${source}-${path}/`;
      const favorites = foundry.utils.deepClone(this.favorites);
      if (key in favorites) delete favorites[key];
      else favorites[key] = { source, path: `${path}/`, label: baseName(path) || "root" };
      await game.settings.set("core", "favoritePaths", favorites);
      this._drawPlaces();
      this._drawTools();
    }

    async _togglePrivacy() {
      const { activeSource, target, result } = this;
      try {
        await this.constructor.configurePath(activeSource, target, { private: !result.private, bucket: result.bucket });
      } catch (error) {
        ui.notifications.error(error.message);
        return;
      }
      folderCache.forget(activeSource, trimPath(target));
      await this.browse(target, { refresh: true });
    }

    /* ---------------------------------------- Tools and details ---------------------------------------- */

    _setView(view) {
      preferences.view = view;
      this._rows.classList.toggle("files-grid", view === "grid");
      for (const button of this.element.querySelectorAll('[data-action="filesView"]')) button.ariaPressed = `${button.dataset.view === view}`;
      this._drawRows(true);
    }

    _drawTools() {
      const button = action => this.element.querySelector(`[data-action="${action}"]`);
      const inTrash = !!this.trash;
      button("filesBack").disabled = this.historyIndex <= 0;
      button("filesForward").disabled = this.historyIndex >= this.history.length - 1;
      button("filesUp").disabled = !inTrash && !trimPath(this.target);
      const upload = button("filesUpload");
      upload.hidden = inTrash || this._isFolderPicker;
      upload.disabled = !this.canUpload;
      upload.title = this.canUpload ? "" : game.i18n.localize("FILES.CannotUpload");
      button("makeDirectory").hidden = inTrash;
      button("makeDirectory").disabled = !this.canCreateFolder;
      button("filesEmptyTrash").hidden = !inTrash;
      button("filesEmptyTrash").disabled = !this.trash?.length;
      button("filesEditPath").disabled = inTrash;
      const favorite = button("filesFavorite");
      const isFavorite = `${this.activeSource}-${trimPath(this.target)}/` in this.favorites;
      favorite.disabled = inTrash;
      favorite.classList.toggle("fa-solid", isFavorite);
      favorite.classList.toggle("fa-regular", !isFavorite);
      favorite.ariaLabel = game.i18n.localize(isFavorite ? "FILES.RemoveFavorite" : "FILES.AddFavorite");
      const privacy = button("filesPrivacy");
      if (privacy) {
        privacy.disabled = inTrash;
        privacy.ariaPressed = `${!!this.result.private}`;
      }
      this._deepInput.disabled = inTrash;
    }

    _status(text) {
      if (this.rendered) this.element.querySelector(".files-status").textContent = text;
    }

    _drawStatus() {
      if (this._busy) return;
      const count = this._selection.length;
      if (count) this._status(L("Selected", { count }));
      else if (this._searching) this._status(L("Searching", { count: this._searching.folders }));
      else this._status(L("Count", { count: this.view.length }));
    }

    _drawActions() {
      const selection = this._selection;
      const buttons = [];
      if (selection.length && this.trash) buttons.push(actionButton("filesRestore", "fa-solid fa-trash-arrow-up", L("Restore")));
      else if (selection.length) {
        if (this._canManage) {
          buttons.push(actionButton("filesMove", "fa-solid fa-folder-arrow-down", L("Move")));
          if (selection.length === 1) buttons.push(actionButton("filesRename", "fa-solid fa-pen", L("Rename")));
        }
        if (this._canCopy) buttons.push(actionButton("filesCopy", "fa-solid fa-copy", L("Copy")));
        if (this._canManage) buttons.push(actionButton("filesTrash", "fa-solid fa-trash", L("Delete")));
      }
      this.element.querySelector(".files-actions").replaceChildren(...buttons);
    }

    /** Copies are uploads, so they need no helper. */
    get _canCopy() {
      return !this.trash && !this._isFolderPicker && this.options.allowUpload !== false && game.user.can("FILES_UPLOAD")
        && this._selection.length > 0 && this._selection.every(entry => entry.type === "file");
    }

    _drawDetails() {
      const panel = this.element.querySelector(".files-details");
      const [entry, ...others] = this._selection;
      if (!entry || others.length) {
        panel.replaceChildren(element("p", "files-hint", { textContent: others.length ? L("Selected", { count: others.length + 1 }) : L("NothingSelected") }));
        return;
      }
      const facts = element("dl");
      const addFact = (label, value) => {
        if (value) facts.append(element("dt", "", { textContent: label }), element("dd", "", { textContent: value }));
      };
      const nodes = [];
      if (entry.kind === "image") {
        const button = element("button", "files-preview", { type: "button", ariaLabel: L("OpenImage"), dataset: { action: "filesOpenImage" } });
        const img = element("img", "", { alt: "", src: entry.path });
        img.addEventListener("load", () => addFact(L("Dimensions"), `${img.naturalWidth} × ${img.naturalHeight}`), { once: true });
        button.append(img);
        nodes.push(button);
      } else if (entry.kind === "audio" || entry.kind === "video") {
        nodes.push(element(entry.kind, "files-preview", { src: entry.path, controls: true, preload: "metadata" }));
      } else {
        const preview = element("div", "files-preview");
        preview.append(icon(KIND_ICONS[entry.kind]));
        nodes.push(preview);
      }
      nodes.push(element("h4", "", { textContent: entry.name }), facts);
      if (entry.trashed) {
        addFact(L("From"), entry.original);
        addFact(L("DeletedOn"), new Date(entry.date).toLocaleString(game.i18n.lang));
      } else {
        const buttons = element("div", "files-detail-actions");
        buttons.append(actionButton("filesCopyPath", "fa-solid fa-link", L("CopyPath")));
        if (game.user.isGM && this.activeSource !== "s3") buttons.append(actionButton("filesUses", "fa-solid fa-magnifying-glass", L("WhereUsed")));
        nodes.push(buttons, element("div", "files-uses"));
      }
      panel.replaceChildren(...nodes);
      if (entry.type === "file") this._readFacts(entry, addFact);
    }

    /** Foundry's listing has names only. Size and date come from the file's own headers. */
    async _readFacts(entry, addFact) {
      const response = await fetch(entry.path, { method: "HEAD" }).catch(() => null);
      if (!response?.ok) return;
      const size = Number(response.headers.get("content-length"));
      const date = Date.parse(response.headers.get("last-modified"));
      if (size) addFact(L("Size"), foundry.utils.formatFileSize(size));
      if (date) addFact(L("Changed"), new Date(date).toLocaleString(game.i18n.lang));
    }

    async _showUses() {
      const [entry] = this._selection;
      const box = this.element.querySelector(".files-uses");
      if (!entry || !box) return;
      const from = decode(trimPath(entry.path));
      const found = await findAllChanges([{ from, to: `${from}\0`, dir: entry.type === "dir" }], { packs: false });
      const list = element("ul");
      for (const { doc } of found.slice(0, 50)) {
        const item = element("li");
        const type = game.i18n.localize(doc.constructor.metadata.label);
        item.append(element("button", "", { type: "button", textContent: `${type}: ${doc.name || doc.parent?.name || doc.id}`, dataset: { action: "filesOpenDocument", uuid: doc.uuid } }));
        list.append(item);
      }
      box.replaceChildren(element("p", "", { textContent: found.length ? L("UsedBy", { count: found.length }) : L("NotUsed") }), list);
    }

    async _copyPath() {
      const paths = this._selection.map(entry => entry.path);
      if (!paths.length) return;
      await game.clipboard.copyPlainText(paths.join("\n"));
      ui.notifications.info(L("PathCopied"));
    }

    /* ---------------------------------------- Selection ---------------------------------------- */

    _entryAt(event) {
      const key = event.target.closest(".files-entry")?.dataset.key;
      return this.view.find(entry => entry.key === key);
    }

    _markSelection() {
      let activeId = "";
      for (const row of this._rows.children) {
        const { key } = row.dataset;
        row.ariaSelected = `${this.selected.has(key)}`;
        row.classList.toggle("files-active", key === this.active);
        if (key === this.active) activeId = row.id;
      }
      if (activeId) this._list.setAttribute("aria-activedescendant", activeId);
      else this._list.removeAttribute("aria-activedescendant");
    }

    _select(key, { toggle = false, range = false } = {}) {
      if (!key) return;
      if (range) this.selected = new Set(rangeKeys(this.view, this.anchor, key));
      else if (toggle) this.selected.has(key) ? this.selected.delete(key) : this.selected.add(key);
      else this.selected = new Set([key]);
      if (!range) this.anchor = key;
      this.active = key;
      this._scrollTo(key);
      this._markSelection();
      this._onSelectionChange();
    }

    _scrollTo(key) {
      const index = this.view.findIndex(entry => entry.key === key);
      const { rowHeight, columns } = this._layout();
      const top = Math.floor(index / columns) * rowHeight;
      const { scrollTop, clientHeight } = this._list;
      if (top < scrollTop) this._list.scrollTop = top;
      else if (top + rowHeight > scrollTop + clientHeight) this._list.scrollTop = top + rowHeight - clientHeight;
      this._drawRows();
    }

    _onSelectionChange() {
      const { file } = this.element.elements;
      const entry = this._selection.find(({ key }) => key === this.active) ?? this._selection[0];
      if (file && this._isFolderPicker) file.value = entry?.path ?? this.target;
      else if (file && entry?.type === "file" && !entry.trashed) file.value = entry.path;
      this._drawStatus();
      this._drawActions();
      this._drawDetails();
    }

    _open(entry) {
      if (!entry || entry.trashed) return;
      if (entry.type === "dir") this.browse(entry.path);
      else if (!this.options.manager && !this.options.tileSize) this.element.requestSubmit(this.element.querySelector(".files-select"));
      else if (entry.kind === "image") new foundry.applications.apps.ImagePopout({ src: entry.path, window: { title: entry.name } }).render({ force: true });
    }

    _onClick(event) {
      const entry = this._entryAt(event);
      if (entry) this._select(entry.key, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
      else if (this.selected.size) {
        this.selected.clear();
        this._markSelection();
        this._onSelectionChange();
      }
    }

    _onKeyDown(event) {
      const { columns, rowHeight } = this._layout();
      const page = Math.max(1, Math.floor(this._list.clientHeight / rowHeight)) * columns;
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns, PageUp: -page, PageDown: page, Home: -Infinity, End: Infinity };
      const current = this.view.findIndex(entry => entry.key === this.active);
      const control = event.ctrlKey || event.metaKey;
      if (event.key in steps && !event.altKey) {
        const next = current < 0 && event.key !== "End" ? 0 : current + steps[event.key];
        const index = Math.min(Math.max(next, 0), this.view.length - 1);
        this._select(this.view[index]?.key, { range: event.shiftKey });
      } else if (event.key === "Enter") this._open(this.view[current]);
      else if (event.key === " ") this._select(this.active, { toggle: true });
      else if (event.key === "Backspace") this._goUp();
      else if (event.key === "F2" && this._canManage) this._rename();
      else if (event.key === "Delete") {
        if (this._canManage) this._trash();
      } else if (event.key.toLowerCase() === "a" && control) {
        this.selected = new Set(this.view.map(entry => entry.key));
        this._markSelection();
        this._onSelectionChange();
      } else return;
      // Otherwise Foundry would also move or delete the tokens selected on the canvas.
      event.preventDefault();
      event.stopPropagation();
    }

    _createMenu() {
      const one = () => this._selection.length === 1;
      const item = (label, iconClass, onClick, visible) => ({ label: `${I18N}.Files.${label}`, icon: iconClass, onClick, visible });
      new foundry.applications.ux.ContextMenu.implementation(this._list, ".files-entry", [
        item("OpenItem", "fa-solid fa-arrow-up-right-from-square", () => this._open(this._selection[0]), () => one() && !this.trash),
        item("Rename", "fa-solid fa-pen", () => this._rename(), () => one() && this._canManage),
        item("Move", "fa-solid fa-folder-arrow-down", () => this._chooseMove(), () => this._canManage),
        item("Copy", "fa-solid fa-copy", () => this._chooseCopy(), () => this._canCopy),
        item("CopyPath", "fa-solid fa-link", () => this._copyPath(), () => !this.trash),
        item("Restore", "fa-solid fa-trash-arrow-up", () => this._restore(), () => !!this.trash),
        item("Delete", "fa-solid fa-trash", () => this._trash(), () => this._canManage)
      ], { jQuery: false, fixed: true });
      // Before the menu decides what to show.
      this._list.addEventListener("contextmenu", event => {
        const entry = this._entryAt(event);
        if (entry && !this.selected.has(entry.key)) this._select(entry.key);
      }, { capture: true });
    }

    /* ---------------------------------------- Search in subfolders ---------------------------------------- */

    _stopSearch({ keepQuery = false } = {}) {
      this._searching = null;
      this.deep = null;
      if (!keepQuery && this._searchInput) this._searchInput.value = "";
    }

    async _searchSubfolders() {
      const search = this._searching = { folders: 0 };
      const { activeSource } = this;
      const found = this.deep = [];
      const redraw = foundry.utils.throttle(() => { if (this._searching === search && this.rendered) this._applyView(); }, 250);
      let folders = [this.target];
      while (folders.length && this._searching === search) {
        const next = [];
        await runPool(folders, 4, async path => {
          if (this._searching !== search) return;
          const result = await this.constructor.browse(activeSource, path, this._browseOptions());
          const entries = toEntries(result);
          found.push(...entries);
          next.push(...entries.filter(entry => entry.type === "dir").map(entry => entry.path));
          search.folders++;
          redraw();
        });
        folders = next;
      }
      if (this._searching !== search) return;
      this._searching = null;
      if (this.rendered) this._applyView();
    }

    /* ---------------------------------------- Drag and drop ---------------------------------------- */

    _onDragStart(event) {
      const entry = this._entryAt(event);
      if (!entry) return;
      if (!this.selected.has(entry.key)) this._select(entry.key);
      dragged = { source: this.activeSource, entries: this._selection };
      event.dataTransfer.setData(DRAG_TYPE, "1");
      // An image can also go to the canvas as a tile, with the same data as Foundry's picker.
      if (entry.kind !== "image" || dragged.entries.length > 1 || !game.user.isGM || !(canvas.activeLayer instanceof foundry.canvas.layers.TilesLayer)) return;
      const tileSize = parseInt(this.element.elements.tileSize?.value) || canvas.dimensions.size;
      event.dataTransfer.setData("text/plain", JSON.stringify({ type: "Tile", texture: { src: entry.path }, fromFilePicker: true, tileSize }));
    }

    _dropTarget(event) {
      const node = event.target.closest?.("[data-drop], .files-list");
      if (!node || (this.trash && !node.dataset.drop)) return null;
      const inList = node === this._list;
      // Only the user data can receive a move. The tree and the path bar always point to it.
      if (dragged && this.activeSource !== "data" && (inList || node.matches(".files-entry"))) return null;
      return { node, path: inList ? trimPath(this.target) : trimPath(node.dataset.drop) };
    }

    _markDrop(node = null) {
      for (const old of this.element.querySelectorAll(".files-drop")) if (old !== node) old.classList.remove("files-drop");
      node?.classList.add("files-drop");
    }

    _onDragOver(event) {
      const target = this._dropTarget(event);
      this._markDrop(target?.node);
      if (!target || !(dragged || event.dataTransfer.types.includes("Files"))) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = dragged ? "move" : "copy";
    }

    _onDragLeave(event) {
      if (!this.element.contains(event.relatedTarget)) this._markDrop();
    }

    _onDragEnd() {
      dragged = null;
      this._markDrop();
    }

    async _onDropFiles(event) {
      const target = this._dropTarget(event);
      this._markDrop();
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      if (dragged) {
        const { source, entries } = dragged;
        dragged = null;
        if (entries.every(entry => parentOf(trimPath(entry.path)) === target.path || trimPath(entry.path) === target.path)) return;
        if (source === "data" && this._canMoveFiles) await this._move(entries, decode(target.path));
        else ui.notifications.warn(L("NeedsHelper"));
        return;
      }
      // The folders of the tree are in the user data, whatever is open.
      const inside = target.node === this._list || target.node.matches(".files-entry");
      await this._upload(await readDropped(event.dataTransfer), target.path, inside ? this.activeSource : "data");
    }

    get _canMoveFiles() {
      return game.user.isGM && helperState === "ready";
    }

    /* ---------------------------------------- Upload and copy ---------------------------------------- */

    async _working(text, task) {
      this._busy = true;
      this._status(text);
      try {
        return await task();
      } finally {
        this._busy = false;
        if (this.rendered) this._drawStatus();
      }
    }

    /** @param {{file: File, name: string, dir: string}[]} items */
    async _upload(items, folder, source = this.activeSource) {
      const { bucket } = this.sources[source];
      const FileWindow = this.constructor;
      if (!this._canUploadTo(source, folder)) return void ui.notifications.warn("FILES.CannotUpload", { localize: true });
      const allowed = new Set(this.extensions);
      const accepted = items.filter(({ name }) => allowed.has(splitName(name)[1].toLowerCase()));
      if (accepted.length < items.length) ui.notifications.warn(L("Disallowed", { count: items.length - accepted.length }));
      if (!accepted.length) return;

      const base = decode(folder);
      const list = (path, type) => FileWindow.browse(source, path, { type, bucket, wildcard: false, extensions: type === "folder" ? [] : [...allowed] });
      const groups = Map.groupBy(accepted, item => item.dir);
      const existing = new Map();
      try {
        for (const dir of groups.keys()) {
          // Create what is missing, from the top down.
          const parts = dir.split("/").filter(Boolean);
          for (const [i, name] of parts.entries()) {
            const parent = joinPath(base, ...parts.slice(0, i));
            const { dirs } = await list(parent, "folder");
            if (!dirs.some(path => decode(baseName(trimPath(path))) === name)) await FileWindow.createDirectory(source, joinPath(parent, name), { bucket });
          }
          existing.set(dir, (await list(joinPath(base, dir), "any")).files.map(path => decode(baseName(path))));
        }
      } catch (error) {
        ui.notifications.error(error.message);
        return;
      }
      const conflicts = accepted.filter(item => existing.get(item.dir).some(name => name.toLowerCase() === item.name.toLowerCase()));
      let choice = "replace";
      if (conflicts.length) {
        choice = await foundry.applications.api.DialogV2.wait({
          window: { title: L("ConflictTitle"), icon: "fa-solid fa-copy" },
          content: `<p>${esc(L("Conflict", { count: conflicts.length }))}</p><ul>${conflicts.slice(0, 8).map(({ name }) => `<li>${esc(name)}</li>`).join("")}</ul>`,
          buttons: ["keep", "replace", "skip"].map((action, i) => ({ action, label: L(`Choice.${action}`), default: !i }))
        });
        if (!choice) return;
      }
      const tasks = [...groups].flatMap(([dir, group]) => resolveConflicts(group, existing.get(dir), choice));
      const progress = (done, total) => this._status(L("Uploading", { done, total }));
      const results = await this._working(L("Uploading", { done: 0, total: tasks.length }), () => runPool(tasks, 3, ({ file, name, dir }) => {
        const upload = file.name === name ? file : new File([file], name, { type: file.type });
        return FileWindow.upload(source, joinPath(base, dir), upload, bucket ? { bucket } : {}, { notify: false });
      }, progress));
      const failed = tasks.filter((_, i) => !results[i]?.path);
      if (failed.length) ui.notifications.error(L("UploadFailed", { count: failed.length, names: failed.slice(0, 5).map(({ name }) => name).join(", ") }));
      if (!this.rendered || this.activeSource !== source) return;
      await this.browse(this.target, { refresh: true });
      const paths = new Set(results.map(result => result?.path && decode(result.path)));
      const added = this.view.filter(entry => entry.type === "file" && paths.has(decode(entry.path)));
      if (!added.length) return;
      this._select(added[0].key);
      this.selected = new Set(added.map(entry => entry.key));
      this._markSelection();
      this._onSelectionChange();
    }

    /** Lets the user choose a folder in a second window. */
    _chooseFolder(callback) {
      new this.constructor({ id: `${this.id}-folder`, type: "folder", current: trimPath(this.target), position: { width: 720, height: 540 }, callback: (path, app) => callback(trimPath(path), app) }).render({ force: true });
    }

    _chooseCopy() {
      const entries = this._selection;
      this._chooseFolder(async (path, app) => {
        const results = await this._working(L("Reading"), () => runPool(entries, 3, async ({ path: url, name }) => {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`${response.status} ${url}`);
          const blob = await response.blob();
          return toUpload(new File([blob], name, { type: blob.type }));
        }));
        const items = results.filter(result => !(result instanceof Error));
        if (items.length < entries.length) ui.notifications.error(L("CopyFailed", { count: entries.length - items.length }));
        if (!this.rendered) return;
        this.activeSource = app.activeSource;
        if (app.source.bucket) this.source.bucket = app.source.bucket;
        await this.browse(path);
        await this._upload(items, path);
      });
    }

    /* ---------------------------------------- Helper: move, rename, trash ---------------------------------------- */

    async _checkHelper() {
      helperState = "checking";
      helperState = await helper.check();
      if (!this.rendered) return;
      this._drawPlaces();
      this._drawActions();
    }

    async _setupHelper() {
      if (helperState !== "absent") await this._checkHelper();
      if (helperState === "ready") return;
      const key = await foundry.applications.api.DialogV2.prompt({
        window: { title: L("SetUp"), icon: "fa-solid fa-plug" },
        position: { width: 520 },
        content: `<p>${esc(L("Setup.Why"))}</p>
          <ol>
            <li>${esc(L("Setup.Run"))}<br><code>node Data/modules/${MODULE_ID}/helper/foundry-files-helper.mjs --data Data</code></li>
            <li>${esc(L("Setup.Paste"))}</li>
          </ol>
          <p><strong>${esc(L("Setup.Now"))}</strong> ${esc(L(`Errors.${helperState}`))}</p>
          <div class="form-group"><label for="${this.id}-key">${esc(L("Setup.Key"))}</label>
          <div class="form-fields"><input id="${this.id}-key" type="password" name="key" autocomplete="off" autofocus></div></div>`,
        ok: { label: L("Setup.Connect"), callback: (_event, button) => button.form.elements.key.value }
      });
      if (key === null || key === undefined) return;
      if (key.trim()) await helper.setKey(key);
      await this._checkHelper();
      if (helperState === "ready") ui.notifications.info(L("Setup.Ready"));
      else ui.notifications.error(L(`Errors.${helperState}`));
    }

    /** @returns {Promise<object|null>} null after telling the user what is wrong */
    async _request(action, args) {
      try {
        return await this._working(L("Working"), () => helper.request(action, args));
      } catch (error) {
        if (!(error instanceof HelperError)) throw error;
        ui.notifications.error(L(`Errors.${error.code}`));
        if (["offline", "absent", "signature", "unpaired"].includes(error.code)) {
          helperState = error.code;
          if (this.rendered) this._drawPlaces();
        }
        return null;
      }
    }

    /** Tells which items failed and why. @returns {object[]} the ones that worked */
    _checkResults(items, results, nameOf) {
      const failed = items.map((item, i) => ({ item, ...results[i] })).filter(({ ok }) => !ok);
      for (const { item, error } of failed.slice(0, 5)) ui.notifications.error(`${nameOf(item)}: ${L(`Errors.${error}`)}`);
      if (failed.length > 5) ui.notifications.error(L("MoreFailed", { count: failed.length - 5 }));
      return items.filter((_, i) => results[i].ok);
    }

    _usesHTML(found, key) {
      if (!found.length) return `<p>${esc(L("NotUsed"))}</p>`;
      const counts = [...countByType(found)].map(([name, count]) => `<li>${esc(game.i18n.localize(CONFIG[name]?.documentClass?.metadata.label ?? name))}: ${count}</li>`);
      return `<p>${esc(L(key, { count: found.length }))}</p><ul>${counts.join("")}</ul><p class="hint">${esc(L("NotCovered"))}</p>`;
    }

    _confirm(title, iconClass, content, label) {
      return foundry.applications.api.DialogV2.confirm({ window: { title, icon: iconClass }, content, yes: { label, icon: iconClass }, no: { label: "COMMON.Cancel", default: true } });
    }

    _chooseMove() {
      const entries = this._selection;
      this._chooseFolder((path, app) => {
        if (app.activeSource === "data") return this._move(entries, decode(path));
        ui.notifications.warn(L("OnlyData"));
      });
    }

    async _move(entries, folder) {
      const moves = entries.map(entry => ({ from: decode(trimPath(entry.path)), to: joinPath(folder, entry.name), dir: entry.type === "dir" }))
        .filter(({ from, to }) => from !== to);
      if (!moves.length) return;
      const found = await this._working(L("LookingForUses"), () => findAllChanges(moves));
      const content = `<p>${esc(L("MoveTo", { count: moves.length, folder: folder || game.i18n.localize("FILES.TABS.data") }))}</p>${this._usesHTML(found, "WillUpdate")}`;
      if (await this._confirm(L("Move"), "fa-solid fa-folder-arrow-down", content, L("Move"))) await this._relocate(moves);
    }

    async _rename() {
      const [entry] = this._selection;
      if (!entry) return;
      const [stem, ext] = entry.type === "dir" ? [entry.name, ""] : splitName(entry.name);
      const answer = await foundry.applications.api.DialogV2.prompt({
        window: { title: L("Rename"), icon: "fa-solid fa-pen" },
        content: `<div class="form-group"><label for="${this.id}-name">${esc(L("NewName"))}</label>
          <div class="form-fields"><input id="${this.id}-name" type="text" name="name" value="${esc(stem)}" required autofocus>${ext ? `<span>${esc(ext)}</span>` : ""}</div></div>`,
        ok: { label: L("Rename"), callback: (_event, button) => button.form.elements.name.value.trim() }
      });
      if (!answer || answer === stem) return;
      if (FORBIDDEN_NAME.test(answer + ext)) return void ui.notifications.error(L("BadName"));
      const from = decode(trimPath(entry.path));
      const moves = [{ from, to: joinPath(parentOf(from), answer + ext), dir: entry.type === "dir" }];
      const found = await this._working(L("LookingForUses"), () => findAllChanges(moves));
      if (found.length && !(await this._confirm(L("Rename"), "fa-solid fa-pen", this._usesHTML(found, "WillUpdate"), L("Rename")))) return;
      await this._relocate(moves);
    }

    async _relocate(moves) {
      const reply = await this._request("move", { items: moves.map(({ from, to }) => ({ from, to })) });
      if (!reply) return;
      const done = this._checkResults(moves, reply.results, ({ from }) => baseName(from));
      if (done.length) {
        // Searched again, because documents may have changed since the question.
        await this._working(L("Updating"), async () => this._updateDocuments(await findAllChanges(done)));
        await thumbnails.forget(done.flatMap(({ from, to }) => [from, to]).map(path => foundry.utils.encodeURL(path)));
      }
      await this._afterChange();
    }

    async _updateDocuments(found) {
      let failed = await applyChanges(found);
      while (failed.length) {
        const names = failed.slice(0, 10).map(({ doc }) => `<li>${esc(doc.name || doc.uuid)}</li>`).join("");
        const again = await this._confirm(L("UpdateFailedTitle"), "fa-solid fa-rotate-right", `<p>${esc(L("UpdateFailed", { count: failed.length }))}</p><ul>${names}</ul>`, L("TryAgain"));
        if (!again) break;
        failed = await applyChanges(failed);
      }
      const count = found.length - failed.length;
      if (count) ui.notifications.info(L("Updated", { count }));
    }

    /** Files moved between folders, so no remembered listing of the user data can be trusted. */
    async _afterChange() {
      folderCache.forget("data", "");
      if (!this.rendered) return;
      if (this.trash) await this._showTrash();
      else await this.browse(this.target, { refresh: true });
    }

    async _trash() {
      const entries = this._selection;
      if (!entries.length) return;
      const paths = entries.map(entry => decode(trimPath(entry.path)));
      const found = await this._working(L("LookingForUses"), () => findAllChanges(paths.map((from, i) => ({ from, to: `${from}\0`, dir: entries[i].type === "dir" }))));
      const what = entries.length === 1 ? L("DeleteOne", { name: entries[0].name }) : L("DeleteMany", { count: entries.length });
      if (!(await this._confirm(L("Delete"), "fa-solid fa-trash", `<p>${esc(what)}</p>${this._usesHTML(found, "WillBreak")}`, L("Delete")))) return;
      const reply = await this._request("trash", { items: paths });
      if (!reply) return;
      this._checkResults(paths, reply.results, baseName);
      await this._afterChange();
    }

    async _showTrash() {
      const reply = await this._request("listTrash");
      if (!reply || !this.rendered) return;
      this._stopSearch();
      this._showFolder();
      this.trash = reply.items.sort((a, b) => b.date - a.date).map(({ id, name, path, dir, date }) => {
        const url = foundry.utils.encodeURL(`${CHANNEL}/trash/${id}/item/${name}`);
        return { ...toEntry(dir ? "dir" : "file", url), key: id, id, original: path, date, trashed: true };
      });
      this._drawCrumbs();
      this._drawPlaces();
      this._applyView();
    }

    async _restore() {
      const entries = this._selection;
      const reply = await this._request("restore", { items: entries.map(({ id }) => id) });
      if (!reply) return;
      const done = this._checkResults(entries, reply.results, ({ name }) => name);
      await thumbnails.forget(done.map(({ original }) => foundry.utils.encodeURL(original)));
      await this._afterChange();
    }

    async _emptyTrash() {
      const items = this.trash.map(({ id }) => id);
      if (!(await this._confirm(L("EmptyTrash"), "fa-solid fa-dumpster", `<p>${esc(L("EmptyTrashConfirm", { count: items.length }))}</p>`, L("EmptyTrash")))) return;
      const entries = this.trash;
      const reply = await this._request("emptyTrash", { items });
      if (!reply) return;
      this._checkResults(entries, reply.results, ({ name }) => name);
      await this._afterChange();
    }
  };
}
