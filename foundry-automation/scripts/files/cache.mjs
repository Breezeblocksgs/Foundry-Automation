/** Remembers folder listings and small versions of images, so nothing is fetched or decoded twice. */

const folders = new Map();
const folderKey = (source, bucket, path, type) => [source, bucket ?? "", path, type ?? "any"].join("\n");

export const folderCache = {
  get: (source, bucket, path, type) => folders.get(folderKey(source, bucket, path, type)),
  set: (source, bucket, path, type, result) => folders.set(folderKey(source, bucket, path, type), result),
  /** Forgets a folder in every file type, with everything inside it. */
  forget(source, path) {
    for (const key of folders.keys()) {
      const [from, , folder] = key.split("\n");
      if (from === source && (!path || folder === path || folder.startsWith(`${path}/`))) folders.delete(key);
    }
  }
};

const THUMB_SIZE = 192;
const MAX_STORED = 5000;
const MAX_IN_MEMORY = 1500;
const PARALLEL = 4;

let database;
function openDatabase() {
  return database ??= new Promise(resolve => {
    const request = indexedDB.open("foundry-automation-thumbnails", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("thumbs", { keyPath: "url" }).createIndex("time", "time");
    request.onsuccess = () => {
      resolve(request.result);
      prune(request.result);
    };
    request.onerror = () => resolve(null); // private window: thumbnails still work, only for this session
  });
}

const settle = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Drops the oldest thumbnails over the limit. */
function prune(db) {
  const store = db.transaction("thumbs", "readwrite").objectStore("thumbs");
  store.count().onsuccess = ({ target: { result: count } }) => {
    let extra = count - MAX_STORED;
    if (extra <= 0) return;
    store.index("time").openCursor().onsuccess = ({ target: { result: cursor } }) => {
      if (!cursor || extra-- <= 0) return;
      cursor.delete();
      cursor.continue();
    };
  };
}

async function createThumbnail(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const bitmap = await createImageBitmap(await response.blob(), { resizeWidth: THUMB_SIZE, resizeQuality: "medium" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(url))), "image/webp", 0.8));
  } finally {
    bitmap.close();
  }
}

const ready = new Map(); // address of the image to its thumbnail, oldest first
const waiting = [];
let working = 0;

function remember(url, src) {
  ready.set(url, src);
  if (ready.size <= MAX_IN_MEMORY) return;
  const [oldest, old] = ready.entries().next().value;
  ready.delete(oldest);
  if (old.startsWith("blob:")) URL.revokeObjectURL(old);
}

async function load(url) {
  const db = await openDatabase();
  try {
    const stored = db && await settle(db.transaction("thumbs").objectStore("thumbs").get(url));
    const blob = stored?.blob ?? await createThumbnail(url);
    if (db && !stored) db.transaction("thumbs", "readwrite").objectStore("thumbs").put({ url, blob, time: Date.now() });
    return URL.createObjectURL(blob);
  } catch {
    return url; // SVG, or another server that doesn't let us read the image: show the file itself
  }
}

async function work() {
  if (working >= PARALLEL) return;
  working++;
  await null; // the rows that asked are added to the page right after asking
  while (waiting.length) {
    const { url, isWanted, resolve } = waiting.pop(); // the last one asked for is what is on screen now
    if (!ready.has(url)) {
      if (!isWanted()) {
        resolve(null);
        continue;
      }
      remember(url, await load(url));
    }
    resolve(ready.get(url));
  }
  working--;
}

export const thumbnails = {
  peek: url => ready.get(url),
  /** Resolves to null if the image left the screen before its turn. */
  get: (url, isWanted) => new Promise(resolve => {
    waiting.push({ url, isWanted, resolve });
    work();
  }),
  async forget(urls) {
    for (const url of urls) ready.delete(url);
    const db = await openDatabase();
    if (!db) return;
    const store = db.transaction("thumbs", "readwrite").objectStore("thumbs");
    for (const url of urls) store.delete(url);
  }
};
