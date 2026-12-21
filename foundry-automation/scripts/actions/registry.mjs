import { removeConditions } from "./remove-conditions.mjs";

/**
 * Allowlist of automation action types. Flags only reference these ids; no stored code.
 * To add a feature: write one file exporting an action type (see remove-conditions.mjs) and add it here.
 *
 * Action type shape:
 *   id, label                       stable id stored in flags, i18n key for the picker
 *   defaults()                      config for a newly added action
 *   sanitize(raw) -> config | null  pure; drops anything unexpected from stored/relayed data
 *   renderConfig(action) -> HTML    inputs use data-field, never name (the activity form must ignore them)
 *   readConfig(element) -> config   reads those inputs back
 *   execute(actor, action) -> result
 *   summarize(result) -> [level, i18nKey, data]
 */
export const actionTypes = new Map([removeConditions].map(t => [t.id, t]));
