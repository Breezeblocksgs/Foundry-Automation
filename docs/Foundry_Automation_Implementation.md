# Foundry Automation — Implementation Specification

**Version:** 0.1.0 (MVP specification)  
**Module title:** Foundry Automation  
**Module ID / directory:** `foundry-automation`  
**Target:** Foundry VTT v14 (previously reported build 14.369) and the D&D5e game system 6.1.x.  
**Dependencies:** Foundry VTT and D&D5e only. No Midi-QOL, DAE, Item Macro, socketlib, or other add-on required.  
**Status:** Design and developer handoff, not an implemented or runtime-tested module.  
**Research baseline:** 18 December 2026.

## 1. Objective

Implement a native-first automation module that connects ordinary Foundry D&D5e item activities to additional game mechanics. The first supported automation is a Bandage which consumes one use through the D&D5e activity workflow and removes the Unconscious status from the targeted creature if present.

The module must load automatically for every client after being enabled in the world. Users should not run a setup macro each session, edit JavaScript to use an item, or install third-party automation packages.

Build the first feature as a small, demonstrable vertical slice. Separate the generic automation infrastructure from the bandage's rule so more consumables, magic items, spells, skills, class features and conditions can be supported later. Do not attempt to implement an entire combat automation engine in the MVP.

## 2. User story and acceptance behavior

As a player or GM, when I target a creature and activate a configured Bandage from my inventory, I want Foundry to expend exactly one bandage use and remove Unconscious from that creature if it has the condition.

### Required behavior

1. User controls the source actor and targets exactly one token (Foundry's Target tool or T; selecting/controlling one's own token does not make it the recipient).
2. User activates the Bandage's Apply Bandage activity using the ordinary item sheet or inventory UI.
3. Validate the configured activity, source actor, target and permissions before allowing consumption.
4. Delegate item use consumption to native D&D5e. Do not decrement uses a second time or manually delete an exhausted consumable.
5. Only after the specific activity has successfully activated with verified consumption of one item use, evaluate the automation.
6. If the recipient currently has the configured Unconscious status, remove that status (not the other conditions).
7. If not unconscious, consume the bandage normally and do nothing else. This is intentional; do not reject conscious creatures or refund them unless a future design changes the rule.
8. Produce a clear outcome notification; no fake success when the status remains or permission is denied.

### Explicit non-goals

- No HP restoration, temporary HP, death save reset, stabilization, teleportation, or action-economy enforcement beyond the activity's native implementation.
- Do not remove Dead, Prone, Stunned or any other status merely because Unconscious is present.
- Do not alter official D&D5e rules for the entire world. The Bandage is a custom/homebrew mechanic.
- No recurring damage, AI, arbitrary user-provided scripts, full workflow replacement or global patches.

### Homebrew knockout caveat

Unconscious may be produced automatically by 0 HP, another effect, or a game-system rule. Removing a discrete, removable status is not the same as overriding the condition's cause. If HP is 0 or another effect still imposes Unconscious, report that the condition persists or can return. Do not automatically raise HP to 1, change death saves, remove multi-status spell effects, or invent a knockout override. Request a separate rule decision if the campaign must allow conscious creatures at 0 HP.

## 3. Functional design

### 3.1 Configure the bandage using native item data

| Field | Required value |
|---|---|
| Item name (default) | Bandage |
| Type | Consumable |
| Item uses maximum | 1 per dose |
| Auto Destroy | Enabled for stackable single-use doses; verify exact stack behavior |
| Recovery | None |
| Activity display name | Apply Bandage |
| Activity type | Utility / Use |
| Activation | 1 Action (assumption; GM can edit) |
| Range | Touch (assumption; validate distance only when a supported rule is defined) |
| Target count/type | 1 creature |
| Duration | Instantaneous |
| Consumption target | Item Uses |
| Consumption amount | 1 |
| Consumption scaling | Disabled |
| Roll / applied effects | Not required |

Native consumption should be enabled and required for an automated use. If a native dialog allows opting out, prevent free status removal: block use before payment where a documented pre-consumption hook permits, otherwise do not execute the automation and explain why. Never return false from a post-consumption phase to pretend a spent resource was rolled back.

Maximum Uses means uses in the D&D5e item resource model; verify a stack of 3 bandages reduces by 1 dose and that the final dose is handled by native auto-destruction. Source item may no longer exist after its final use: capture origin metadata before consumption.

### 3.2 Associate automation with an item/activity

Do not use the display name as the runtime match. Items can be renamed, translated, copied and duplicated. Store explicit module flags on the Item and match the configured stable activity ID. For MVP, a flagged item supports one or more configured activities, each mapped to a deterministic supported action profile.

Example *conceptual* flags (module-owned schema, not D&D5e native schema):

```json
{
  "flags": {
    "foundry-automation": {
      "schemaVersion": 1,
      "activities": {
        "REPLACE_WITH_REAL_ACTIVITY_ID": {
          "enabled": true,
          "profile": "bandage.remove-unconscious"
        }
      }
    }
  }
}
```

Profile registry defines the action, allowed target cardinality, trigger and consumption policy; do not store arbitrary JS. Use item.getFlag/setFlag/unsetFlag (or document update of a narrowly scoped flag path). Validate IDs and profile keys. Read and preserve unrelated flags. Expose a GM-only configuration UI, and ensure players cannot use a self-authored flag to grant GM privileges. Foundry item ownership may permit players to edit their own items and flags; a flag is configuration, not an authorization credential.

### 3.3 Configuration UI

A minimal GM-facing configuration panel accessible from module settings, or a documented D&D5e item sheet extension, should support:
- Select an existing world/owned Item and one of its activities.
- Enable or disable automation for this activity.
- Select supported profile: **Bandage — Remove Unconscious**.
- Show read-only summary: one creature, requires one native item use, removes only Unconscious, no HP change.
- Validate that the selected activity is compatible and configured for exactly one Item Uses consumption.
- Save/remove configuration and confirm changes; names are display-only.
- Provide quick setup instructions for duplicated/compendium items.

If sheet extension points differ across target versions, prefer an ApplicationV2 settings panel rather than monkey-patching sheets. Use localized strings (EN and optionally PT-BR), native keyboard-friendly controls and scoped CSS. Read-only indicator for owning players is optional; no custom item overlay required. Show a GM-only setting for enable/disable and debug logging. Configuration must survive reload. Do not modify every matching item in the world automatically.

### 3.4 Effects and future profiles

Domain action protocol (internal, not a public RPC):

```text
AutomationProfile {
  id: string
  trigger: "activitySuccess"
  targetPolicy: exactlyOneCreature
  requiresNativeConsumption: { type: itemUses, amount: 1 }
  evaluate(context): outcome
  execute(context): result
}
```

MVP profile is narrowly fixed to the system status ID "unconscious". An extensible engine may support add/remove status, apply an existing Active Effect, conditional roll modifiers, item enchantments, and other target-specific actions in future versions, but do not expose those actions until they have their own validations and tests. No eval, Function constructor or arbitrary executable JSON. Keep each profile isolated.

## 4. Architecture and project layout

Use native modern ES modules (.mjs) and Node's built-in test runner for pure/unit tests unless the existing repository already has equivalent tooling.

```text
foundry-automation/
  module.json
  scripts/
    main.mjs
    constants.mjs
    settings.mjs
    hooks/activity-hooks.mjs
    system/dnd5e-adapter.mjs
    engine/registry.mjs
    engine/workflow.mjs
    engine/validation.mjs
    engine/ledger.mjs
    profiles/bandage.mjs
    documents/status-service.mjs
    permissions/authority.mjs
    ui/configuration.mjs
    ui/gm-review.mjs
  styles/foundry-automation.css
  templates/configuration.hbs
  lang/en.json
  lang/pt-BR.json
  tests/
    bandage.test.mjs
    workflow.test.mjs
    consumption.test.mjs
    permissions.test.mjs
    duplicate-events.test.mjs
  README.md
  CHANGELOG.md
  LICENSE
```

Only include files that are implemented; avoid placeholder modules. Use main.mjs for lifecycle and registration. Keep engine pure, adapter responsible for version-specific D&D5e reads, and status service responsible for public Foundry Document calls. No direct mutations of _source or system data. Manifest/packaging and namespacing follow the official v14 package interface.

### Draft module.json (verify exact relationships schema against target and fill real authorship before release)

```json
{
  "id": "foundry-automation",
  "type": "module",
  "title": "Foundry Automation",
  "description": "Native activity-driven automation for D&D 5e items and effects.",
  "version": "0.1.0",
  "compatibility": {
    "minimum": "14"
  },
  "relationships": {
    "systems": [
      {
        "id": "dnd5e",
        "type": "system",
        "compatibility": {
          "minimum": "6.1.0"
        }
      }
    ]
  },
  "esmodules": ["scripts/main.mjs"],
  "styles": ["styles/foundry-automation.css"],
  "languages": [
    {"lang": "en", "name": "English", "path": "lang/en.json"},
    {"lang": "pt-BR", "name": "Português (Brasil)", "path": "lang/pt-BR.json"}
  ]
}
```

Do not set verified until runtime matrix passes. Initial tested support should be the actual installed v14 build and exact dnd5e 6.1.x patch, not every hypothetical future 6.x version. Runtime feature-detect and warn/disable unsupported adapters rather than guessing. No external manifest/download URLs until user authorizes publication. No custom socket required for the MVP owned-target route or persisted GM-review workflow.

## 5. Lifecycle and native integration

### 5.1 Setup

- Top-level imports contain no world-dependent side effects.
- On init, register world settings, localization, and configuration panel.
- On ready, check game.system.id, exact versions, supported APIs and enabled setting; register recurring hooks exactly once per client. Keep hook handles and teardown for development/reload.
- Register the supported profiles once and log a concise initialization result.
- Keep pending activations bounded and clear stale state when scene changes, source/target disappears or dialog is cancelled.

### 5.2 D&D5e activity hooks

The official 6.1 wiki lists these extension points:
- dnd5e.preUseActivity(activity, usageConfig, dialogConfig, messageConfig): before configuration; supports cancellation.
- dnd5e.preActivityConsumption / dnd5e.activityConsumption: investigate exact signatures and whether used to enforce or inspect actual consumption selections.
- dnd5e.postActivityConsumption(activity, usageConfig, messageConfig, updates): consumption callback; determine exact committed-update timing by source and runtime inspection.
- dnd5e.postUseActivity(activity, usageConfig, results): final activity result; not alone proof consumption happened.
- dnd5e.preCreateUsageMessage / postCreateUsageMessage: optional native chat card correlation.
- Foundry createChatMessage(document, options, userId): committed document event for optional cross-client review; confirm runtime audience and visibility.

Do not use private methods or legacy item.roll hooks. Inspect installed system package/version and trace these events in a disposable world before implementation. Confirm which client fires each hook, whether cancellation and results truly indicate success, whether repeated use shares activity instances, and the exact consumption data shape. No guessed field names in production. If the adapter cannot verify a one-dose consumption, fail closed and show a diagnostic.

### 5.3 Workflow (design pseudocode)

```text
PRE USE:
  if activity has no enabled module profile: return
  verify source ownership, profile, selected target and stage permission
  require exactly one valid token actor
  take immutable snapshot (source/target UUIDs, activity ID, item UUID,
    configured profile, item resource baseline, per-use correlation ID)
  register pending context scoped to the originating invocation
  if validation fails: notify and cancel via documented pre-hook

BEFORE CONSUMPTION:
  correlate the specific invocation
  verify selected native consumption includes exactly one item use
  verify target still resolves and permission path is available
  cancel before resource commitment if unsupported/bypassed

AFTER NATIVE CONSUMPTION:
  mark context with evidence of correct native consumption
  do not apply status yet, or veto/rollback resource here

POST USE:
  find exact pending invocation, check successful activation + payment evidence
  re-resolve target using captured token UUID, not current game.user.targets
  check deduplication, target existence, ownership and pending context
  route to authorized local executor or GM review/approved authority
  check current unconscious status
  apply profile once; report result; finalize context and receipt
  expire cancelled/stale contexts; do not apply or consume again
```

Use a unique per-use correlation mechanism backed by verified hook configuration/result identity, not merely item name, source item UUID or a WeakMap keyed by shared activity without concurrency protection. Source item may be removed by native consumption. Preserve snapshot until workflow finalizes. Do not globally scan all actors after every action. Explicitly guard simultaneous requests for the same source resource pool where needed and verify native system handling.

## 6. Status service

The v14 public Actor API exposes toggleStatusEffect(statusId, {active, overlay}). Use set-inactive semantics, not blind toggle (a repeated request should not make a creature unconscious again).

Illustrative local executor (call only after validation, correct consumption and authority; verify in runtime):

```js
export async function removeUnconscious(targetActor) {
  if (!targetActor?.isOwner) {
    return { status: "permission-denied" };
  }
  const statusId = "unconscious";
  if (!targetActor.statuses.has(statusId)) {
    return { status: "already-conscious" };
  }
  await targetActor.toggleStatusEffect(statusId, { active: false });
  if (targetActor.statuses.has(statusId)) {
    return { status: "condition-persisted" };
  }
  return { status: "removed" };
}
```

Before calling, check whether Unconscious belongs to a standalone configured status effect or is imposed by a shared/multi-status effect, item, or another rule. Test toggleStatusEffect behavior with multiple sources and associated statuses. Do not delete entire compound effects if it removes unrelated mechanics; conservatively reject or report unresolved if targeted removal cannot preserve them. Do not delete every ActiveEffect by localized name, do not toggle a status not currently present, and do not set arbitrary HP data.

## 7. Multiplayer, GM authority and security

Required: native item usage works for GM or players who have write access to the target actor. Use the initiating client as writer when authorized; all other clients only observe synchronized document changes. Do not run the same rule on every connected browser. Linked tokens share actors; unlinked tokens use their synthetic actor resolved through the token document UUID. Never accidentally change the world actor of an unlinked NPC.

Cross-owner target handling (e.g. a player bandaging another player's PC or an NPC):
- A client-side module cannot create server-authoritative custom permissions. An owner-only local status update cannot be guaranteed on a target another player controls.
- MVP default: if a compatible GM review path is active, provide a GM review request associated with the committed native use/consumption receipt. Otherwise block before use with a clear message that target permission or GM involvement is required. GM can approve once after verifying the actual use and target; decline does not silently refund or consume again. No GM may be required for owned targets.
- Goal for trusted tables: optional GM opt-in mode for auto-approval of tightly constrained bandage actions only, implemented only after tests prove reliably correlated native consumption evidence and appropriate target validation. Without established reliable evidence, do not automatically elevate privileges. Clearly disclose that player-authored metadata, chat flags and custom sockets are not trusted authorization, even if source and target UUIDs exist. Never execute arbitrary scripts or arbitrary document writes sent from players.
- If a relay is later needed, use only an allowlisted action envelope and a deterministic single active GM selection with durable deduplication; validate source, target, current world/scene, expiry and the committed consumption evidence. No forged userId or client-provided snapshot is sufficient proof by itself. If elected GM disconnects, revalidate before transfer of authority; avoid double execution. An unverified request must go to explicit GM confirmation.
- GM review should be visible only to authorized GMs and must not expose hidden target details in public chat.
- Before implementation decide if exact automatic cross-owner handling is required for this campaign, and agree whether trusted-table mode is acceptable. No guarantees of fully automatic unowned-target changes until that implementation is tested.

Prefer persisted native chat card correlation and a narrow GM-review UX instead of an unrestricted module socket. A review request/notification alone is not proof of consumption. Using a GM account does not turn browser code into a server.

## 8. State and outcome model

State transitions:
```text
PREPARED -> PAYMENT_CONFIRMED -> ACTIVITY_SUCCEEDED -> APPLYING -> COMPLETED
                                  |
                                  +-> GM_REVIEW_PENDING -> APPLYING / DECLINED
PREPARED -> CANCELLED / INVALID / EXPIRED
PAYMENT_CONFIRMED -> FAILED_AFTER_PAYMENT (report; no automatic refund)
APPLYING -> FAILED_AFTER_PAYMENT / COMPLETED
```

Only a verified paid success can reach APPLYING. Guard duplicate hook delivery and parallel retries with invocation IDs and per-request locks. Use bounded in-memory receipts for the local non-retriable execution path; persisted GM review must use a GM-controlled completion/claim receipt with expiry and replay checks. Do not automatically retry after a disconnect if a write might have succeeded: verify status and receipt, then surface for review. Document cross-client race limitations. Do not persist unbounded history in settings.

Outcome messages:
- "Bandage used. [Target] is no longer unconscious."
- "Bandage used. [Target] was not unconscious."
- "Bandage used, but Unconscious is still imposed by another rule."
- "Target exactly one creature."
- "This use requires one bandage dose."
- "Target permission is required; ask your GM."
- "Bandage used; GM review required."
- "Bandage was consumed but automation did not complete. Review the chat message."

Use localization keys and safe names in notifications. Chat output should respect native roll/message visibility and avoid duplicating native chat cards. Show no success until the status write resolves and rechecking confirms removal.

## 9. Test plan and acceptance criteria

### Unit tests
Use node:test for pure decision logic and injected adapter/service fakes.
- Unflagged item, disabled profile, unknown profile, wrong activity ID all ignored.
- Rename/translate bandage; duplicated item has correct copied activity reference or reconfigure.
- Zero, two or more targets -> block; exactly one valid target -> pass.
- Paid amount 1 passes; 0, missing, scaled amount >1, bypassed consumption or unknown receipt -> no status changes.
- Non-unconscious target consumes normally with no status operation.
- Unconscious target -> exactly one set-inactive call.
- Target changes after targeting snapshot -> captured target remains the recipient.
- Missing/deleted target, unowned token, source deleted after last dose, status application exception.
- Two pending activations with same activity ID must not alias; duplicate/replayed result handled safely.
- Compound condition does not remove unrelated effects.
- GM review and untrusted input validation; no arbitrary status or update action permitted.

### Runtime matrix (required before verified)
Use a clean disposable Foundry v14 world with actual D&D5e version; all optional automation modules disabled.

| Case | Expected |
|---|---|
| GM uses bandage on unconscious NPC | One use consumed, Unconscious removed if discrete |
| GM uses on conscious NPC | One use consumed, no effect |
| Player uses on owned PC | Same behavior automatically |
| Player targets unowned creature | No unauthorized write; GM review or pre-use block |
| No targets / multiple targets | No use consumed, warning |
| Target changes while dialog open | Only validated captured target affected; reject incompatible changes |
| Cancel use dialog | No resource or status change |
| Empty item/resource | No effect, native rejection |
| Consumption unchecked | No automation; preferably block before use |
| Quantity 3 single-use bandages | Exactly one dose consumed |
| Last dose auto-destroyed | Effect still executes once after valid commitment |
| Other conditions present | Preserved |
| 0 HP / unconscious imposed by another source | No implicit HP or death save edits; truthful result |
| Linked vs unlinked actor | Correct actor only |
| Two players + two GMs | No duplicate changes; no cross-client target confusion |
| Disconnect/reload after payment | No blind replay/second consumption; review failure |
| Disable/re-enable module | Native item usage unaffected; configuration retained |
| Unsupported system/version | Clear warning, no automation hooks writing data |

Record exact Foundry build, dnd5e version, user roles, test evidence, console errors and deprecation warnings. Test charge economy and use persistence as well as UI. Do not claim testing that was not performed.

## 10. Implementation milestones

1. **Baseline compatibility probe:** inspect repository, AGENTS.md, existing conventions, local system version and relevant export. Record actual hooks, item/activity data and native consumption trace. Confirm scope and 0 HP semantics.
2. **Scaffold:** module manifest, settings, localization, entrypoint, small adapter, profile registry and test setup. Enable in disposable world, ensure no errors and no dependencies.
3. **Bandage profile:** item metadata/flag configuration, source and target checks, actual native consumption confirmation, status service and notices. GM and owned-target integration tests.
4. **Multiplayer and permissions:** target snapshots, duplicate protection, safe no-permission behavior, GM review. Test concurrent clients; only evaluate trusted-table auto authority if constraints permit.
5. **Configuration UX:** simple activity-to-profile association panel; clear incompatibility warnings; no manual session macros.
6. **Packaging:** complete tests, verify manifest and localization, run skill validator and repository checks, inspect archive root and install in clean test Data path. Add README setup, screenshots if helpful, changelog, release notes and supported exact builds. Keep runtime code browser-compatible; exclude live worlds, credentials, test artifacts and development-only files.
7. **Future profiles:** extend one profile at a time with clear triggers, target policy, consumption, authority, idempotency and validation. Do not bundle additional automation in 0.1.0 without approval.

### Definition of done
- Foundry module appears as Foundry Automation in module manager, enables without dependencies and loads automatically.
- GM can associate a real Bandage activity with the supported profile, without editing scripts.
- Normal paid item use triggers correct status removal in authorized contexts once, with other statuses/HP/resources unchanged except its native use cost.
- Cancels, free/unverified uses, invalid targets and unrelated actions cannot trigger removal.
- Multi-client permission routing and failure reporting work as documented.
- Exact supported versions and limitations documented, tests pass, archive installs cleanly. No publication or live world changes without authorization.

## 11. Developer reference links

Use the actual installed version and matching public source/API. Re-check after system updates.

- Foundry v14 API: https://foundryvtt.com/api/v14/
- Module development: https://foundryvtt.com/article/module-development/
- Module manifest: https://foundryvtt.com/api/v14/interfaces/foundry.packages.types.ModuleManifestData.html
- Package relationship schema: https://foundryvtt.com/api/v14/interfaces/foundry.packages.types.PackageRelationshipsData.html
- Actor API (toggleStatusEffect): https://foundryvtt.com/api/v14/classes/foundry.documents.Actor.html
- Hooks API: https://foundryvtt.com/api/v14/classes/foundry.helpers.Hooks.html
- Committed createDocument event: https://foundryvtt.com/api/v14/functions/hookEvents.createDocument.html
- Active Effects: https://foundryvtt.com/article/active-effects/
- D&D5e official repository and releases: https://github.com/foundryvtt/dnd5e ; https://github.com/foundryvtt/dnd5e/releases
- D&D5e official hooks: https://github.com/foundryvtt/dnd5e/wiki/Hooks
- Activities and native consumption: https://github.com/foundryvtt/dnd5e/wiki/Activities
- Use activity: https://github.com/foundryvtt/dnd5e/wiki/Activity-Type-Utility
- D&D5e Active Effects: https://github.com/foundryvtt/dnd5e/wiki/Active-Effects

This specification is a developer handoff derived from the user's Bandage concept and public Foundry/D&D5e documentation. UI packaging, profile IDs, initial module version, action/range defaults, conservative authority policy and scope are proposed design decisions. The exact installed game system version and live workflow have not yet been confirmed.
