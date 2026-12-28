import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const files = lang => JSON.parse(read(`lang/${lang}.json`)).FOUNDRY_AUTOMATION.Files;
const flatten = (object, prefix = "") => Object.entries(object).flatMap(([key, value]) =>
  typeof value === "string" ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`));
const placeholders = text => [...text.matchAll(/\{\w+\}/g)].map(([match]) => match).sort();

test("both languages have the same texts and placeholders", () => {
  const [en, pt] = ["en", "pt-BR"].map(lang => flatten(files(lang)).map(([key, text]) => [key, placeholders(text)]));
  assert.deepEqual(pt, en);
});

test("every text the window and the helper ask for exists", () => {
  const known = new Set(flatten(files("en")).map(([key]) => key));
  const script = read("scripts/files/file-window.mjs");
  const used = [
    ...[...script.matchAll(/\b(?:L|item)\("([\w.]+)"/g)].map(match => match[1]),
    ...[...read("templates/file-window.hbs").matchAll(/FOUNDRY_AUTOMATION\.Files\.([\w.]+)/g)].map(match => match[1]),
    ...[...read("helper/foundry-files-helper.mjs").matchAll(/new Refusal\("(\w+)"/g)].map(match => `Errors.${match[1]}`),
    ...[...read("scripts/files/helper-client.mjs").matchAll(/new HelperError\("(\w+)"/g)].map(match => `Errors.${match[1]}`),
    "Empty", "EmptyUpload", "EmptyTrashHint", "NoMatch", "WillUpdate", "WillBreak"
  ];
  assert.deepEqual(used.filter(key => !known.has(key)), []);
});
