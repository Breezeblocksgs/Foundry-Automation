import { removeUnconscious } from "../documents/status-service.mjs";

export const bandage = {
  id: "bandage.remove-unconscious",
  label: "FOUNDRY_AUTOMATION.Profile.Bandage",
  execute: ({ target }) => removeUnconscious(target)
};
