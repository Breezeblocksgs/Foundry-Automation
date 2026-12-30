import { MODULE_ID, I18N } from "../constants.mjs";
import { trackedTargets, untarget } from "../targeting/target-tracker.mjs";

const L = key => game.i18n.localize(`${I18N}.TargetTracker.${key}`);

/** A small window with the targets of the selected token. It never names them: the player may not know who they are. */
export class TargetTrackerApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-target-tracker`,
    window: { title: `${I18N}.TargetTracker.Title`, icon: "fa-solid fa-crosshairs", minimizable: true, resizable: false },
    position: { width: 200, height: "auto", left: 120, top: 120 },
    actions: { untarget: (_event, button) => untarget(button.dataset.token) }
  };

  /** Kept after closing, so it opens again where the user left it. */
  static #app = null;
  #highlighted = null;

  static open() {
    this.#app ??= new this();
    return this.#app.render({ force: true });
  }

  static close() {
    if (this.#app?.rendered) this.#app.close();
  }

  static toggle() {
    if (this.#app?.rendered) this.#app.close();
    else this.open();
  }

  static refresh() {
    if (this.#app?.rendered) this.#app.render();
  }

  get title() {
    const { token } = trackedTargets();
    return token ? `${token.name}` : super.title;
  }

  async _renderHTML() {
    const { token, targets } = trackedTargets();
    if (!targets.length) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = L(token ? "None" : "NoToken");
      return [empty];
    }
    const list = document.createElement("ul");
    list.className = "unlist";
    list.append(...targets.map(target => this.#createRow(target)));
    return [list];
  }

  #createRow(target) {
    const row = document.createElement("li");
    const src = target.texture.src ?? "";
    const video = foundry.helpers.media.VideoHelper.hasVideoExtension(src);
    const image = document.createElement(video ? "video" : "img");
    if (video) Object.assign(image, { autoplay: true, loop: true, muted: true });
    else image.alt = "";
    image.src = src;
    const text = document.createElement("span");
    text.textContent = L("Targeting");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "icon fa-solid fa-xmark";
    Object.assign(button.dataset, { action: "untarget", token: target.id, tooltip: "" });
    button.setAttribute("aria-label", L("Untarget"));
    row.append(image, text, button);
    // Tells apart creatures with the same image, by mouse and by keyboard.
    for (const type of ["pointerenter", "focusin"]) row.addEventListener(type, event => this.#highlight(event, target.id));
    for (const type of ["pointerleave", "focusout"]) row.addEventListener(type, event => this.#highlight(event, null));
    return row;
  }

  #highlight(event, id) {
    this.#highlighted?._onHoverOut(event);
    this.#highlighted = (id && canvas.tokens?.get(id)) || null;
    this.#highlighted?._onHoverIn(event, { hoverOutOthers: true });
  }

  _replaceHTML(result, content) {
    this.#highlight(new PointerEvent("pointerleave"), null); // its row is about to go
    content.replaceChildren(...result);
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this._updateFrame({ window: { title: this.title } });
  }

  _onClose(options) {
    super._onClose(options);
    this.#highlight(new PointerEvent("pointerleave"), null);
  }
}
