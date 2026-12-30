import { test } from "node:test";
import assert from "node:assert/strict";
import { onRenderTokenConfig } from "../scripts/ui/token-faction.mjs";
import { INITIAL_FACTIONS } from "../scripts/factions/factions.mjs";

/** The Identity tab, with only what the hook touches. */
function identityTab() {
  const rows = [];
  const group = { style: {}, parentElement: { querySelector: () => rows[0] ?? null }, after: (...added) => rows.push(...added) };
  const disposition = { value: "1", closest: () => group };
  return { rows, group, element: { querySelector: () => disposition } };
}

test("a partial render keeps the same list, so it stays open with its choice", () => {
  const input = () => ({ addEventListener() {} });
  globalThis.foundry = { applications: { fields: {
    createSelectInput: input, createCheckboxInput: input, createFormGroup: config => ({ ...config, classList: { add() {} } })
  } } };
  globalThis.game = {
    actors: new Map(), settings: { get: () => INITIAL_FACTIONS }, i18n: { localize: key => key, format: key => key }
  };
  const app = { token: { flags: {} } };
  const tab = identityTab();
  onRenderTokenConfig(app, tab.element);
  const before = [...tab.rows];
  onRenderTokenConfig(app, tab.element);
  assert.equal(before.length, 2);
  assert.deepEqual(tab.rows, before);
  assert.equal(tab.group.hidden, true);

  const redrawn = identityTab();
  onRenderTokenConfig(app, redrawn.element);
  assert.equal(redrawn.rows.length, 2, "the whole tab was rendered again");
});
