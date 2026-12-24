import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMMANDS } from "../scripts/commands/catalogue.mjs";
import { matchesBinding, matchesSearch, normalize } from "../scripts/ui/command-window.mjs";

const commands = Object.values(COMMANDS).flat();
const ids = commands.map(c => c.id);

test("every command and category has a name and description in every language, and nothing else does", () => {
  assert.equal(new Set(ids).size, ids.length);
  for (const lang of ["en", "pt-BR"]) {
    const { Commands } = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url))).FOUNDRY_AUTOMATION;
    assert.deepEqual(Object.keys(Commands.Category).sort(), Object.keys(COMMANDS).sort());
    assert.deepEqual(Object.keys(Commands.List).sort(), [...ids].sort());
    for (const [id, { Name, Hint }] of Object.entries(Commands.List)) assert.ok(Name && Hint, `${lang} ${id}`);
  }
});

test("codes and examples use the syntax Foundry and dnd5e recognize", () => {
  const syntax = [
    /\[\[(\/(public|gm|blind|self)?roll |(?![/a-z])).*?\]{2,3}(\{[^}]+\})?/,
    /\[\[\/(attack|award|check|concentration|damage|heal|save|skill|tool|item)( .*?)?]](?!])(\{[^}]+\})?/,
    /\[\[(language|lookup) [^\]]+]](\{[^}]+\})?/,
    /&Reference\[[^\]]+](\{[^}]+\})?/,
    /@(UUID|Embed)\[[^\]]+](\{[^}]+\})?/
  ];
  for (const { id, code, example } of commands) {
    assert.ok(syntax.some(s => new RegExp(`^${s.source}$`).test(code)), `${id}: ${code}`);
    assert.ok(syntax.some(s => s.test(example)), `${id}: ${example}`);
  }
});

test("search needs every word and ignores case and accents", () => {
  const text = normalize("CD de Magia [[lookup @attributes.spell.dc]] Conjuração");
  assert.ok(matchesSearch(text, "MAGIA conjuracao"));
  assert.ok(matchesSearch(text, "@attributes.spell"));
  assert.ok(matchesSearch(text, " "));
  assert.ok(!matchesSearch(text, "magia ataque"));
});

test("hotkey needs the exact modifiers and never eats typed characters", () => {
  const event = (key, mods = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
  assert.ok(matchesBinding("F8", event("F8"), [{ key: "F8", modifiers: [] }]));
  assert.ok(matchesBinding("F8", event("F8"), [{ key: "F8" }]));
  assert.ok(!matchesBinding("F8", event("F8", { shiftKey: true }), [{ key: "F8", modifiers: [] }]));
  assert.ok(matchesBinding("KeyK", event("k", { ctrlKey: true }), [{ key: "KeyK", modifiers: ["Control"] }]));
  assert.ok(!matchesBinding("KeyK", event("k"), [{ key: "KeyK", modifiers: [] }]));
  assert.ok(!matchesBinding("F8", event("F8"), []));
});
