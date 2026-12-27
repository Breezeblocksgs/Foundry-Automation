import { MODULE_ID, I18N } from "../constants.mjs";

const LIGHTS_FLAG = "lights"; // on the token: ids of its lit light sources
const flame = { color: "#ff9329", alpha: 0.4, animation: { type: "torch", speed: 2, intensity: 2 } };
/** Light sources and their default light, with the distances of the D&D rules. */
export const LIGHT_DEFAULTS = {
  candle: { ...flame, bright: 5, dim: 10 },
  lamp: { ...flame, bright: 15, dim: 45 },
  hoodedLantern: { ...flame, bright: 30, dim: 60 },
  bullseyeLantern: { ...flame, bright: 60, dim: 120, angle: 53 },
  torch: { ...flame, bright: 20, dim: 40, animation: { type: "torch", speed: 4, intensity: 4 } }
};
export const LIGHT_IDS = Object.keys(LIGHT_DEFAULTS);
const ITEM_NAMES = {
  candle: "candle", lamp: "lamp", hoodedLantern: "hooded lantern", bullseyeLantern: "bullseye lantern", torch: "torch"
};

export const lightLabel = id => game.i18n.localize(`${I18N}.LightOnDemand.${id}`);

/** The light a source makes, as set by the GM. */
export function readLight(id) {
  const data = game.settings.get(MODULE_ID, "lightSources")[id] ?? LIGHT_DEFAULTS[id];
  return new foundry.data.LightData(foundry.utils.deepClone(data)); // the model may change what it is given
}

/* ---------------------------------------- Who can light what ---------------------------------------- */

/** Ignores case, accents and word order: the 2024 rules write "Lantern, Hooded". */
const nameKey = text => (text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(" ");

/** Light sources an actor carries. Items inside containers are in actor.items too. */
export function heldLights(actor) {
  const carried = new Set();
  for (const item of actor?.items ?? []) {
    if (item.system.quantity > 0) carried.add(nameKey(item.name)).add(nameKey(item.identifier));
  }
  return LIGHT_IDS.filter(id => carried.has(nameKey(ITEM_NAMES[id])) || carried.has(nameKey(lightLabel(id))));
}

export function activeLights(token) {
  const lights = token.flags?.[MODULE_ID]?.[LIGHTS_FLAG];
  return Array.isArray(lights) ? LIGHT_IDS.filter(id => lights.includes(id)) : [];
}

/** Lights the user can toggle. A lit one always counts, so it can be put out after its item is gone. */
export function availableLights(token, isGM) {
  if (isGM) return LIGHT_IDS;
  const usable = new Set([...heldLights(token.actor), ...activeLights(token)]);
  return LIGHT_IDS.filter(id => usable.has(id));
}

/** Players have one light at a time; GMs can add as many as they want. */
export function toggledLights(active, id, isGM) {
  if (active.includes(id)) return active.filter(other => other !== id);
  return isGM ? [...active, id] : [id];
}

export const toggleLight = (token, id) =>
  token.setFlag(MODULE_ID, LIGHTS_FLAG, toggledLights(activeLights(token), id, game.user.isGM));

/* ---------------------------------------- Canvas ---------------------------------------- */

const lit = new Map(); // Token placeable -> { key, sources: Map(light id -> PointLightSource) }

/** Create, update or remove a token's lights; returns whether anything changed. They are extra sources, so the token's own light is kept. */
function syncToken(token, force) {
  const { document } = token;
  if (token.isPreview) return false;
  const active = document.hidden ? [] : activeLights(document);
  if (!active.length) return removeToken(token);

  const { darknessLevel } = canvas.environment;
  const lights = active.map(id => [id, readLight(id)])
    .filter(([, light]) => darknessLevel >= light.darkness.min && darknessLevel <= light.darkness.max);
  const { x, y, elevation } = document.getLightOrigin();
  const place = { x, y, elevation, level: document.level, rotation: document.rotation, externalRadius: token.externalRadius };
  // refreshToken also fires when nothing about the light changed, and refreshing vision there would never end.
  const key = JSON.stringify([place, lights.map(([id]) => id)]);
  const entry = lit.get(token) ?? { sources: new Map() };
  if (!force && entry.key === key) return false;
  entry.key = key;
  lit.set(token, entry);

  for (const [id, source] of entry.sources) {
    if (lights.some(([other]) => other === id)) continue;
    source.destroy();
    entry.sources.delete(id);
  }
  for (const [id, light] of lights) {
    let source = entry.sources.get(id);
    if (!source) {
      source = new CONFIG.Canvas.lightSourceClass({ sourceId: `${MODULE_ID}.${document.id}.${id}`, object: token });
      entry.sources.set(id, source);
    }
    source.initialize({
      ...light.toObject(false),
      ...place,
      dim: token.getLightRadius(Math.max(light.dim, light.bright)),
      bright: token.getLightRadius(light.bright)
    });
    source.add();
  }
  return true;
}

function removeToken(token) {
  const entry = lit.get(token);
  if (!entry) return false;
  lit.delete(token);
  for (const source of entry.sources.values()) source.destroy();
  return true;
}

const refresh = changed => {
  if (changed && canvas.ready) canvas.perception.update({ refreshLighting: true, refreshVision: true });
};
const syncAll = force => (canvas.tokens?.placeables ?? []).map(token => syncToken(token, force)).some(Boolean);

/** The GM changed the light options. */
export const relight = () => canvas.ready && game.settings.get(MODULE_ID, "enabled") && refresh(syncAll(true));

/** Call on init, before the first canvas is drawn. */
export function registerLightOnDemand() {
  Hooks.on("initializeLightSources", () => { syncAll(true); }); // first draw, and when walls change; core refreshes after it
  Hooks.on("initializeCanvasEnvironment", () => canvas.ready && refresh(syncAll())); // darkness range
  for (const hook of ["drawToken", "refreshToken"]) Hooks.on(hook, token => canvas.ready && refresh(syncToken(token)));
  Hooks.on("updateToken", document => document.rendered && canvas.ready && refresh(syncToken(document.object)));
  Hooks.on("destroyToken", token => refresh(removeToken(token)));
}
