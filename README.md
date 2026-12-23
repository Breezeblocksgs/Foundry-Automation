# Foundry Automation

<a href="https://www.patreon.com/cw/Breezeblocksgs"><img src="images/buymeacoffee.png" alt="Buy Me a Coffee" width="386"></a>

Tired of using a bandage on an unconscious ally, then opening their sheet and clicking the condition off by hand? Or casting Lesser Restoration and hunting through the token HUD for Poisoned? D&D 5e activities already know what they're for. Foundry Automation lets them do it.

A Foundry VTT (v14) module that adds an **Automation** section to every D&D 5e activity: pick what should happen when the activity is used, and it happens. No Midi-QOL, DAE, socketlib or macros required.

Foundry Automation is built to grow: each automation is an *action type*, and new types are added as the campaign needs them.

## Features

- **Works on any activity** — items, spells and features; Utility, Attack, Save, Heal, or any other activity type.
- **Remove Conditions** — choose one or more conditions to remove on use. Leveled conditions such as Exhaustion are cleared entirely.
- **Uses your activity's targeting** — actions follow *Activation › Targeting*: *Self* affects the user, anything else affects every targeted creature. Nothing to set twice.
- **Honest results** — a condition still imposed by another effect or rule is reported, never silently deleted.
- **Players can affect allies** — changes to creatures a player doesn't own are applied by the connected GM's client.
- **Native flow** — actions run after the activity is used and paid for through dnd5e's own usage and consumption.
- **Elevation on level change** — the *Change Level* region behavior also sets the token's elevation: the new level's minimum, average or maximum.
- **Stop on level change denial** — optionally send a token back out of the region when its player declines to change level, in a direction you choose.
- **Block drag and drop** — optionally make tokens enter a level change region with the movement keys only.
- **EN and PT-BR** localization.

## Installation

In Foundry's **Add-on Modules** tab, use **Install Module** and paste this manifest URL:

```
https://github.com/Breezeblocksgs/Foundry-Automation/releases/latest/download/module.json
```

Then enable **Foundry Automation** in your world's module list.

## Usage

**Adding an automation (GM)**
Open any item, spell or feature, open one of its activities, and go to the **Effect** tab. At the bottom is the **Automation** section:
- **Add action** — pick an action type and click **+**.
- **Configure the action** — for Remove Conditions, choose the conditions to remove.

Who is affected comes from the activity's own *Activation › Targeting*: *Self* affects the user; any other target type affects the creatures you target. Changes save immediately. The configuration is stored on the item, so duplicates keep it; compendium items must be imported first. Only GMs see the Automation section.

**Using it in play**
Target the creatures (T) unless the activity targets *Self*, then use the activity normally.

| Situation | Result |
|---|---|
| Target has a chosen condition | Condition removed |
| Target has none of them | Nothing changes, you're told so |
| Condition imposed by another effect or rule | It stays, with a warning |
| No target, activity not targeting *Self* | Use blocked, nothing spent |
| Target you don't own, GM online | Applied by the GM's client |
| Target you don't own, no GM online | Warning, nothing changes on that creature |

**Changing elevation with the level (GM)**
Open a region's *Change Level* behavior and pick **Elevation on Level Change**. For a 10–20 ft level: *Minimum* (default) gives 10, *Average* 15, *Maximum* 20. Levels with no maximum elevation, such as roofs, always use the minimum.

**Stopping tokens that decline (GM)**
In the same place, turn on **Stop on Level Change Denial** (off by default). The token can't move while the prompt is open, and choosing *Don't Move* or closing the prompt returns it to the last space outside the region, so entering again prompts again. On gridless scenes it returns to the last waypoint outside the region, usually where the move started.

If that space is a bad spot, such as inside a wall, set **Return Direction on Denial**. The token then goes to the first space outside the region in that direction, counted from where it stopped. Walls are ignored, so pick an open side.

**Blocking drag and drop (GM)**
Turn on **Block Drag and Drop** (off by default) to refuse any drag that would enter the region, with a warning. Tokens can still enter with the movement keys. This applies to GMs too.

**Updating from 0.1.0**
Bandage items configured in 0.1.0 keep working without changes: they are read as *Remove Conditions: Unconscious* on targeted creatures. The old *Configure Automations* settings menu is gone; configure from the activity instead.

## Module Settings

Found under Foundry's **Configure Settings → Module Settings → Foundry Automation**:

| Setting | Description |
|---|---|
| Enable automation | Turns all automations on or off. Requires reloading the application after changing. |
| Debug logging | Logs automation decisions to the browser console (F12). |

## Compatibility

- **Foundry VTT**: v14 (verified for 14.371).
- **Game system**: D&D 5e 6.1.0 or newer (verified for 6.1.2).
- Built on documented dnd5e activity hooks (`dnd5e.preUseActivity`, `dnd5e.postUseActivity`) and sheet render hooks. The only core code wrapped is the *Change Level* region handler, in a way that works alongside Baileywiki Better Levels.
- **Trust**: the GM relay only applies actions stored on the item, for a player who owns that item's actor. Players can edit flags on items they own, so this assumes a trusted table.

## Development

New action types live in `foundry-automation/scripts/actions/`: one file per type (see `remove-conditions.mjs`; the required shape is documented in `registry.mjs`), added to the registry list. Run the tests with `npm test` inside `foundry-automation/`.

## Support

- Issues and bug reports: [GitHub Issues](https://github.com/Breezeblocksgs/Foundry-Automation/issues)
- Support the author: [Patreon](https://www.patreon.com/cw/Breezeblocksgs)
