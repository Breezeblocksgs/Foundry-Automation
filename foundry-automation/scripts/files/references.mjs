/** Finds the documents that use a file, and points them to its new place. */

const encodePath = path => path.split("/").map(part => encodeURIComponent(part).replace(/'/g, "%27")).join("/");
const STYLES = [encodePath, encodeURI, path => path]; // Foundry's own form first
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const escapeAmp = text => text.replaceAll("&", "&amp;");

/**
 * Builds a function that replaces old paths in a text. A path only counts where one can begin and end:
 * the whole field, or inside quotes, parentheses or an attribute.
 * @param {{from: string, to: string, dir: boolean}[]} moves - decoded paths
 * @returns {(text: string) => string}
 */
export function createRewriter(moves) {
  const files = new Map();
  const dirs = new Map();
  for (const { from, to, dir } of moves) {
    const map = dir ? dirs : files;
    for (const style of STYLES) {
      for (const escape of [text => text, escapeAmp]) {
        const old = escape(style(from));
        if (!map.has(old)) map.set(old, escape(style(to)));
      }
    }
  }
  const end = String.raw`$|["')\\?#<]|&(?:quot|#39|amp);`;
  const any = map => [...map.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|");
  const options = [];
  if (files.size) options.push(`(?<file>${any(files)})(?=${end})`);
  if (dirs.size) options.push(`(?<dir>${any(dirs)})(?=/|${end})`);
  if (!options.length) return text => text;
  const pattern = new RegExp(`(?<=(?:^|["'(;=])/?)(?:${options.join("|")})`, "g");
  return text => text.replace(pattern, (...args) => {
    const { file, dir } = args.at(-1);
    return file !== undefined ? files.get(file) : dirs.get(dir);
  });
}

/** The same value with its texts rewritten, or the very same object if nothing changed. */
function rewriteValue(value, rewrite) {
  if (typeof value === "string") return rewrite(value);
  if (Array.isArray(value)) {
    const next = value.map(item => rewriteValue(item, rewrite));
    return next.some((item, i) => item !== value[i]) ? next : value;
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value).map(([key, item]) => [key, rewriteValue(item, rewrite)]);
    return entries.some(([key, item]) => item !== value[key]) ? Object.fromEntries(entries) : value;
  }
  return value;
}

/** Only the fields that change, nested as in the source. Arrays go whole, because Foundry replaces them whole. */
export function changedFields(source, rewrite, skip = () => false) {
  const changes = {};
  for (const [key, value] of Object.entries(source)) {
    if (skip(key)) continue;
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      const nested = changedFields(value, rewrite);
      if (nested) changes[key] = nested;
    } else {
      const next = rewriteValue(value, rewrite);
      if (next !== value) changes[key] = next;
    }
  }
  return Object.keys(changes).length ? changes : null;
}

/**
 * Changes needed in a document and everything embedded in it.
 * An unlinked token stores only what differs from its actor, so only that is looked at.
 */
export function findChanges(doc, rewrite, source = doc._source, found = []) {
  const { hierarchy } = doc.constructor;
  const changes = changedFields(source, rewrite, key => key in hierarchy || key === "_id" || key === "_stats");
  if (changes) found.push({ doc, changes });
  for (const name of Object.keys(hierarchy)) {
    const value = source[name];
    if (name === "delta") {
      if (value && !doc.actorLink && doc.actor) findChanges(doc.actor, rewrite, value, found);
    } else if (Array.isArray(value)) {
      for (const entry of value) {
        const child = entry && !entry._tombstone && doc.collections[name]?.get(entry._id);
        if (child) findChanges(child, rewrite, entry, found);
      }
    }
  }
  return found;
}

/** Every change needed in this world and, optionally, in its unlocked compendiums. */
export async function findAllChanges(moves, { packs = true } = {}) {
  const rewrite = createRewriter(moves);
  const found = [];
  for (const collection of game.collections) {
    for (const doc of collection) findChanges(doc, rewrite, doc._source, found);
  }
  if (packs) {
    for (const pack of game.packs) {
      if (pack.locked) continue;
      for (const doc of await pack.getDocuments()) findChanges(doc, rewrite, doc._source, found);
    }
  }
  return found;
}

/** @returns {Promise<object[]>} the changes that failed, to try again */
export async function applyChanges(found) {
  const groups = new Map();
  for (const change of found) {
    const { doc } = change;
    const parents = groups.get(doc.parent ?? doc.pack) ?? new Map();
    groups.set(doc.parent ?? doc.pack, parents);
    if (!parents.has(doc.constructor)) parents.set(doc.constructor, []);
    parents.get(doc.constructor).push(change);
  }
  const failed = [];
  for (const parents of groups.values()) {
    for (const [cls, changes] of parents) {
      const { parent, pack } = changes[0].doc;
      try {
        // A copy, because Foundry adds to the data it is given and a retry needs it clean.
        await cls.updateDocuments(changes.map(({ doc, changes: data }) => ({ ...structuredClone(data), _id: doc.id })), { parent, pack });
      } catch (error) {
        console.error(error);
        failed.push(...changes);
      }
    }
  }
  return failed;
}

/** @returns {Map<string, number>} documents by type */
export function countByType(found) {
  const counts = new Map();
  for (const { doc } of found) counts.set(doc.documentName, (counts.get(doc.documentName) ?? 0) + 1);
  return counts;
}
