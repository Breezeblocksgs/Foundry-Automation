/** A user's notes: { tabs: [{ id, name, pages: [{ id, name, text }] }] }. There is always a tab, and every tab has a page. */

/** Fills in whatever is missing, so an empty or damaged value still opens. `create` makes { id, name } for "tab" or "page". */
export function normalizeNotes(value, create) {
  const list = items => Array.isArray(items) ? items.filter(item => item?.id) : [];
  const tabs = list(value?.tabs).map(tab => ({
    id: tab.id,
    name: `${tab.name ?? ""}`,
    pages: list(tab.pages).map(page => ({ id: page.id, name: `${page.name ?? ""}`, text: `${page.text ?? ""}` }))
  }));
  if (!tabs.length) tabs.push({ ...create("tab"), pages: [] });
  for (const tab of tabs) if (!tab.pages.length) tab.pages.push({ ...create("page"), text: "" });
  return { tabs };
}

/** The tab and page to show: the asked ones, or the nearest that exist. */
export function locate({ tabs }, { tab: tabId, page: pageId } = {}) {
  const tab = tabs.find(t => t.id === tabId) ?? tabs[0];
  return { tab, page: tab.pages.find(p => p.id === pageId) ?? tab.pages[0] };
}

/** Removes an item and returns its neighbor, or undefined if it was the last one. */
export function removeItem(items, id) {
  const index = items.findIndex(item => item.id === id);
  if (index < 0) return items[0];
  items.splice(index, 1);
  return items[Math.min(index, items.length - 1)];
}

/** Notes that arrived from the user's other browser, keeping the text of the page being typed in here. */
export function mergeRemote(remote, typing) {
  const page = typing && remote.tabs.flatMap(tab => tab.pages).find(p => p.id === typing.id);
  if (page) Object.assign(page, { name: typing.name, text: typing.text });
  return remote;
}

/**
 * Saves some time after the last change, one save at a time. `collect` runs right before, to bring in what is still in
 * the editor. A failed save stays pending and is tried again with the
 * next change or flush.
 */
export function createSaver({ collect, write, onError, delay = 1000 }) {
  let timer = null;
  let pending = false;
  let queue = Promise.resolve();
  const flush = () => {
    clearTimeout(timer);
    if (!pending) return queue;
    collect();
    pending = false;
    return queue = queue.then(write).catch(error => {
      pending = true;
      onError(error);
    });
  };
  return {
    get pending() { return pending; },
    schedule() {
      pending = true;
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    flush
  };
}
