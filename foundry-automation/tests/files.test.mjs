import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { filterEntries, freeName, rangeKeys, resolveConflicts, runPool, sortEntries, visibleRange } from "../scripts/files/listing.mjs";
import { applyChanges, createRewriter, findChanges } from "../scripts/files/references.mjs";
import { hmac, sha256 } from "../scripts/files/sha256.mjs";

const file = (name, kind = "image") => ({ key: `file:${name}`, type: "file", name, kind, ext: name.split(".").pop() });
const dir = name => ({ key: `dir:${name}`, type: "dir", name, ext: "" });
const names = entries => entries.map(entry => entry.name);

test("sorts folders first and numbers by value", () => {
  const entries = [file("map 10.png"), file("map 2.webp"), dir("z"), file("Áudio.ogg")];
  assert.deepEqual(names(sortEntries(entries)), ["z", "Áudio.ogg", "map 2.webp", "map 10.png"]);
  assert.deepEqual(names(sortEntries(entries, { descending: true })), ["z", "map 10.png", "map 2.webp", "Áudio.ogg"]);
  assert.deepEqual(names(sortEntries(entries, { by: "type" })), ["z", "Áudio.ogg", "map 10.png", "map 2.webp"]);
});

test("filters by words without accents and by kind, keeping folders", () => {
  const entries = [file("Pátio do Castelo.png"), file("castelo.ogg", "audio"), dir("sons")];
  assert.deepEqual(names(filterEntries(entries, { query: "castelo patio" })), ["Pátio do Castelo.png"]);
  assert.deepEqual(names(filterEntries(entries, { kind: "audio" })), ["castelo.ogg", "sons"]);
});

test("selects a range in both directions", () => {
  const entries = ["a", "b", "c", "d"].map(name => file(name));
  assert.deepEqual(rangeKeys(entries, "file:b", "file:d"), ["file:b", "file:c", "file:d"]);
  assert.deepEqual(rangeKeys(entries, "file:c", "file:a"), ["file:a", "file:b", "file:c"]);
  assert.deepEqual(rangeKeys(entries, null, "file:b"), ["file:b"]);
});

test("draws only the rows on screen", () => {
  const view = { height: 300, rowHeight: 100, columns: 4, count: 1000, extra: 1 };
  assert.deepEqual(visibleRange({ ...view, scrollTop: 0 }), { start: 0, end: 16, top: 0, total: 25000 });
  assert.deepEqual(visibleRange({ ...view, scrollTop: 1000 }), { start: 36, end: 56, top: 900, total: 25000 });
  assert.equal(visibleRange({ ...view, scrollTop: 24700 }).end, 1000);
  assert.deepEqual(visibleRange({ ...view, count: 0, scrollTop: 0 }), { start: 0, end: 0, top: 0, total: 0 });
});

test("resolves name conflicts", () => {
  const files = [{ name: "A.png" }, { name: "b.png" }];
  assert.equal(freeName("a.png", new Set(["a.png", "a-2.png"])), "a-3.png");
  assert.deepEqual(names(resolveConflicts(files, ["a.png"], "replace")), ["A.png", "b.png"]);
  assert.deepEqual(names(resolveConflicts(files, ["a.png"], "keep")), ["A-2.png", "b.png"]);
  assert.deepEqual(names(resolveConflicts(files, ["a.png"], "skip")), ["b.png"]);
  assert.deepEqual(names(resolveConflicts([{ name: "c.png" }, { name: "c.png" }], [], "replace")), ["c.png", "c-2.png"]);
  assert.deepEqual(names(resolveConflicts([{ name: "a.png" }, { name: "a.png" }], ["a.png"], "replace")), ["a.png", "a-2.png"]);
});

test("the pool keeps the order, the limit and the errors", async () => {
  let active = 0;
  let peak = 0;
  const results = await runPool([1, 2, 3, 4, 5], 2, async n => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    if (n === 3) throw new Error("three");
    return n * 2;
  });
  assert.equal(peak, 2);
  assert.equal(results[2].message, "three");
  assert.deepEqual(results.filter(result => typeof result === "number"), [2, 4, 8, 10]);
});

test("SHA-256 and HMAC match Node's", () => {
  for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 7) & 255);
    assert.equal(Buffer.from(sha256(bytes)).toString("hex"), createHash("sha256").update(bytes).digest("hex"), `${length}`);
  }
  for (const key of ["k", "x".repeat(64), "long".repeat(40)]) {
    assert.equal(hmac(key, "ação\n1"), createHmac("sha256", key).update("ação\n1").digest("hex"));
  }
});

test("rewrites a moved file wherever a path can be", () => {
  const rewrite = createRewriter([{ from: "a/my map (1).png", to: "b/new & map.png" }, { from: "a/b.png", to: "c/b.png" }]);
  assert.equal(rewrite("a/b.png"), "c/b.png");
  assert.equal(rewrite("/a/b.png"), "/c/b.png");
  assert.equal(rewrite("a/b.png?123"), "c/b.png?123");
  assert.equal(rewrite("a/my%20map%20(1).png"), "b/new%20%26%20map.png");
  assert.equal(rewrite("a/my map (1).png"), "b/new & map.png");
  assert.equal(rewrite(`it's <img src="a/b.png"> url('a/b.png') url(a/b.png)`), `it's <img src="c/b.png"> url('c/b.png') url(c/b.png)`);
  for (const text of ["a/b.png.webp", "x/a/b.png", "my a/b.png", "a/b.pngx", "see a/b.png"]) assert.equal(rewrite(text), text);
});

test("rewrites a moved folder, wildcards included, but not similar names", () => {
  const rewrite = createRewriter([{ from: "assets/orcs", to: "tokens/orcs", dir: true }]);
  assert.equal(rewrite("assets/orcs/orc*.png"), "tokens/orcs/orc*.png");
  assert.equal(rewrite("assets/orcs"), "tokens/orcs");
  assert.equal(rewrite("assets/orcs-old/a.png"), "assets/orcs-old/a.png");
});

test("swapping two names does not chain", () => {
  const rewrite = createRewriter([{ from: "a.png", to: "b.png" }, { from: "b.png", to: "a.png" }]);
  assert.equal(rewrite(`"a.png" "b.png"`), `"b.png" "a.png"`);
});

/** A document with the parts of Foundry's that the search uses. */
function fakeDocument(documentName, source, { embedded = {}, parent = null, ...rest } = {}) {
  const updates = [];
  class Doc {
    static hierarchy = Object.fromEntries([...Object.keys(embedded), ...("delta" in source ? ["delta"] : [])].map(name => [name, {}]));
    static async updateDocuments(data, operation) { updates.push({ data, operation }); }
  }
  const doc = Object.assign(new Doc(), { documentName, id: source._id, _source: source, parent, pack: null, updates, ...rest });
  doc.collections = Object.fromEntries(Object.entries(embedded).map(([name, docs]) => [name, new Map(docs.map(child => [child.id, child]))]));
  return doc;
}

test("finds only the changed fields, embedded documents included", () => {
  const rewrite = createRewriter([{ from: "a.png", to: "b.png" }]);
  const item = fakeDocument("Item", { _id: "i", img: "a.png" });
  const actor = fakeDocument("Actor", {
    _id: "x", name: "a.png!", img: "a.png", system: { hp: 3, bio: { text: `<img src="a.png">` } }, flags: { m: { list: [{ src: "a.png" }, 1] } },
    items: [item._source], _stats: { source: "a.png" }
  }, { embedded: { items: [item] } });
  assert.deepEqual(findChanges(actor, rewrite).map(({ doc, changes }) => [doc.documentName, changes]), [
    ["Actor", { img: "b.png", system: { bio: { text: `<img src="b.png">` } }, flags: { m: { list: [{ src: "b.png" }, 1] } } }],
    ["Item", { img: "b.png" }]
  ]);
});

test("an unlinked token changes only what it overrides", () => {
  const rewrite = createRewriter([{ from: "a.png", to: "b.png" }]);
  const item = fakeDocument("Item", { _id: "i", img: "a.png" });
  const other = fakeDocument("Item", { _id: "j", img: "a.png" });
  const actor = fakeDocument("Actor", { _id: "x", img: "a.png", items: [item._source, other._source] }, { embedded: { items: [item, other] } });
  const delta = { _id: "d", img: null, name: null, items: [{ _id: "i", img: "a.png" }, { _id: "j", _tombstone: true }] };
  const token = linked => fakeDocument("Token", { _id: "t", texture: { src: "a.png" }, delta }, { actor, actorLink: linked });
  assert.deepEqual(findChanges(token(false), rewrite).map(({ doc }) => doc.id), ["t", "i"]);
  assert.deepEqual(findChanges(token(true), rewrite).map(({ doc }) => doc.id), ["t"]);
});

test("updates in batches and returns what failed", async () => {
  const doc = fakeDocument("Actor", { _id: "x" });
  const bad = fakeDocument("Item", { _id: "y" });
  bad.constructor.updateDocuments = async () => { throw new Error("refused"); };
  const error = console.error;
  console.error = () => {};
  const failed = await applyChanges([{ doc, changes: { img: "b" } }, { doc: bad, changes: { img: "b" } }]);
  console.error = error;
  assert.deepEqual(doc.updates[0].data, [{ img: "b", _id: "x" }]);
  assert.deepEqual(failed.map(({ doc: { id } }) => id), ["y"]);
});
