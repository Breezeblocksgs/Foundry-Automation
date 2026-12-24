/** Where the user was last typing: { view } for a rich text editor, { element } for any other text field. */
let target = null;

/** Text fields, plus the editor behind the HTML source view. */
const TEXT_FIELDS = "textarea, input[type=text], input:not([type]), .cm-content";

/** createProseMirrorEditor: remember the editor that last had focus. It keeps its caret after losing focus. */
export function trackEditor(uuid, plugins) {
  plugins.foundryAutomationCommands = new ProseMirror.Plugin({
    props: { handleDOMEvents: { focus: view => { setEditor(view); return false; } } }
  });
}

export function trackTextFields() {
  document.addEventListener("focusin", ({ target: element }) => {
    if (element.matches(TEXT_FIELDS)) target = { element };
  });
}

export function setEditor(view) {
  target = { view };
}

/** Insert text at the remembered caret, replacing any selected text like a paste. Returns false if there is nowhere to insert. */
export function insertAtCaret(text) {
  const { view, element } = target ?? {};
  if (view && !view.isDestroyed && view.dom.isConnected && view.editable) {
    view.dispatch(view.state.tr.insertText(text).scrollIntoView());
    view.focus();
    return true;
  }
  if (!element?.isConnected || element.disabled || element.readOnly) return false;
  element.focus();
  if (element.matches(".cm-content")) {
    // CodeMirror ignores execCommand, but handles a paste at its own caret.
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    return !element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }
  // Deprecated, but the only call that keeps undo and fires the input events forms rely on.
  return document.execCommand("insertText", false, text);
}
