import { bandage } from "../profiles/bandage.mjs";

/** Fixed allowlist of profiles. Flags only reference these ids; no stored code. */
export const profiles = new Map([[bandage.id, bandage]]);
