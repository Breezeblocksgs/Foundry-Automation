import { MODULE_ID, I18N } from "../constants.mjs";
import { registerRadiusGizmos } from "./radius-gizmo.mjs";

export const SOUND_FLAG = "sound";
const CHANNEL = `module.${MODULE_ID}`;
const MIN_FOUNDRY = "14.368"; // first version where a PointSoundSource plays without an AmbientSound behind it

const EFFECT = { type: "", intensity: 5 };
const DEFAULTS = {
  enabled: false, continuous: true, path: "", radius: 30, showRadius: false, volume: 0.5, easing: true, walls: true,
  darkness: { min: 0, max: 1 }, effects: { base: EFFECT, muffled: EFFECT }
};

/** Sound settings of a token (or prototype token), complete with defaults. */
export function readSound(token) {
  const flag = token?.flags?.[MODULE_ID]?.[SOUND_FLAG] ?? {};
  return {
    ...DEFAULTS,
    ...flag,
    darkness: { ...DEFAULTS.darkness, ...flag.darkness },
    effects: { base: { ...EFFECT, ...flag.effects?.base }, muffled: { ...EFFECT, ...flag.effects?.muffled } }
  };
}

export const hasSound = token => {
  const { enabled, path } = readSound(token);
  return !!(enabled && path);
};

/** Should the token be emitting its sound right now? Same rules as an ambient sound: not hidden, and in its darkness range. */
export function isEmitting(token, darkness) {
  if (!token?.flags?.[MODULE_ID]?.[SOUND_FLAG]?.enabled || token.hidden) return false;
  const sound = readSound(token);
  return !!(sound.path && sound.continuous && sound.radius > 0)
    && darkness >= sound.darkness.min && darkness <= sound.darkness.max;
}

const sources = new Map(); // Token placeable -> PointSoundSource
const refreshSounds = () => canvas.perception.update({ refreshSounds: true });

/** Create, update or remove the sound source of a token on the canvas. */
function syncSource(token) {
  if (token.isPreview) return;
  const { document } = token;
  let source = sources.get(token);
  if (!isEmitting(document, canvas.environment.darknessLevel)) {
    if (source) removeSource(token);
    return;
  }
  const { path, radius, volume, easing, walls, effects } = readSound(document);
  const { x, y, elevation } = document.getSoundOrigin();
  // No object: core would treat it as an AmbientSound.
  source ??= new CONFIG.Canvas.soundSourceClass({ sourceId: `${MODULE_ID}.${document.id}`, object: null });
  sources.set(token, source);
  const newEffects = JSON.stringify(source.data.effects) !== JSON.stringify(effects);
  source.initialize({
    x, y, elevation, level: document.level, path, volume, easing, walls, effects,
    radius: radius * canvas.dimensions.distancePixels
  });
  if (newEffects) source.resetEffects();
  source.add();
  refreshSounds();
}

function removeSource(token) {
  const source = sources.get(token);
  if (!source) return;
  sources.delete(token);
  source.destroy(); // also stops its audio
  if (canvas.ready) refreshSounds();
}

/** refreshToken fires on every frame of a move; only a new position matters here. */
function followToken(token) {
  const source = sources.get(token);
  if (!source) return;
  const { x, y, elevation } = token.document.getSoundOrigin();
  const { level } = token.document;
  if (source.data.x === x && source.data.y === y && source.data.elevation === elevation && source.data.level === level) return;
  source.initialize({ x, y, elevation, level });
  refreshSounds();
}

/** Play the sound once, on this client, from where the token stands. */
function playHere(token) {
  if (!hasSound(token) || !canvas.ready || token.parent?.id !== canvas.scene.id) return;
  const { path, radius, volume, easing, walls, effects } = readSound(token);
  // shortcut: a sound played once stays where it started, follow the token if long sounds on moving tokens matter.
  canvas.sounds.playAtPosition(path, token.getSoundOrigin(), radius, {
    volume, easing, walls, baseEffect: effects.base, muffledEffect: effects.muffled, sourceData: { level: token.level }
  }).catch(err => console.error(`${MODULE_ID} |`, err));
}

/** Socket: the settings come from the token itself, and the sender must own it. */
export function onPlayMessage(message, senderId, play = playHere) {
  if (message?.kind !== "playSound" || typeof message.tokenUuid !== "string") return;
  const token = fromUuidSync(message.tokenUuid);
  const sender = game.users.get(senderId);
  if (token?.documentName === "Token" && sender && token.testUserPermission(sender, "OWNER")) play(token);
}

/** Ask, then play the token's sound once for everyone who can hear it. */
export async function promptPlay(token) {
  const play = await foundry.applications.api.DialogV2.confirm({
    window: { title: `${I18N}.Sound.PlayTitle`, icon: "fa-solid fa-volume-high" },
    content: `<p>${foundry.utils.escapeHTML(game.i18n.format(`${I18N}.Sound.PlayPrompt`, { token: token.name }))}</p>`
  });
  if (!play) return;
  game.socket.emit(CHANNEL, { kind: "playSound", tokenUuid: token.uuid });
  playHere(token);
}

/** Call on init, before the first canvas is drawn. */
export function registerTokenSounds() {
  Hooks.once("ready", () => game.socket.on(CHANNEL, (message, senderId) => onPlayMessage(message, senderId)));
  if (foundry.utils.isNewerVersion(MIN_FOUNDRY, game.version)) {
    console.warn(`${MODULE_ID} | continuous token sounds and their radius need Foundry ${MIN_FOUNDRY} or newer`);
    return;
  }
  const syncAll = () => canvas.tokens?.placeables.forEach(syncSource);
  Hooks.on("initializeSoundSources", syncAll); // first draw, and when walls change
  // Fires on every frame of a darkness transition; only tokens that start or stop emitting matter here.
  Hooks.on("initializeCanvasEnvironment", () => {
    if (!canvas.ready) return;
    const { darknessLevel } = canvas.environment;
    for (const token of canvas.tokens.placeables) {
      if (sources.has(token) !== isEmitting(token.document, darknessLevel)) syncSource(token);
    }
  });
  Hooks.on("drawToken", token => canvas.ready && syncSource(token));
  Hooks.on("refreshToken", followToken);
  Hooks.on("updateToken", document => document.rendered && syncSource(document.object));
  Hooks.on("destroyToken", removeSource);
  registerRadiusGizmos();
}
