import { readActivityActions } from "./validation.mjs";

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

  function preUse(activity, usageConfig) {
    const item = activity?.item;
    const actions = item ? readActivityActions(item.flags, activity.id, actionTypes) : [];
    if (!actions.length) return;
    const targets = Array.from(getTargets()).filter(t => t?.actor);
    if (!targets.length && actions.some(a => a.affects === "targets")) {
      notify("warn", "Outcome.NoTargets");
      return false;
    }
    pending.set(usageConfig, {
      itemUuid: item.uuid,
      activityId: activity.id,
      actions,
      self: item.actor ? [{ uuid: item.actor.uuid, name: item.actor.name }] : [],
      targets: targets.map(t => ({ uuid: t.document.uuid, name: t.name }))
    });
    log("prepared", activity.uuid, actions);
  }

  async function postUse(activity, usageConfig) {
    const ctx = pending.get(usageConfig);
    if (!ctx) return;
    pending.delete(usageConfig); // delete before await: a replayed hook finds nothing
    for (const [index, action] of ctx.actions.entries()) {
      const type = actionTypes.get(action.type);
      for (const recipient of action.affects === "self" ? ctx.self : ctx.targets) {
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
