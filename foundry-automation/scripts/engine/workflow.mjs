import { checkActivityConsumption, consumeSelected, doseState, dosesConsumed, readActivityProfile } from "./validation.mjs";

const OUTCOME = {
  "removed": ["info", "Outcome.Removed"],
  "already-conscious": ["info", "Outcome.NotUnconscious"],
  "condition-persisted": ["warn", "Outcome.Persisted"],
  "permission-denied": ["warn", "Outcome.Permission"]
};

/**
 * dnd5e activity hook handlers. Hooks fire only on the initiating client, so one writer per use.
 * Correlation: dnd5e passes the same usageConfig object through every hook of one use() call,
 * so it keys the pending context. WeakMap entries for cancelled uses are garbage-collected.
 *
 * deps: { profiles, getTargets(), resolveUuid(uuid), notify(level, key, data), log(...args) }
 */
export function createWorkflow({ profiles, getTargets, resolveUuid, notify, log = () => {} }) {
  const pending = new WeakMap();

  function preUse(activity, usageConfig) {
    const item = activity?.item;
    const profileId = item && readActivityProfile(item.flags, activity.id, profiles);
    if (!profileId) return;
    const check = checkActivityConsumption(activity);
    if (!check.ok) return block("Outcome.NeedsDose");
    const targets = Array.from(getTargets());
    if (targets.length !== 1 || !targets[0]?.actor) return block("Outcome.ExactlyOne");
    const [token] = targets;
    // shortcut: unowned targets are blocked before payment; GM review route is not implemented yet.
    if (!token.actor.isOwner) return block("Outcome.Permission");
    pending.set(usageConfig, {
      profile: profiles.get(profileId),
      itemId: item.id,
      index: check.index,
      baseline: doseState(item),
      targetUuid: token.document.uuid,
      targetName: token.name,
      paid: false
    });
    log("prepared", activity.uuid, token.document.uuid);
  }

  function preConsume(activity, usageConfig) {
    const ctx = pending.get(usageConfig);
    if (!ctx) return;
    if (consumeSelected(usageConfig.consume, ctx.index)) return;
    pending.delete(usageConfig);
    return block("Outcome.NeedsDose");
  }

  function postConsume(activity, usageConfig, messageConfig, updates) {
    const ctx = pending.get(usageConfig);
    if (!ctx) return;
    ctx.paid = dosesConsumed(ctx.baseline, ctx.itemId, updates) === 1;
    log("payment", ctx.paid, updates);
  }

  async function postUse(activity, usageConfig) {
    const ctx = pending.get(usageConfig);
    if (!ctx) return;
    pending.delete(usageConfig); // delete before await: a replayed hook finds nothing
    if (!ctx.paid) return void notify("error", "Outcome.Failed");
    const target = resolveUuid(ctx.targetUuid)?.actor;
    if (!target) return void notify("error", "Outcome.Failed");
    try {
      const { status } = await ctx.profile.execute({ target });
      const [level, key] = OUTCOME[status] ?? ["error", "Outcome.Failed"];
      notify(level, key, { target: ctx.targetName });
    } catch (err) {
      console.error(err);
      notify("error", "Outcome.Failed");
    }
  }

  function block(key) {
    notify("warn", key);
    return false;
  }

  return { preUse, preConsume, postConsume, postUse };
}
