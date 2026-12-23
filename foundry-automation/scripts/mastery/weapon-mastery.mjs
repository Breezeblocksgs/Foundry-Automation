import { MODULE_ID, I18N } from "../constants.mjs";
import { relayError } from "../engine/socket.mjs";

/** NPC flag set from the sheet: { value: { [mastery]: boolean } }. */
export const NPC_FLAG = "npcMastery";

const KEY = `${I18N}.Mastery`;
const SAVE_OUTCOMES = ["Resisted", "Toppled"];
const PUSHABLE_SIZES = new Set(["tiny", "sm", "med", "lg"]);

const isOffhand = mode => !!mode?.endsWith("offhand");
const flagOf = doc => doc?.flags?.[MODULE_ID] ?? {};

/** Masteries an NPC can use. dnd5e only tracks them for characters, by weapon. */
export function npcMasteries(actor) {
  if (actor?.type !== "npc") return [];
  const chosen = flagOf(actor)[NPC_FLAG]?.value ?? {};
  return Object.keys(CONFIG.DND5E.weaponMasteries).filter(key => chosen[key] === true);
}

/* ---------------------------------------- Rules (pure) ---------------------------------------- */

/** Stored targets a mastery applies to. When this user may not see hits and misses, every target is returned. */
export function eligibleTargets(mastery, targets, resultsVisible) {
  if (!resultsVisible || mastery === "nick") return targets;
  return targets.filter(t => (mastery === "graze") === t.isMiss);
}

/** Should an attack post a reminder? `used` holds the once-per-turn masteries already spent this turn. */
export function shouldRemind({ mastery, mode, targets, resultsVisible, used = [] }) {
  if (!(mastery in MASTERIES) || used.includes(mastery)) return false;
  if (mastery === "nick") return !isOffhand(mode);
  return !targets.length || eligibleTargets(mastery, targets, resultsVisible).length > 0;
}

export function toppleDC(mod, prof) {
  return 8 + mod + prof;
}

/**
 * Top-left positions of a push straight away from a point, one per step, nearest first.
 * Square grids count a diagonal step as one space, as D&D does; other grids use the real distance.
 */
export function pushPath({ from, center, position, grid, distance }) {
  const dx = center.x - from.x;
  const dy = center.y - from.y;
  const length = grid.isSquare ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy);
  if (!length) return [];
  const steps = grid.isGridless ? 2 : Math.max(1, Math.round(distance / grid.distance));
  const step = grid.isGridless ? (distance / grid.distance) * grid.size / steps : grid.size;
  return Array.from({ length: steps }, (_, i) => ({
    x: position.x + (dx / length) * step * (i + 1),
    y: position.y + (dy / length) * step * (i + 1)
  }));
}

/* ---------------------------------------- Effects on one target ---------------------------------------- */

/** Replaces any earlier effect of the same mastery: none of them stack. */
async function applyEffect(actor, { attacker, kind, expiry, img, changes = [], target }) {
  const same = actor.effects.filter(e => flagOf(e).masteryEffect === kind && flagOf(e).target === target);
  if (same.length) await actor.deleteEmbeddedDocuments("ActiveEffect", same.map(e => e.id));
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: `${CONFIG.DND5E.weaponMasteries[kind].label} (${attacker.name})`,
    img,
    origin: attacker.uuid,
    description: `<p>${game.i18n.localize(`${KEY}.Hint.${kind}`)}</p>`,
    duration: { value: null, expiry },
    system: { changes },
    flags: { [MODULE_ID]: target ? { masteryEffect: kind, target } : { masteryEffect: kind } }
  }]);
}

const feet = (value, units) => dnd5e.utils.convertLength(value, "ft", { to: units, legacy: false }).value;

async function graze({ message, attacker, actor }) {
  const item = message.getAssociatedItem();
  const amount = attacker.system.abilities[message.system.ability]?.mod ?? 0;
  if (!item || amount <= 0) return { key: "NoDamage", level: "warn" };
  const type = item.getFlag("dnd5e", `last.${message.system.activity?.id}.damageType`)?.[0]
    ?? item.system.damage?.base?.types?.first();
  const properties = new Set(Array.from(item.system.properties).filter(p => CONFIG.DND5E.itemProperties[p]?.isPhysical));
  await actor.applyDamage([{ value: amount, type, properties }]);
  return { key: "Grazed", data: { amount, type: CONFIG.DND5E.damageTypes[type]?.label ?? "" } };
}

async function push({ message, actor, token }) {
  const source = message.getAssociatedToken();
  if (!source || !token || source.parent !== token.parent) return { key: "PushNoToken", level: "warn" };
  if (!PUSHABLE_SIZES.has(actor.system.traits?.size)) return { key: "PushTooLarge", level: "warn" };
  if (!token.object) return { key: "PushScene", level: "warn" }; // walls can only be tested on the viewed scene
  const { grid } = token.parent;
  const start = token._source;
  let destination;
  for (const point of pushPath({
    from: source.getCenterPoint(), center: token.getCenterPoint(), position: start, grid, distance: feet(10, grid.units || "ft")
  })) {
    const snapped = token.getSnappedPosition(point);
    const position = { x: Math.round(snapped.x), y: Math.round(snapped.y) };
    if (token.object.checkCollision(token.getMovementOrigin({ ...start, ...position }))) break;
    destination = position;
  }
  if (!destination) return { key: "PushBlocked", level: "warn" };
  await token.move({ ...destination, action: "displace" }, { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
  return { key: "Pushed" };
}

async function sap({ attacker, actor }) {
  await applyEffect(actor, {
    attacker, kind: "sap", expiry: "sourceStart", img: "icons/svg/downgrade.svg",
    changes: [{ key: "system.rolls.attack.mode", type: "add", value: -1 }]
  });
  return { key: "Applied" };
}

async function slow({ attacker, actor }) {
  await applyEffect(actor, {
    attacker, kind: "slow", expiry: "sourceStart", img: "icons/svg/net.svg",
    changes: [{
      key: "system.attributes.movement.bonus", type: "add",
      value: `-${feet(10, actor.system.attributes.movement?.units || "ft")}`
    }]
  });
  return { key: "Applied" };
}

/** Only asks: the save is rolled by whoever controls the target, from the message posted here. */
async function topple({ message, attacker, actor, token }) {
  if (actor.system.traits?.ci?.value?.has("prone")) return { key: "Immune", level: "warn" };
  const dc = toppleDC(attacker.system.abilities[message.system.ability]?.mod ?? 0, attacker.system.attributes.prof ?? 0);
  const name = token?.name ?? actor.name;
  const { speaker, whisper } = message.toObject();
  const owners = game.users.filter(u => actor.testUserPermission(u, "OWNER")).map(u => u.id);
  await ChatMessage.implementation.create({
    speaker,
    whisper: whisper.length ? Array.from(new Set([...whisper, ...owners])) : [], // a private attack must still reach the target
    content: `<p><strong>${CONFIG.DND5E.weaponMasteries.topple.label}</strong></p>
      <p>${game.i18n.format(`${KEY}.Hint.save`, { target: foundry.utils.escapeHTML(name) })}</p>`,
    flags: { [MODULE_ID]: { mastery: { kind: "save", target: (token ?? actor).uuid, name, dc } } }
  });
  return { key: "SaveRequested" };
}

/** The attacker's own effect, bound to one target. */
async function vex({ attacker, actor }) {
  await applyEffect(attacker, {
    attacker, kind: "vex", expiry: "sourceEnd", img: "icons/svg/target.svg", target: actor.uuid
  });
  return { key: "Applied" };
}

/** Masteries applied to each target. */
const ON_TARGET = { graze, push, sap, slow, topple, vex };
/** These never change the target from here, so they never need the GM. */
const LOCAL = new Set(["topple", "vex"]);
const MASTERIES = { ...ON_TARGET, cleave: null, nick: null };

function execute(message, attacker, targetUuid) {
  const doc = fromUuidSync(targetUuid, { strict: false });
  const actor = doc?.actor ?? doc;
  if (!actor?.system) throw relayError("Outcome.Failed");
  return ON_TARGET[message.system.mastery]({ message, attacker, actor, token: doc.actor ? doc : null });
}

/**
 * GM side. Everything but the target comes from the attack message, which the sender must have rolled for an actor
 * they own; the target must be one that attack was rolled against, if it was rolled against any.
 */
export function resolveMasteryRelay(request, senderId, { getUser, getMessage }) {
  const user = getUser(senderId);
  const message = getMessage(request?.messageId);
  const attacker = message?.type === "attack" ? message.getAssociatedActor() : null;
  const allowed = user && attacker?.testUserPermission(user, "OWNER") && message.author?.id === senderId
    && Object.hasOwn(ON_TARGET, message.system.mastery) && typeof request.targetUuid === "string"
    && (!message.system.targets.length || message.system.targets.some(t => t.token === request.targetUuid));
  if (!allowed) throw relayError("Outcome.Failed");
  return { message, attacker, targetUuid: request.targetUuid };
}

export async function handleMasteryRelay(request, senderId) {
  const { message, attacker, targetUuid } = resolveMasteryRelay(request, senderId, {
    getUser: id => game.users.get(id),
    getMessage: id => game.messages.get(id)
  });
  return execute(message, attacker, targetUuid);
}

/** GM side: closes a save request for a target's owner, who can't edit a message someone else posted. */
export async function handleSaveRelay(request, senderId) {
  const user = game.users.get(senderId);
  const message = game.messages.get(request?.messageId);
  const data = flagOf(message).mastery;
  const doc = data?.kind === "save" ? fromUuidSync(data.target, { strict: false }) : null;
  if (!user || !SAVE_OUTCOMES.includes(request.outcome) || !(doc?.actor ?? doc)?.testUserPermission(user, "OWNER")) {
    throw relayError("Outcome.Failed");
  }
  await message.setFlag(MODULE_ID, "mastery.done", request.outcome);
  return true;
}

/* ---------------------------------------- Once per turn ---------------------------------------- */

/** Identifies the current turn; null out of combat, where nothing is limited. */
function turnKey(actor) {
  const { combat } = game;
  return combat?.started && combat.getCombatantsByActor(actor).length
    ? `${combat.id}.${combat.round}.${combat.turn}` : null;
}

function usedThisTurn(actor) {
  const key = turnKey(actor);
  const used = flagOf(actor).masteryTurn;
  return key ? ["cleave", "nick"].filter(m => used?.[m] === key) : [];
}

/* ---------------------------------------- Chat ---------------------------------------- */

const notify = (key, data, level = "info") => ui.notifications[level](game.i18n.format(`${KEY}.${key}`, data ?? {}));

function postReminder(attack, { kind, title, weapons }) {
  const name = foundry.utils.escapeHTML(attack.system.item?.name ?? "");
  return ChatMessage.implementation.create({
    speaker: attack.toObject().speaker,
    whisper: attack.toObject().whisper,
    blind: attack.blind,
    content: `<p><strong>${title}</strong> (${name})</p><p>${game.i18n.localize(`${KEY}.Hint.${kind}`)}</p>`,
    flags: { [MODULE_ID]: { mastery: { attackId: attack.id, kind, weapons } } }
  });
}

/** Other equipped Light weapons, or the same one when carrying a stack of them. */
function nickWeapons(actor, itemId) {
  return actor.items.filter(i => i.type === "weapon" && i.system.equipped && i.system.properties.has("lgt")
    && (i.id !== itemId || i.system.quantity > 1) && i.system.activities.getByType("attack").length)
    .map(i => ({ id: i.id, name: i.name }));
}

async function onAttackMessage(message, _options, userId) {
  if (message.type !== "attack" || userId !== game.user.id) return;
  const actor = message.getAssociatedActor();
  if (!actor) return;
  const { mastery, mode, targets } = message.system;

  // This attack spends Sap on the attacker, and Vex against the creatures it was rolled at.
  const spent = actor.effects.filter(e => {
    const { masteryEffect, target } = flagOf(e);
    return masteryEffect === "sap" || (masteryEffect === "vex" && targets.some(t => t.actor === target));
  });
  if (spent.length) await actor.deleteEmbeddedDocuments("ActiveEffect", spent.map(e => e.id));

  await game.dice3d?.waitFor3DAnimationByMessageID(message.id); // don't reveal the result before Dice So Nice does

  // The reminder is as public as the attack, so a GM must not reveal a result that players cannot see.
  const resultsVisible = dnd5e.settings.attackRollVisibility !== "none" && message.isContentVisible;
  const evaluated = message.system.evaluatedTargets;
  if (flagOf(message).extraAttack && (!resultsVisible || !evaluated.length || evaluated.some(t => !t.isMiss))) {
    await postReminder(message, { kind: "damage", title: game.i18n.localize(`${KEY}.ExtraAttack`) });
  }
  const used = usedThisTurn(actor);
  if (flagOf(message).extraAttack) used.push(flagOf(message).extraAttack);
  if (!shouldRemind({ mastery, mode, targets: evaluated, resultsVisible, used })) return;
  const { label, reference } = CONFIG.DND5E.weaponMasteries[mastery];
  await postReminder(message, {
    kind: mastery,
    title: reference ? `@UUID[${reference}]{${label}}` : label,
    ...(mastery === "nick" ? { weapons: nickWeapons(actor, message.system.item?.id) } : {})
  });
}

/** Applies the mastery to every eligible target. Returns whether anything was done. */
async function applyToTargets(attack, attacker, relay) {
  const { system } = attack;
  const stored = eligibleTargets(system.mastery, system.evaluatedTargets, system.displayResult && attack.isContentVisible);
  const targets = system.targets.length
    ? stored.map(t => ({ uuid: t.token, name: t.name }))
    : Array.from(game.user.targets).filter(t => t.actor).map(t => ({ uuid: t.document.uuid, name: t.name }));
  if (!targets.length) return void ui.notifications.warn(`${I18N}.Outcome.NoTargets`, { localize: true });
  let done = false;
  for (const { uuid, name } of targets) {
    try {
      const doc = fromUuidSync(uuid, { strict: false });
      const own = LOCAL.has(system.mastery) || (doc?.actor ?? doc)?.isOwner;
      const { key, data, level } = own
        ? await execute(attack, attacker, uuid)
        : await relay({ handler: "mastery", messageId: attack.id, targetUuid: uuid });
      notify(key, { ...data, target: name, mastery: CONFIG.DND5E.weaponMasteries[system.mastery].label }, level);
      done ||= level !== "warn";
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications[err.notifyLevel ?? "error"](
        game.i18n.format(`${I18N}.${err.notifyKey ?? "Outcome.Failed"}`, { target: name }));
    }
  }
  return done;
}

/** Cleave or Nick: rolls the extra attack. Its damage comes from the message that attack posts. */
async function extraAttack(attack, attacker, kind, weaponId) {
  if (usedThisTurn(attacker).includes(kind)) return void notify("Used", {}, "warn");
  let activity = attack.getAssociatedActivity();
  if (kind === "nick") activity = attacker.items.get(weaponId)?.system.activities.getByType("attack")[0];
  else {
    const [target, ...others] = game.user.targets;
    if (!target || others.length || attack.system.targets.some(t => t.token === target.document.uuid)) {
      return void notify("CleaveTarget", {}, "warn");
    }
  }
  if (!activity) throw new Error("The weapon or its attack no longer exists");
  const rolls = await activity.rollAttack(kind === "nick" ? { attackMode: "offhand" } : {}, {}, {
    data: { flags: { [MODULE_ID]: { extraAttack: kind } } }
  });
  if (!rolls?.length) return false;
  const key = turnKey(attacker);
  if (key) await attacker.setFlag(MODULE_ID, `masteryTurn.${kind}`, key);
  return true;
}

/** Off-hand damage is exactly the rule for both extra attacks: no ability modifier unless it is negative. */
async function extraDamage(attack) {
  const activity = attack.getAssociatedActivity();
  if (!activity) throw new Error("The weapon or its attack no longer exists");
  const { ability, ammunitionItem: ammunition, mode } = attack.system;
  const isCritical = attack.rolls[0]?.isCritical;
  const rolls = await activity.rollDamage(
    { ability, ammunition, attackMode: isOffhand(mode) ? mode : "offhand", isCritical },
    isCritical ? { options: { defaultButton: "critical" } } : {}
  );
  return !!rolls?.length;
}

/** The target's owner rolls, with the usual dialog, and the result is applied to their own creature. */
async function rollSave(message, relay) {
  const { target, name, dc } = flagOf(message).mastery;
  const doc = fromUuidSync(target, { strict: false });
  const actor = doc?.actor ?? doc;
  if (!actor) throw new Error("The target no longer exists");
  const rolls = await actor.rollSavingThrow({ ability: "con", target: dc });
  if (!rolls?.length) return false; // dialog closed: still pending
  const outcome = rolls[0].total >= dc ? "Resisted" : "Toppled";
  if (outcome === "Toppled") await actor.toggleStatusEffect("prone", { active: true });
  notify(outcome, { target: name });
  if (message.isAuthor || game.user.isGM) await message.setFlag(MODULE_ID, "mastery.done", outcome);
  else {
    // The save already counts: without a GM the message just can't be marked, which must not offer a second roll.
    await relay({ handler: "masterySave", messageId: message.id, outcome })
      .catch(err => console.warn(`${MODULE_ID} |`, err));
  }
  return true;
}

async function onClick(message, button, weaponId, relay) {
  const { attackId, kind } = flagOf(message).mastery;
  button.disabled = true;
  let done = false;
  try {
    if (kind === "save") {
      done = await rollSave(message, relay);
      return;
    }
    const attack = game.messages.get(attackId);
    const attacker = attack?.getAssociatedActor();
    if (!attacker) throw new Error("The attack message or its actor no longer exists");
    if (kind === "damage") done = await extraDamage(attack);
    else if (kind in ON_TARGET) done = await applyToTargets(attack, attacker, relay);
    else done = await extraAttack(attack, attacker, kind, weaponId);
    if (done) await message.setFlag(MODULE_ID, "mastery.done", true);
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    notify("Failed", {}, "error");
  } finally {
    if (!done) button.disabled = false;
  }
}

function onRenderMessage(message, html, relay) {
  const data = flagOf(message).mastery;
  const content = data && html.querySelector(".message-content");
  if (!content || !message.isContentVisible) return;
  const footer = document.createElement("div");
  footer.className = "foundry-automation-mastery";
  const saver = data.kind === "save" ? fromUuidSync(data.target, { strict: false }) : null;
  const canUse = data.kind === "save" ? (saver?.actor ?? saver)?.isOwner : message.isAuthor || game.user.isGM;
  if (data.done) footer.textContent = game.i18n.format(`${KEY}.${data.kind === "save" ? data.done : "Done"}`, { target: data.name });
  else if (canUse) {
    if (data.kind === "nick" && !data.weapons?.length) footer.textContent = game.i18n.localize(`${KEY}.NickNoWeapon`);
    for (const weapon of data.kind === "nick" ? data.weapons ?? [] : [{}]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = game.i18n.format(`${KEY}.Button.${data.kind}`, { weapon: weapon.name });
      button.addEventListener("click", () => onClick(message, button, weapon.id, relay));
      footer.append(button);
    }
  }
  content.append(footer);
}

/**
 * NPCs: hands dnd5e the weapon's mastery when the NPC has it, so the attack is recorded as a character's would be.
 * Vex: advantage when the only target is the vexed creature.
 */
export function onPreRollAttack(config, _dialog, message) {
  const item = config.subject?.item;
  if (item?.type === "weapon" && npcMasteries(config.subject.actor).includes(item.system.mastery)) {
    config.mastery = item.system.mastery;
  }
  const targets = message?.data?.system?.targets ?? [];
  const roll = config.rolls?.[0];
  if (!roll || targets.length !== 1) return;
  const vexed = config.subject?.actor?.effects.some(e => e.active && flagOf(e).masteryEffect === "vex"
    && flagOf(e).target === targets[0].actor);
  if (vexed) (roll.options ??= {}).advantage = true;
}

export function registerWeaponMastery(relay) {
  Hooks.on("createChatMessage", onAttackMessage);
  Hooks.on("renderChatMessageHTML", (message, html) => onRenderMessage(message, html, relay));
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
}
