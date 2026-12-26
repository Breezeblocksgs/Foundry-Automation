/** renderTokenConfig / renderPrototypeTokenConfig: add a tab after the last one. */
export function addTokenTab(app, element, { tab: id, icon, label, fields }) {
  const nav = [...element.querySelectorAll('[data-action="tab"][data-group="sheet"]')].filter(a => a.dataset.tab !== id).at(-1);
  const last = [...element.querySelectorAll('.tab[data-group="sheet"]')].filter(tab => tab.dataset.tab !== id).at(-1);
  if (!nav || !last) return;
  element.querySelectorAll(`[data-tab="${id}"]`).forEach(old => old.remove()); // still there when only other parts were rendered again
  const active = app.tabGroups.sheet === id;

  const link = document.createElement("a");
  Object.assign(link.dataset, { action: "tab", group: "sheet", tab: id });
  link.classList.toggle("active", active);
  link.innerHTML = `<i class="${icon}" inert></i> <span>${foundry.utils.escapeHTML(label)}</span>`;
  nav.after(link);

  const tab = document.createElement(last.tagName);
  tab.className = last.className;
  tab.classList.toggle("active", active);
  Object.assign(tab.dataset, { group: "sheet", tab: id });
  tab.append(...fields);
  last.after(tab);
}
