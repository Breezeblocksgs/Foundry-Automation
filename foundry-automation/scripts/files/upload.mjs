import { joinPath } from "./listing.mjs";

/**
 * Files dropped from the computer, folders included. Call it inside the drop event: the browser clears the data after it.
 * @returns {Promise<{file: File, name: string, dir: string}[]>} `dir` is the folder inside what was dropped
 */
export function readDropped(dataTransfer) {
  const entries = [...dataTransfer.items].filter(item => item.kind === "file").map(item => item.webkitGetAsEntry?.() ?? item.getAsFile());
  return Promise.all(entries.filter(Boolean).map(entry => (entry instanceof File ? [toUpload(entry)] : readEntry(entry, "")))).then(lists => lists.flat());
}

export const toUpload = (file, dir = "") => ({ file, name: file.name, dir });

async function readEntry(entry, dir) {
  if (entry.isFile) return [toUpload(await new Promise((resolve, reject) => entry.file(resolve, reject)), dir)];
  const reader = entry.createReader();
  const found = [];
  // Browsers give at most 100 entries per call.
  for (let batch; (batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))).length;) {
    for (const child of batch) found.push(...await readEntry(child, joinPath(dir, entry.name)));
  }
  return found;
}
