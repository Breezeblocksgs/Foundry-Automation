/**
 * Foundry keeps one list of targets per user. This remembers one per token, and swaps the user's list with the token
 * they select. `current` reads the user's target ids, `apply` replaces them, `changed` runs after anything changes.
 */
export function createTargetMemory({ current, apply, changed }) {
  const targets = new Map();
  let active = null;
  let swapping = false; // Foundry reports each target of a swap on its own

  const swap = ids => {
    swapping = true;
    try {
      apply(ids);
    } finally {
      swapping = false;
    }
  };

  const memory = {
    /** Id of the token whose targets the user has now: the last one selected, also after it is released. */
    get active() { return active; },
    of: id => targets.get(id) ?? [],
    all: () => [...targets].filter(([, ids]) => ids.length),

    /** The user's targets changed. */
    record() {
      if (swapping) return;
      if (active) targets.set(active, current());
      changed();
    },

    select(id) {
      if (!id || id === active) return;
      // What was targeted before any token was selected belongs to the first one.
      if (active) swap(memory.of(id));
      active = id;
      memory.record();
    },

    remove(id, target) {
      const left = memory.of(id).filter(other => other !== target);
      if (id === active) swap(left);
      targets.set(id, left);
      changed();
    },

    /** A token left the scene. */
    forget(id) {
      if (id === active) {
        swap([]);
        active = null;
      }
      targets.delete(id);
      for (const [other, ids] of targets) targets.set(other, ids.filter(target => target !== id));
      changed();
    },

    reset() {
      targets.clear();
      active = null;
      changed();
    }
  };
  return memory;
}
