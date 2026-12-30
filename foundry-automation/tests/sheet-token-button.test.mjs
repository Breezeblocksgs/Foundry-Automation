import { test } from "node:test";
import assert from "node:assert/strict";
import { onRenderActorSheet } from "../scripts/ui/sheet-token-button.mjs";

function render(app, times = 1) {
  const buttons = [];
  const header = {
    querySelector: selector => selector.startsWith(".") ? buttons[0] : { after: button => buttons.push(button) }
  };
  globalThis.game = { i18n: { localize: key => key } };
  globalThis.document = { createElement: () => ({ dataset: {}, setAttribute() {}, addEventListener(_type, fn) { this.click = fn; }, remove() { buttons.splice(buttons.indexOf(this), 1); } }) };
  for (let i = 0; i < times; i++) onRenderActorSheet(app, { querySelector: () => header });
  return buttons;
}
const actions = (...args) => render(...args).map(({ dataset }) => dataset.action);

test("one button, for the token the sheet belongs to", () => {
  assert.deepEqual(actions({ isEditable: true, token: null }, 3), ["configurePrototypeToken"]);
  assert.deepEqual(actions({ isEditable: true, token: {} }), ["configureToken"]);
});

test("no button on a sheet the user can't edit", () => {
  assert.deepEqual(render({ isEditable: false, token: null }), []);
});

test("a linked token on the scene opens instead of the prototype, the selected one first", () => {
  const opened = [];
  const token = (name, controlled) => ({ object: { controlled }, sheet: { render: () => opened.push(name) } });
  let tokens = [], stopped = 0;
  const actor = { getActiveTokens: (linked, document) => linked && document ? tokens : [] };
  const event = { stopPropagation: () => stopped++ };
  const [button] = render({ isEditable: true, token: null, actor });
  button.click(event);
  assert.deepEqual([opened, stopped], [[], 0], "nothing placed: Foundry's action");
  tokens = [token("a", false), token("b", true)];
  button.click(event);
  tokens = [token("c", false)];
  button.click(event);
  assert.deepEqual([opened, stopped], [["b", "c"], 2]);
  render({ isEditable: true, token: {}, actor })[0].click(event);
  assert.equal(stopped, 2, "an unlinked token's own sheet");
});
