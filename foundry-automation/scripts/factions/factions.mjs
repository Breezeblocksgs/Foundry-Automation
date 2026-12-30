import { MODULE_ID } from "../constants.mjs";

export const RELATIONS = ["hostile", "neutral", "ally"];
/** Sheet types with their own default faction; every other type uses the Default faction. */
export const SHEET_TYPES = ["character", "npc", "group", "vehicle"];
export const DEFAULT_FACTION = "default";

/** What the module comes with. An empty name shows the translated one. */
export const INITIAL_FACTIONS = {
  factions: [{ id: "players", name: "" }, { id: "monsters", name: "" }, { id: DEFAULT_FACTION, name: "" }],
  relations: { players: { monsters: "hostile" }, monsters: { players: "hostile" } },
  defaults: { character: "players", npc: "monsters", group: DEFAULT_FACTION, vehicle: DEFAULT_FACTION }
};

/** How faction `of` feels about faction `toward`; it may not be mutual. Unset: allies of their own, neutral to others. */
export function relationOf({ relations }, of, toward) {
  return relations[of]?.[toward] ?? (of === toward ? "ally" : "neutral");
}

/** Stored or edited data with the Default faction always there and nothing pointing at a deleted faction. */
export function normalizeFactions(raw) {
  const factions = [];
  for (const { id, name } of Array.isArray(raw?.factions) ? raw.factions : []) {
    if (typeof id !== "string" || !/^\w+$/.test(id) || factions.some(f => f.id === id)) continue;
    factions.push({ id, name: typeof name === "string" ? name.trim() : "" });
  }
  if (!factions.some(f => f.id === DEFAULT_FACTION)) factions.push({ id: DEFAULT_FACTION, name: "" });
  const ids = factions.map(f => f.id);
  const relations = Object.fromEntries(ids.map(of => [of, Object.fromEntries(ids.map(toward => {
    const relation = raw?.relations?.[of]?.[toward];
    return [toward, RELATIONS.includes(relation) ? relation : relationOf({ relations: {} }, of, toward)];
  }))]));
  const defaults = Object.fromEntries(SHEET_TYPES.map(type => {
    const id = raw?.defaults?.[type];
    return [type, ids.includes(id) ? id : DEFAULT_FACTION];
  }));
  return { factions, relations, defaults };
}

let cache = null; // read for every token while paths are measured

export const readFactions = () => cache ??= normalizeFactions(game.settings.get(MODULE_ID, "factions"));
export const forgetFactions = () => { cache = null; };

/** Faction id of a token or prototype token: the chosen one, or the default of its sheet type. */
export function factionOf(token, data = readFactions()) {
  const chosen = token.flags?.[MODULE_ID]?.faction;
  if (data.factions.some(f => f.id === chosen)) return chosen;
  return defaultFactionOf(token, data);
}

export function defaultFactionOf(token, data = readFactions()) {
  // Not token.actor: an unlinked token would build its actor while still being prepared itself.
  const type = token.actorId ? game.actors?.get(token.actorId)?.type : token.parent?.type;
  return data.defaults[type] ?? DEFAULT_FACTION;
}

export function factionLabel({ id, name }) {
  return name || game.i18n.localize(`FOUNDRY_AUTOMATION.Factions.Name.${id}`);
}
