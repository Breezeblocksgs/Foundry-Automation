import { MODULE_ID } from "../constants.mjs";
import { readActivityActions, recipientMode } from "./validation.mjs";

const CHANNEL = `module.${MODULE_ID}`;
const TIMEOUT_MS = 15000;

export function relayError(notifyKey, notifyLevel = "error") {
  return Object.assign(new Error(notifyKey), { notifyKey, notifyLevel });
}

/**
 * GM side, pure. The action comes from the item's own flags, never from the request, and the sender
 * must own the item's actor. Trusts the item's flags: on a trusted table, players can author flags on items they own.
 */
export function resolveRelay(request, senderId, { getUser, resolveUuid, actionTypes }) {
  const user = getUser(senderId);
  const item = typeof request?.itemUuid === "string" ? resolveUuid(request.itemUuid) : null;
  if (!user || !item?.actor?.testUserPermission(user, "OWNER")) throw relayError("Outcome.Failed");
  const action = readActivityActions(item.flags, request.activityId, actionTypes)[request.index];
  // Self-targeted activities only affect the user's own actor, which never needs the GM.
  if (!action || recipientMode(item.system?.activities?.get(request.activityId)) !== "targets") throw relayError("Outcome.Failed");
  const doc = typeof request.targetUuid === "string" ? resolveUuid(request.targetUuid) : null;
  const actor = doc?.actor ?? doc;
  if (!actor) throw relayError("Outcome.Failed");
  return { actor, action, type: actionTypes.get(action.type) };
}

/**
 * Registers the socket listener; returns relay(request) -> Promise<result>.
 * handlers: extra GM-side request kinds, { [request.handler]: async (request, senderId) -> result }.
 */
export function registerSocket(actionTypes, handlers = {}) {
  const waiting = new Map();

  game.socket.on(CHANNEL, async (message, senderId) => {
    if (message?.kind === "request") {
      if (!game.users.activeGM?.isSelf) return; // exactly one GM handles each request
      let reply;
      try {
        const name = message.request?.handler;
        if (Object.hasOwn(handlers, name)) reply = { result: await handlers[name](message.request, senderId) };
        else {
          const { actor, action, type } = resolveRelay(message.request, senderId, {
            getUser: id => game.users.get(id),
            resolveUuid: uuid => fromUuidSync(uuid),
            actionTypes
          });
          reply = { result: await type.execute(actor, action) };
        }
      } catch (err) {
        console.error(`${MODULE_ID} |`, err);
        reply = { error: err.notifyKey ?? "Outcome.Failed" };
      }
      game.socket.emit(CHANNEL, { kind: "response", id: message.id, userId: senderId, ...reply });
    } else if (message?.kind === "response" && message.userId === game.user.id) {
      const entry = waiting.get(message.id);
      if (!entry) return;
      waiting.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) entry.reject(relayError(message.error));
      else entry.resolve(message.result);
    }
  });

  return function relay(request) {
    if (!game.users.activeGM) return Promise.reject(relayError("Outcome.NoGM", "warn"));
    const id = foundry.utils.randomID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(relayError("Outcome.NoGM", "warn"));
      }, TIMEOUT_MS);
      waiting.set(id, { resolve, reject, timer });
      game.socket.emit(CHANNEL, { kind: "request", id, request });
    });
  };
}
