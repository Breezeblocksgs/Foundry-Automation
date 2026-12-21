const conditionTypes = () => globalThis.CONFIG?.DND5E?.conditionTypes ?? {};
const labelOf = id => {
  const name = conditionTypes()[id]?.name;
  return name ? globalThis.game.i18n.localize(name) : id;
};
const list = ids => ids.map(labelOf).join(", ");

export const removeConditions = {
  id: "removeConditions",
  label: "FOUNDRY_AUTOMATION.Action.RemoveConditions.Label",

  defaults: () => ({ conditions: [] }),

  sanitize(raw) {
    const ids = Array.isArray(raw?.conditions) ? raw.conditions : [];
    return { conditions: [...new Set(ids.filter(id => typeof id === "string" && /^[\w-]+$/.test(id)))] };
  },

  renderConfig({ conditions }) {
    const esc = globalThis.Handlebars.escapeExpression;
    const options = Object.keys(conditionTypes())
      .map(id => ({ id, label: labelOf(id) }))
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(o => `<option value="${esc(o.id)}" ${conditions.includes(o.id) ? "selected" : ""}>${esc(o.label)}</option>`)
      .join("");
    return `<multi-select data-field="conditions">${options}</multi-select>`;
  },

  readConfig(element) {
    return { conditions: Array.from(element.querySelector("[data-field=conditions]")?.value ?? []) };
  },

  /** Set inactive (never a blind toggle). levels: -Infinity clears leveled conditions such as Exhaustion entirely. */
  async execute(actor, { conditions }) {
    const present = conditions.filter(id => actor.statuses.has(id));
    for (const id of present) await actor.toggleStatusEffect(id, { active: false, levels: -Infinity });
    const persisted = present.filter(id => actor.statuses.has(id));
    return { removed: present.filter(id => !persisted.includes(id)), persisted };
  },

  summarize({ removed, persisted }) {
    if (persisted.length) return ["warn", "Action.RemoveConditions.Persisted", { conditions: list(persisted) }];
    if (removed.length) return ["info", "Action.RemoveConditions.Removed", { conditions: list(removed) }];
    return ["info", "Action.RemoveConditions.None"];
  }
};
