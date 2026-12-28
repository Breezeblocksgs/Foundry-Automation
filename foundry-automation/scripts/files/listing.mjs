import { matchesSearch, normalize } from "../ui/command-window.mjs";

/** Pure functions behind the file window. Paths use "/" and are relative to their source. */

export function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text; // a name with a bare "%"
  }
}

export const joinPath = (...parts) => parts.filter(Boolean).join("/");
/** A server may answer "." for the root folder. */
export const trimPath = path => (path === "." ? "" : path.replace(/^\/+|\/+$/g, ""));
export const parentOf = path => path.split("/").slice(0, -1).join("/");
export const baseName = path => path.slice(path.lastIndexOf("/") + 1);

export function splitName(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Folders first, then by name ("map 2" before "map 10") or by file type. */
export function sortEntries(entries, { by = "name", descending = false } = {}) {
  const direction = descending ? -1 : 1;
  return [...entries].sort((a, b) => (b.type === "dir") - (a.type === "dir")
    || direction * ((by === "type" ? collator.compare(a.ext, b.ext) : 0) || collator.compare(a.name, b.name)));
}

export function filterEntries(entries, { query = "", kind = "" } = {}) {
  return entries.filter(entry => (!kind || entry.type === "dir" || entry.kind === kind)
    && (!query.trim() || matchesSearch(normalize(entry.name), query.trim())));
}

/** Keys from one entry to another, both included, in the order shown. */
export function rangeKeys(entries, from, to) {
  const a = entries.findIndex(entry => entry.key === from);
  const b = entries.findIndex(entry => entry.key === to);
  if (b < 0) return [];
  return entries.slice(Math.min(a < 0 ? b : a, b), Math.max(a, b) + 1).map(entry => entry.key);
}

/** Which entries to draw, with one extra screen part above and below. */
export function visibleRange({ scrollTop, height, rowHeight, columns, count, extra = 3 }) {
  const rows = Math.ceil(count / columns);
  const first = Math.min(Math.max(0, Math.floor(scrollTop / rowHeight) - extra), Math.max(0, rows - 1));
  const last = Math.min(rows, Math.ceil((scrollTop + height) / rowHeight) + extra);
  return { start: first * columns, end: Math.min(count, last * columns), top: first * rowHeight, total: rows * rowHeight };
}

/** "map.png" becomes "map-2.png" if it is taken. `taken` has lowercase names. */
export function freeName(name, taken) {
  const [stem, ext] = splitName(name);
  let free = name;
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${stem}-${n}${ext}`;
  return free;
}

/**
 * Gives each upload its final name.
 * @param {{name: string}[]} files
 * @param {Iterable<string>} existing - names already in the folder
 * @param {"replace"|"keep"|"skip"} choice - what to do with the names already there
 */
export function resolveConflicts(files, existing, choice) {
  const old = new Set([...existing].map(name => name.toLowerCase()));
  const taken = new Set(old);
  const resolved = [];
  for (const file of files) {
    let { name } = file;
    if (old.has(name.toLowerCase()) && choice === "skip") continue;
    // Two dropped files can share a name too, and neither may be lost.
    const repeated = taken.has(name.toLowerCase()) && !old.has(name.toLowerCase());
    if (repeated || (old.has(name.toLowerCase()) && choice === "keep")) name = freeName(name, taken);
    else old.delete(name.toLowerCase());
    taken.add(name.toLowerCase());
    resolved.push({ ...file, name });
  }
  return resolved;
}

/** Runs a task per item with a few at a time. A failed task gives its error as the result. */
export async function runPool(items, limit, task, onDone = () => {}) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await Promise.resolve(items[index]).then(task).catch(error => error);
      onDone(++done, items.length);
    }
  }));
  return results;
}
