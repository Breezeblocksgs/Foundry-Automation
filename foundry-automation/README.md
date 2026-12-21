# Foundry Automation

Native activity-driven automation for D&D5e items in Foundry VTT v14. No Midi-QOL, DAE, socketlib or macros.

**Status:** 0.2.0, unit-tested. Requires dnd5e 6.1.0+.

## Setup (GM)

1. Open any item, spell or feature, then open one of its activities (any type: Utility, Attack, Save, Heal…).
2. Go to the **Effect** tab. At the bottom is the **Automation** section.
3. Choose an action type in **Add action** and click **+**.
4. Set **Affects** (*Targeted creatures* or *Self*) and configure the action. Changes save immediately.

Configuration is stored on the item (flags), so duplicates copy it. Compendium items must be imported first.
Only GMs see the Automation section.

## Actions

| Action | Effect |
|---|---|
| **Remove Conditions** | Removes each chosen condition the creature has. Leveled conditions (Exhaustion) are cleared entirely. A condition still imposed by another effect or rule is reported, not deleted. |

## Use

Target creatures (T) when an action affects *Targeted creatures*, then use the activity normally. Actions run after the activity is used (and paid for) through the native dnd5e flow.

- No target while a *Targeted creatures* action is configured: the use is blocked before anything is spent.
- Target you do not own: the change is sent to the connected GM's client and applied there. If no GM is online, you get a warning and nothing changes on that creature.

0.1.0 Bandage items keep working without reconfiguration (read as Remove Conditions: Unconscious, Targeted creatures).

## Trust

The GM relay applies only actions stored on the item's flags, and only for a user who owns the item's actor. Players can edit flags on items they own (for example through the console), so on an untrusted table a player could configure a removal for any creature.

## Adding an action type

Write one file in `scripts/actions/` exporting an action type (see `remove-conditions.mjs`; the required shape is documented in `scripts/actions/registry.mjs`) and add it to the registry list.

## Tests

```sh
npm test
```
