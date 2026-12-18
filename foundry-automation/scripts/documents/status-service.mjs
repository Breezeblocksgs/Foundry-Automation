const UNCONSCIOUS = "unconscious";

/**
 * Set-inactive (never blind toggle) the Unconscious status. If another effect or rule still
 * imposes it, it stays and we report that instead of deleting unrelated effects.
 */
export async function removeUnconscious(actor) {
  if (!actor?.isOwner) return { status: "permission-denied" };
  if (!actor.statuses.has(UNCONSCIOUS)) return { status: "already-conscious" };
  await actor.toggleStatusEffect(UNCONSCIOUS, { active: false });
  if (actor.statuses.has(UNCONSCIOUS)) return { status: "condition-persisted" };
  return { status: "removed" };
}
