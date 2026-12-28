#!/usr/bin/env node
/**
 * Moves, renames and trashes files of a Foundry server on behalf of the Foundry Automation module.
 * Foundry has no way to do it, so this runs next to it, on the same machine and as the same user:
 *
 *   node foundry-files-helper.mjs --data /path/to/foundrydata/Data [--key-file /path/to/key]
 *
 * It opens no port. Requests and replies are small files in Data/foundry-automation-files.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import { realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CHANNEL = "foundry-automation-files";
export const PROTOCOL = 1;
const POLL_MS = 250;
const REPLY_TTL = 30_000;
const PARTIAL_TTL = 5_000;
const MAX_REQUEST = 1024 * 1024;
const ID = /^[0-9a-f]{32}$/;

/** A request we understood and won't do. The code is translated by the module. */
class Refused extends Error {}

/** `lstat`, or null if nothing is there. */
async function stat(file) {
  try {
    return await fs.lstat(file);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
}

/** Splits a path relative to Data, refusing anything that could mean another place on some system. */
function splitPath(relative) {
  if (typeof relative !== "string" || !relative || relative.length > 1000) throw new Refused("path");
  const parts = relative.split("/");
  for (const part of parts) {
    if (!part || part === "." || part === ".." || /[\\:\0-\x1f]/.test(part) || /[. ]$/.test(part)) throw new Refused("path");
  }
  return parts;
}

/** Packages and world databases are Foundry's. Names are compared in lowercase because some disks ignore case. */
function checkProtected(parts) {
  const [top, , third] = parts.map(part => part.toLowerCase());
  const refused = top === CHANNEL
    || ((top === "modules" || top === "systems") && !(third === "storage" && parts.length > 3))
    || (top === "worlds" && (parts.length < 3 || ["world.json", "data", "packs"].includes(third)));
  if (refused) throw new Refused("protected");
}

async function rename(from, to) {
  try {
    await fs.rename(from, to);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    // Another disk mounted inside Data: copy first, and only then remove.
    try {
      await fs.cp(from, to, { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true });
    } catch (copyError) {
      await fs.rm(to, { recursive: true, force: true });
      throw copyError;
    }
    await fs.rm(from, { recursive: true });
  }
}

async function writeJSON(file, data) {
  await fs.writeFile(`${file}.tmp`, JSON.stringify(data));
  await fs.rename(`${file}.tmp`, file); // the module never sees half a file
}

export async function createHelper({ data, key }) {
  const root = await fs.realpath(data);
  const channel = path.join(root, CHANNEL);
  const dirs = Object.fromEntries(["requests", "replies", "trash"].map(name => [name, path.join(channel, name)]));
  const session = randomBytes(16).toString("hex");
  const seen = new Set();

  /** Refuses links on the way, and checks the real name too (Windows short names, other letter case). */
  async function checkReal(parts) {
    checkProtected(parts);
    let current = root;
    for (const part of parts) {
      current = path.join(current, part);
      const info = await stat(current);
      if (!info) break;
      if (info.isSymbolicLink()) throw new Refused("link");
    }
    let existing = path.join(root, ...parts);
    const missing = [];
    while (!(await stat(existing))) {
      missing.unshift(path.basename(existing));
      existing = path.dirname(existing);
    }
    const real = path.relative(root, await fs.realpath(existing));
    if (real.startsWith("..") || path.isAbsolute(real)) throw new Refused("path");
    checkProtected([...real.split(path.sep).filter(Boolean), ...missing]);
    return path.join(root, ...parts);
  }

  async function source(relative) {
    const file = await checkReal(splitPath(relative));
    const info = await stat(file);
    if (!info) throw new Refused("missing");
    return { file, info };
  }

  async function move({ from, to }) {
    const { file, info } = await source(from);
    const target = await checkReal(splitPath(to));
    if (!info.isDirectory() && path.extname(file).toLowerCase() !== path.extname(target).toLowerCase()) throw new Refused("extension");
    if (target.startsWith(file + path.sep)) throw new Refused("inside");
    const taken = await stat(target);
    // On a disk that ignores case, "Map.png" to "map.png" finds the file itself.
    const sameFile = taken && from !== to && from.toLowerCase() === to.toLowerCase() && taken.ino === info.ino && taken.dev === info.dev;
    if (taken && !sameFile) throw new Refused("exists");
    if (!(await stat(path.dirname(target)))?.isDirectory()) throw new Refused("missing");
    await rename(file, target);
  }

  async function trash(relative) {
    const { file, info } = await source(relative);
    const id = randomBytes(16).toString("hex");
    const folder = path.join(dirs.trash, id);
    await fs.mkdir(path.join(folder, "item"), { recursive: true });
    try {
      await writeJSON(path.join(folder, "meta.json"), {
        id, path: relative, name: path.basename(file), dir: info.isDirectory(), date: Date.now()
      });
      await rename(file, path.join(folder, "item", path.basename(file)));
    } catch (error) {
      await fs.rm(folder, { recursive: true, force: true });
      throw error;
    }
  }

  async function readTrash(id) {
    if (typeof id !== "string" || !ID.test(id)) throw new Refused("path");
    try {
      return JSON.parse(await fs.readFile(path.join(dirs.trash, id, "meta.json"), "utf8"));
    } catch {
      throw new Refused("missing");
    }
  }

  async function restore(id) {
    const meta = await readTrash(id);
    const target = await checkReal(splitPath(meta.path));
    if (await stat(target)) throw new Refused("exists");
    await fs.mkdir(path.dirname(target), { recursive: true });
    await rename(path.join(dirs.trash, id, "item", path.basename(target)), target);
    await fs.rm(path.join(dirs.trash, id), { recursive: true });
  }

  /** Runs one action per item, so one refusal doesn't stop the others. */
  async function each(items, action) {
    if (!Array.isArray(items)) throw new Refused("request");
    const results = [];
    for (const item of items) {
      try {
        await action(item ?? {});
        results.push({ ok: true });
      } catch (error) {
        if (!(error instanceof Refused)) console.error(error);
        results.push({ ok: false, error: error instanceof Refused ? error.message : "failed" });
      }
    }
    return { results };
  }

  const actions = {
    ping: async () => ({}),
    move: ({ items }) => each(items, move),
    trash: ({ items }) => each(items, trash),
    restore: ({ items }) => each(items, restore),
    // Only the ids the GM was shown, so nothing trashed in the meantime is lost.
    emptyTrash: ({ items }) => each(items, async id => {
      await readTrash(id);
      await fs.rm(path.join(dirs.trash, id), { recursive: true });
    }),
    listTrash: async () => {
      const items = [];
      for (const id of await fs.readdir(dirs.trash)) {
        const meta = await readTrash(id).catch(() => null);
        if (meta) items.push(meta);
      }
      return { items };
    }
  };

  function verify(id, request) {
    const { session: from, payload, mac } = request ?? {};
    if (typeof payload !== "string" || typeof mac !== "string") throw new Refused("request");
    const expected = createHmac("sha256", key).update(`${id}\n${from}\n${payload}`).digest();
    const given = Buffer.from(mac, "hex");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new Refused("signature");
    if (from !== session || seen.has(id)) throw new Refused("session");
    seen.add(id);
    return JSON.parse(payload);
  }

  async function handle(id, request) {
    try {
      const { action, ...args } = verify(id, request);
      if (!Object.hasOwn(actions, action)) throw new Refused("request");
      return { ok: true, ...await actions[action](args) };
    } catch (error) {
      if (!(error instanceof Refused)) console.error(error);
      return { ok: false, error: error instanceof Refused ? error.message : "failed" };
    }
  }

  async function tick() {
    for (const name of await fs.readdir(dirs.requests)) {
      const file = path.join(dirs.requests, name);
      const info = await stat(file);
      if (!info) continue;
      const id = path.basename(name, ".json");
      if (!info.isFile() || name !== `${id}.json` || !ID.test(id) || info.size > MAX_REQUEST) {
        await fs.rm(file, { recursive: true, force: true });
        continue;
      }
      let request;
      try {
        request = JSON.parse(await fs.readFile(file, "utf8"));
      } catch {
        // Foundry may still be writing it.
        if (Date.now() - info.mtimeMs > PARTIAL_TTL) await fs.rm(file, { force: true });
        continue;
      }
      await fs.rm(file, { force: true });
      await writeJSON(path.join(dirs.replies, name), await handle(id, request));
    }
    for (const name of await fs.readdir(dirs.replies)) {
      const file = path.join(dirs.replies, name);
      const info = await stat(file);
      if (info && Date.now() - info.mtimeMs > REPLY_TTL) await fs.rm(file, { force: true });
    }
  }

  if ((await stat(channel))?.isSymbolicLink()) throw new Error(`${channel} must not be a link.`);
  for (const dir of Object.values(dirs)) await fs.mkdir(dir, { recursive: true });
  for (const dir of [dirs.requests, dirs.replies]) {
    for (const name of await fs.readdir(dir)) await fs.rm(path.join(dir, name), { recursive: true, force: true });
  }
  const status = path.join(channel, "status.json");
  await writeJSON(status, { protocol: PROTOCOL, session });

  return { session, tick, close: () => fs.rm(status, { force: true }) };
}

/** Reads the pairing key, creating it the first time. */
export async function loadKey(file, data) {
  const inside = path.relative(await fs.realpath(data), path.join(await fs.realpath(path.dirname(file)), path.basename(file)));
  if (!inside.startsWith("..") && !path.isAbsolute(inside)) throw new Error("The key file must be outside Data, because Foundry publishes everything in it.");
  try {
    await fs.writeFile(file, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const key = (await fs.readFile(file, "utf8")).trim();
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error(`${file} is not a key of this helper.`);
  return key;
}

async function main(args) {
  const option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const data = option("--data");
  if (!data) throw new Error("Usage: node foundry-files-helper.mjs --data /path/to/foundrydata/Data [--key-file /path/to/key]");
  for (const name of ["modules", "systems", "worlds"]) {
    if (!(await stat(path.join(data, name)))?.isDirectory()) throw new Error(`${data} is not Foundry's Data folder: it has no "${name}".`);
  }
  const key = await loadKey(path.resolve(option("--key-file") ?? path.join(os.homedir(), ".foundry-files-helper.key")), data);
  const helper = await createHelper({ data, key });
  let running = true;
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { running = false; });
  console.log(`Foundry files helper is running.\nPairing key (paste it in Foundry, in Files > Set up move and delete):\n\n  ${key}\n`);
  while (running) {
    await helper.tick().catch(error => console.error(error));
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
  }
  await helper.close();
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
