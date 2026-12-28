import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CHANNEL, createHelper, loadKey } from "../helper/foundry-files-helper.mjs";
import { CHANNEL as CLIENT_CHANNEL, createHelperClient } from "../scripts/files/helper-client.mjs";

/** A Data folder with the helper and the module's client connected to it, without Foundry in between. */
async function setup(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "files-helper-"));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const data = path.join(base, "Data");
  const at = (...parts) => path.join(data, ...parts);
  for (const dir of ["assets/maps", "modules/m/storage", "systems/s", "worlds/w/data", "worlds/w/packs", "worlds/w/art"]) await fs.mkdir(at(dir), { recursive: true });
  for (const file of ["assets/a.png", "assets/b.png", "assets/maps/c.png", "modules/m/module.json", "modules/m/storage/s.png", "worlds/w/world.json", "worlds/w/data/x.db", "worlds/w/art/d.png"]) await fs.writeFile(at(file), file);
  const key = await loadKey(path.join(base, "key"), data);
  const state = { key, helper: await createHelper({ data, key }), sent: null };
  const client = createHelperClient({
    getKey: () => state.key,
    upload: async (folder, file) => {
      state.sent = { path: at(folder, file.name), body: await file.text() };
      await fs.writeFile(state.sent.path, state.sent.body);
      return { path: `${folder}/${file.name}` };
    },
    read: file => fs.readFile(at(file), "utf8").then(JSON.parse, () => null),
    wait: () => state.helper.tick()
  });
  const exists = file => fs.access(at(file)).then(() => true, () => false);
  const run = async (action, items) => (await client.request(action, { items })).results.map(result => result.error ?? "ok");
  const move = (from, to) => run("move", [{ from, to }]).then(([result]) => result);
  return { base, data, at, state, client, exists, run, move };
}

test("module and helper use the same folder", () => assert.equal(CHANNEL, CLIENT_CHANNEL));

test("moves and renames files and folders", async t => {
  const { client, exists, move, run } = await setup(t);
  assert.equal(await client.check(), "ready");
  assert.equal(await move("assets/a.png", "assets/maps/a2.png"), "ok");
  assert.equal(await exists("assets/a.png"), false);
  assert.equal(await exists("assets/maps/a2.png"), true);
  assert.equal(await move("assets/maps", "assets/places"), "ok");
  assert.equal(await exists("assets/places/c.png"), true);
  assert.equal(await move("assets/b.png", "assets/B.png"), "ok");
  assert.equal(await move("modules/m/storage/s.png", "worlds/w/art/s.png"), "ok");
  assert.deepEqual(await run("move", [{ from: "assets/none.png", to: "assets/x.png" }, { from: "assets/B.png", to: "assets/x.png" }]), ["missing", "ok"]);
});

test("refuses what could break the server or lose a file", async t => {
  const { exists, move } = await setup(t);
  for (const [from, to, code] of [
    ["assets/a.png", "assets/b.png", "exists"],
    ["assets/a.png", "assets/a.html", "extension"],
    ["assets/a.png", "nowhere/a.png", "missing"],
    ["assets", "assets/maps/assets", "inside"],
    ["assets/a.png", "../a.png", "path"],
    ["../key", "assets/key", "path"],
    ["/etc/passwd", "assets/passwd", "path"],
    ["assets\\a.png", "assets/z.png", "path"],
    ["assets/a.png", "assets/a.png ", "path"],
    ["modules/m", "assets/m", "protected"],
    ["modules/m/module.json", "assets/m.json", "protected"],
    ["modules/m/storage", "assets/storage", "protected"],
    ["MODULES/m/module.json", "assets/m.json", "protected"],
    ["assets/a.png", "modules/m/a.png", "protected"],
    ["systems", "assets/systems", "protected"],
    ["worlds/w", "assets/w", "protected"],
    ["worlds/w/world.json", "assets/w.json", "protected"],
    ["worlds/w/data/x.db", "assets/x.db", "protected"],
    ["worlds/w/packs", "assets/packs", "protected"],
    [`${CHANNEL}/status.json`, "assets/s.json", "protected"]
  ]) assert.equal(await move(from, to), code, `${from} -> ${to}`);
  assert.equal(await exists("assets/a.png"), true);
});

test("refuses links", async t => {
  const { base, at, move } = await setup(t);
  await fs.mkdir(path.join(base, "outside"));
  await fs.writeFile(path.join(base, "outside", "x.png"), "x");
  await fs.symlink(path.join(base, "outside"), at("assets/link"), "junction");
  assert.equal(await move("assets/link/x.png", "assets/x.png"), "link");
  assert.equal(await move("assets/a.png", "assets/link/a.png"), "link");
  assert.equal(await move("assets/link", "assets/other"), "link");
});

test("trashes, restores and empties", async t => {
  const { at, client, exists, run } = await setup(t);
  const list = async () => (await client.request("listTrash")).items;
  assert.deepEqual(await run("trash", ["assets/a.png", "assets/maps", "worlds/w", "assets/none"]), ["ok", "ok", "protected", "missing"]);
  assert.equal(await exists("assets/maps"), false);
  const items = await list();
  assert.deepEqual(items.map(item => [item.path, item.dir]).sort(), [["assets/a.png", false], ["assets/maps", true]]);
  const [image, maps] = ["assets/a.png", "assets/maps"].map(name => items.find(item => item.path === name).id);

  await fs.writeFile(at("assets/a.png"), "newer");
  assert.deepEqual(await run("restore", [image, maps, "../../assets"]), ["exists", "ok", "path"]);
  assert.equal(await exists("assets/maps/c.png"), true);
  assert.equal(await fs.readFile(at("assets/a.png"), "utf8"), "newer");
  assert.deepEqual(await run("emptyTrash", [image, "..", maps]), ["ok", "path", "missing"]);
  assert.deepEqual(await list(), []);
});

test("restores into a folder that is gone", async t => {
  const { client, exists, run } = await setup(t);
  await run("trash", ["assets/maps/c.png"]);
  await run("trash", ["assets/maps"]);
  const { items } = await client.request("listTrash");
  assert.deepEqual(await run("restore", [items.find(item => !item.dir).id]), ["ok"]);
  assert.equal(await exists("assets/maps/c.png"), true);
});

test("only accepts signed, new requests of this session", async t => {
  const { at, client, data, state, exists } = await setup(t);
  const reply = async name => JSON.parse(await fs.readFile(at(CHANNEL, "replies", name), "utf8"));
  await client.request("move", { items: [{ from: "assets/a.png", to: "assets/z.png" }] });
  await fs.rename(at("assets/z.png"), at("assets/a.png"));

  await fs.writeFile(state.sent.path, state.sent.body);
  await state.helper.tick();
  assert.equal((await reply(path.basename(state.sent.path))).error, "session");

  const other = `${"0".repeat(32)}.json`;
  await fs.writeFile(at(CHANNEL, "requests", other), state.sent.body);
  await state.helper.tick();
  assert.equal((await reply(other)).error, "signature");
  assert.equal(await exists("assets/a.png"), true);

  state.helper = await createHelper({ data, key: state.key });
  assert.equal((await client.request("ping")).ok, true, "the client follows a restart");
  state.key = "f".repeat(64);
  assert.equal(await client.check(), "signature");
  state.key = "";
  assert.equal(await client.check(), "unpaired");
  state.key = "x";
  await state.helper.close();
  assert.equal(await client.check(), "absent");
});

test("the key can't be inside Data", async t => {
  const { at, data } = await setup(t);
  await assert.rejects(loadKey(at("assets/key"), data), /outside Data/);
});
