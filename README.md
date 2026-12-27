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
- **Weapon Mastery** — attacks with a mastered weapon post a reminder in chat, with a button that applies the mastery. All eight 2024 masteries are covered.
- **Weapon Mastery for NPCs** — choose an NPC's masteries on its sheet, the same way as its vulnerabilities.
- **Saves stay with the players** — a mastery that needs a save asks for it in chat; nothing is rolled for them.
- **Text Commands window** — press F8 while editing a text to search every command, such as `[[/attack extended]]`, and insert it with a click.
- **Sound on Demand** — give a token its own sound: it plays around the token like an ambient sound, or only when you press its button.
- **Mounts** — ride a token: rider and mount share the same place, and move and turn together.
- **Teleport Token** — press M to move the selected token straight to the mouse cursor.
- **Automatic Light** — scenes get brighter and darker with the calendar's time of day.
- **Status effect names** — the status effects on a token's right-click menu show their names, not just icons.
- **Faster canvas** — less stutter on scenes with many lights, walls and tokens, with the same lights, effects and fog.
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

**Weapon Mastery**
When a character attacks with a weapon they have mastery in (set on the character sheet), a chat message explains the mastery and offers a button. It only appears if the mastery can apply to the result, or always when players can't see hits and misses. Target creatures before attacking. Only the attacker or a GM can use the button.

| Mastery | Button |
|---|---|
| Cleave | Rolls an attack on the second creature you target, then offers damage. Once per turn. |
| Graze | Deals the ability modifier as damage |
| Nick | Rolls an off-hand attack with another equipped Light weapon, then offers damage. Once per turn. |
| Push | Pushes a Large or smaller target 10 feet, stopping at walls |
| Sap | Disadvantage on the target's next attack |
| Slow | -10 feet of Speed, never cumulative |
| Topple | Asks in chat for the target's Constitution save. Its player, or the GM, rolls it; Prone on a failure |
| Vex | Advantage on your next attack against that target |

Sap, Slow and Vex end by themselves at the right turn. Check yourself that damage was dealt (Slow, Vex) and that the second creature is in range (Cleave). Changes to creatures a player doesn't own need a GM online, and Push needs the GM to be viewing the scene.

For Topple, the attacker's button posts a second message with **Roll Constitution save**. Only the target's player or a GM can use it. It opens the normal save dialog, a failure applies Prone, and the message then shows the result. Closing the dialog leaves the request open.

**Weapon Mastery for NPCs (GM)**
Open the NPC sheet in edit mode, click the cog next to **Weapon Mastery** in the sidebar and choose its masteries. They work with any of its weapons that have that mastery: each weapon's own mastery is set in the weapon's **Details** tab. Natural attacks may have none. Outside edit mode the section only shows when the NPC has masteries.

**Text Commands**
While editing a description, journal or other text, press **F8** or click the **</>** button in the editor's toolbar. The window lists the text commands of Foundry and dnd5e by category:
- **Click a name** to insert the command where you were typing. Selected text is replaced. The window stays open for the next one.
- **Click the arrow** to see what the command does, how to use it and an example.
- **Search** by name, code or description.

Replace placeholders such as `ID` after inserting. To change the key, go to **Configure Controls → Foundry Automation**. Inside a text, a key that types a character only works together with Ctrl or Alt.

**Sound on Demand**
Open a token's settings, go to the **Sound** tab, turn on **Enable Sound** and choose an audio file. The other settings are those of Foundry's ambient sounds: radius, volume, easing, walls, darkness range and effects. The tab is also in the prototype token, so new tokens can start with a sound.
- **Play Continuously** (on by default) loops the sound around the token, wherever it goes. Players hear it when their tokens are in the radius. A hidden token is silent.
- **Play Sound**, the speaker button on the token's right-click menu, in its settings window and on its actor's sheet, asks for confirmation and plays the sound once. Any owner of the token can use it. The GM always hears it; players hear it if their tokens can. It works on hidden tokens and ignores the darkness range.
- **Show Radius** (off by default) outlines how far the sound reaches. Like the outline of an ambient sound, it is cut by walls and closed doors while *Constrained by Walls* is on. It follows the token, stays visible while the token is hidden or silent, and only GMs see it.

For a sound that only plays on demand, turn **Play Continuously** off. Volume follows each user's *Ambient* slider.

**Mounts**
Open a token's settings, go to the **Mount** tab and turn on **Can Be Ridden**. The tab is also in the prototype token.
- **GM Approval Required** (on by default) makes players ask the GM before they mount. Turn it off to let them mount at once.
- **Mounting Distance** (1 by default) is how many spaces away a rider can be. Height counts too.
- **Rider Elevation** (0 by default) is added to the mount's elevation while riding.
- **Movement Decided By** is the *Rider* (default) or the *Mount*. The other token follows and can't move or turn on its own, not even for a GM.

To ride, right-click the mount and choose **Mount** (the horse). The button only shows if you own the mount and one of your tokens is close enough. If the mount requires approval, players ask first: the GM gets a chat message with **Allow** and **Deny**. GMs mount at once.

To get off, right-click either token and choose **Dismount**. The rider goes to the nearest free space that no wall separates from the mount, at the mount's elevation. If there is none, it stays in place. Deleting the mount also ends the ride.

One rider per mount. While riding, the ruler uses the mount's speeds, and only the token that leads gets level change prompts. If the player who leads doesn't own the other token, a GM must be online for it to follow. Moving to another scene ends the ride.

**Teleport Token**
Select one token, point the mouse at a place in the scene and press **M**. The token moves there at once, through walls, and snaps to the grid. It keeps its elevation, unless you are viewing another level: then it moves to that level's floor. Locked tokens stay in place.

Only GMs can use it, unless **Players can teleport tokens** is on in the module settings. Players can't use it while the game is paused. To change the key, go to **Configure Controls → Foundry Automation**.

**Automatic Light**
In a scene's settings, turn on **Global Illumination** and then **Automatic Light**, right below it. The scene's darkness level then follows the calendar: with the default settings, light is 0.1 at 00:00, 1 at 12:00, and changes steadily in between (0.55 at 06:00 and 18:00). Light is the opposite of Foundry's darkness level, so light 0.1 is darkness 0.9.

The light changes when the world time changes, and a GM must be online. Lock the scene's darkness level to pause it. If the scene's Global Illumination Threshold is lower than its darkness at night, Foundry turns global illumination off during those hours.

**Updating from 0.1.0**
Bandage items configured in 0.1.0 keep working without changes: they are read as *Remove Conditions: Unconscious* on targeted creatures. The old *Configure Automations* settings menu is gone; configure from the activity instead.

## Module Settings

Found under Foundry's **Configure Settings → Module Settings → Foundry Automation**:

| Setting | Description |
|---|---|
| Enable automation | Turns all automations, the Text Commands window, token sounds, mounts, teleport, automatic light and status effect names on or off. Requires reloading the application after changing. |
| Weapon Mastery reminders | Posts the Weapon Mastery messages after attacks and shows the NPC sheet section. On by default. Requires reloading. |
| Players can teleport tokens | Lets players use the Teleport Token key on tokens they own. Off by default. Requires reloading. |
| Automatic light: minimum / maximum | Light at the darkest and brightest hours, from 0 to 1. 0.1 and 1 by default. |
| Automatic light: darkest / brightest hour | Times of day with the least and most light. 00:00 and 12:00 by default. |
| Faster canvas | Skips light, vision and token calculations whose result can't have changed, and frees the images of scenes you left after 3 minutes instead of 15. On by default. Each user sets it for their own device. Requires reloading. |
| Debug logging | Logs automation decisions to the browser console (F12). |

## Compatibility

- **Foundry VTT**: v14 (verified for 14.371). Continuous token sounds and *Show Radius* need 14.368 or newer.
- **Game system**: D&D 5e 6.1.0 or newer (verified for 6.1.2).
- Built on documented dnd5e activity hooks (`dnd5e.preUseActivity`, `dnd5e.postUseActivity`, `dnd5e.preRollAttackV2`), chat message hooks and sheet render hooks. The only core code wrapped is the *Change Level* region handler, in a way that works alongside Baileywiki Better Levels.
- **Trust**: the GM relay only applies actions stored on the item, or the mastery of an attack the player rolled, for a player who owns that actor. Players can edit flags on items they own, so this assumes a trusted table.

## Development

New action types live in `foundry-automation/scripts/actions/`: one file per type (see `remove-conditions.mjs`; the required shape is documented in `registry.mjs`), added to the registry list. Run the tests with `npm test` inside `foundry-automation/`.

## Support

- Issues and bug reports: [GitHub Issues](https://github.com/Breezeblocksgs/Foundry-Automation/issues)
- Support the author: [Patreon](https://www.patreon.com/cw/Breezeblocksgs)
