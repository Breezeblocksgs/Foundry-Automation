import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSaver, locate, mergeRemote, normalizeNotes, removeItem } from "../scripts/notes/notebook.mjs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const create = type => ({ id: `new-${type}`, name: type });
const sample = () => ({ tabs: [
  { id: "a", name: "A", pages: [{ id: "1", name: "One", text: "x" }, { id: "2", name: "Two", text: "y" }] },
  { id: "b", name: "B", pages: [{ id: "3", name: "Three", text: "z" }] }
] });

test("empty or damaged notes open with a tab and a page, and good ones are unchanged", () => {
  const blank = { tabs: [{ id: "new-tab", name: "tab", pages: [{ id: "new-page", name: "page", text: "" }] }] };
  for (const value of [undefined, null, {}, { tabs: "x" }, { tabs: [null, {}] }]) assert.deepEqual(normalizeNotes(value, create), blank);
  assert.deepEqual(normalizeNotes(sample(), create), sample());
});

test("a missing tab or page falls back to one that exists", () => {
  const ids = target => { const { tab, page } = locate(sample(), target); return tab.id + page.id; };
  assert.equal(ids({ tab: "a", page: "2" }), "a2");
  assert.equal(ids({ tab: "b", page: "2" }), "b3");
  assert.equal(ids({ tab: "gone" }), "a1");
});

test("removing an item leads to its neighbor", () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(removeItem(items, 2).id, 3);
  assert.equal(removeItem(items, 3).id, 1);
  assert.equal(removeItem(items, 1), undefined);
});

test("notes from another browser don't replace the page being typed in", () => {
  const typing = { id: "1", name: "Mine", text: "typing" };
  assert.deepEqual(mergeRemote(sample(), typing).tabs[0].pages[0], typing);
  assert.deepEqual(mergeRemote(sample(), null), sample());
});

test("the timer saves what is in the editor at that moment, and a failed save is tried again", async () => {
  let editor = "a", text = "", fail = false;
  const saved = [], errors = [];
  const saver = createSaver({
    delay: 5,
    collect: () => { text = editor; },
    write: async () => { if (fail) throw new Error("no"); saved.push(text); },
    onError: error => errors.push(error.message)
  });
  await saver.flush();
  assert.deepEqual(saved, []);
  saver.schedule();
  saver.schedule();
  editor = "ab";
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(saved, ["ab"]);
  fail = true;
  saver.schedule();
  await saver.flush();
  assert.ok(saver.pending);
  assert.deepEqual(errors, ["no"]);
  fail = false;
  await saver.flush();
  assert.deepEqual(saved, ["ab", "ab"]);
});

test("every text of the window exists in both languages", () => {
  const [en, pt] = ["en", "pt-BR"].map(lang => JSON.parse(read(`lang/${lang}.json`)).FOUNDRY_AUTOMATION.Notes);
  assert.deepEqual(Object.keys(pt), Object.keys(en));
  const used = [
    ...[...read("scripts/notes/notes-window.mjs").matchAll(/\bL\("(\w+)"/g)],
    ...["tabs", "pages", "page"].flatMap(name => [...read(`templates/notes/${name}.hbs`).matchAll(/Notes\.(\w+)/g)])
  ].map(match => match[1]);
  assert.deepEqual(used.filter(key => !(key in en)), []);
});
