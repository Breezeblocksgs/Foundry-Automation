import { readActivityActions, recipientMode } from "./validation.mjs";

/**
 * dnd5e activity hook handlers. Hooks fire only on the initiating client, so one writer per use.
 * Correlation: dnd5e passes the same usageConfig object through every hook of one use() call,
 * so it keys the pending context. WeakMap entries for cancelled uses are garbage-collected.
 *
 * deps: { actionTypes, getTargets(), resolveUuid(uuid), relay(request) -> result, notify(level, key, data), log(...args) }
 * relay runs an action on an actor this user does not own, via the GM (see socket.mjs).
 */
export function createWorkflow({ actionTypes, getTargets, resolveUuid, relay, notify, log = () => {} }) {
  const pending = new WeakMap();

  const readTargets = () => Array.from(getTargets()).filter(t => t?.actor).map(t => ({ uuid: t.document.uuid, name: t.name }));

  function preUse(activity, usageConfig) {
    const item = activity?.item;
    const actions = item ? readActivityActions(item.flags, activity.id, actionTypes) : [];
    if (!actions.length) return;
    // An area is placed after this point, and only then are its targets known.
    const waitsForArea = recipientMode(activity) !== "self" && !!activity.target?.template?.type;
    const recipients = recipientMode(activity) === "self"
      ? (item.actor ? [{ uuid: item.actor.uuid, name: item.actor.name }] : [])
      : waitsForArea ? null : readTargets();
    if (recipients && !recipients.length) {
      notify("warn", "Outcome.NoTargets");
      return false;
    }
    pending.set(usageConfig, { itemUuid: item.uuid, activityId: activity.id, actions, recipients });
    log("prepared", activity.uuid, actions);
  }

  async function postUse(activity, usageConfig) {
    const ctx = pending.get(usageConfig);
    if (!ctx) return;
    pending.delete(usageConfig); // delete before await: a replayed hook finds nothing
    ctx.recipients ??= readTargets();
    if (!ctx.recipients.length) return void notify("warn", "Outcome.NoTargets");
    for (const [index, action] of ctx.actions.entries()) {
      const type = actionTypes.get(action.type);
      for (const recipient of ctx.recipients) {
        await apply(ctx, index, action, type, recipient);
      }
    }
  }

  async function apply(ctx, index, action, type, { uuid, name }) {
    try {
      const doc = resolveUuid(uuid);
      const actor = doc?.actor ?? doc; // token document or actor
      if (!actor) return void notify("error", "Outcome.Failed", { target: name });
      const result = actor.isOwner
        ? await type.execute(actor, action)
        : await relay({ itemUuid: ctx.itemUuid, activityId: ctx.activityId, index, targetUuid: uuid });
      log("applied", action.type, uuid, result);
      const [level, key, data] = type.summarize(result);
      notify(level, key, { ...data, target: name });
    } catch (err) {
      console.error(err);
      notify(err.notifyLevel ?? "error", err.notifyKey ?? "Outcome.Failed", { target: name });
    }
  }

  return { preUse, postUse };
}
