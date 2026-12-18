# Foundry Automation

Native activity-driven automation for D&D5e items in Foundry VTT v14. No Midi-QOL, DAE, socketlib or macros.

**Status:** 0.1.0, unit-tested only. Not yet runtime-tested in a live Foundry world (see spec `docs/Foundry_Automation_Implementation.md`, section 9).

## Supported profile

**Bandage — Remove Unconscious:** when a configured activity is used on exactly one targeted creature and native D&D5e consumption spends exactly one item use, the target's Unconscious status is set inactive. Nothing else changes: no HP, death saves or other conditions.

## Install (development)

Copy or symlink this `foundry-automation` folder into `{userData}/Data/modules/`, then enable **Foundry Automation** in the world's module manager.

## Setup

1. Create a Consumable item (e.g. Bandage): Uses max 1, Auto Destroy on, Recovery none.
2. Add a Utility activity (e.g. "Apply Bandage"): Target 1 creature, Consumption = Item Uses, amount `1`, scaling off.
3. As GM: Game Settings › Configure Settings › Foundry Automation › **Configure Automations**. Pick the item, tick the activity, Save.
4. Configuration lives on the item. Copies inherit it; compendium items must be imported, then configured.

## Use

Target one creature (T), then use the activity from the item sheet or inventory.

| Situation | Result |
|---|---|
| Target unconscious | One dose spent, Unconscious removed |
| Target conscious | One dose spent, nothing else |
| Unconscious imposed by another effect/rule | One dose spent, warning that it persists |
| 0 or 2+ targets | Blocked, no dose spent |
| Target you do not own | Blocked, no dose spent; ask the GM |
| Consumption unticked in the dialog | Blocked, no dose spent |

## Limitations

- No GM review route yet: players cannot bandage creatures they do not own.
- Requires dnd5e 6.1.0+. Hook names and consumption update shape were read from dnd5e `master` source; verify against your installed version before marking `verified`.
- Only world items and actor-owned items appear in the configuration list (not unlinked token actors).

## Tests

```sh
npm test
```
