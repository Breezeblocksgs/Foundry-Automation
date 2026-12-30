# Foundry Automation

<a href="https://www.patreon.com/cw/Breezeblocksgs"><img src="images/buymeacoffee.png" alt="Buy Me a Coffee" width="386"></a>

A toolbox for D&D 5e tables on Foundry VTT v14. It takes over the small chores that slow a session down: clearing conditions, remembering weapon masteries, tracking who already used their reaction, opening windows, riding horses, dimming the lights at dusk.

One module, no dependencies: no Midi-QOL, DAE, socketlib or macros. Each part works on its own, and they work together.

**Contents:** [Features](#features) · [Installation](#installation) · [Coming from Better Windows or Action Keeper](#coming-from-better-windows-or-action-keeper) · [Guide](#guide) · [Module settings](#module-settings) · [Compatibility](#compatibility) · [Support](#support)

## Features

| | |
|---|---|
| **Combat** | |
| [Item automation](#item-automation) | Items, spells and features remove conditions from their targets when used. |
| [Areas of effect](#areas-of-effect) | Placing an area targets the creatures in it that the spell or feature affects. |
| [Target Tracker](#target-tracker) | A small window with the targets of the selected token. Each token remembers its own. |
| [Factions](#factions) | A matrix of who is hostile, neutral or an ally to whom, in place of token disposition. |
| [Weapon Mastery](#weapon-mastery) | A chat button applies the mastery after an attack. All eight 2024 masteries, for characters and NPCs. |
| [Action Keeper](#action-keeper) | A panel that tracks each token's actions and movement by itself: extra actions from Haste or Action Surge, Extra Attack, Dash and distance walked. |
| **Scenes** | |
| [Better Windows](#better-windows) | Glass or opaque windows that open, close and lock, and can limit who climbs through. |
| [Automatic Light](#automatic-light) | Scenes get brighter and darker with the calendar's time of day. |
| [Level changes](#level-changes) | Elevation, denial and drag options for the *Change Level* region behavior. |
| [Hiding levels](#hiding-levels) | GMs hide a level with one click to work on what is below it. |
| [Whole roofs](#whole-roofs) | Tokens on the ground see complete roofs, cut only by the shadows of other walls. |
| [Holes in floors](#holes-in-floors) | Tokens upstairs see who is below through missing floor tiles. |
| [Faster canvas](#faster-canvas) | Less stutter on scenes with many lights, walls and tokens, with the same looks. |
| **Tokens** | |
| [Mounts](#mounts) | Rider and mount share the same place, and move and turn together. |
| [Sound on Demand](#sound-on-demand) | A token has its own sound, played around it or at the press of a button. |
| [Light on Demand](#light-on-demand) | Right-click a token to light the torch, lantern, lamp or candle it carries. |
| [Teleport Token](#teleport-token) | Press M to move the selected token to the mouse cursor. |
| Edit token button | The title bar of character and NPC sheets opens the settings of their token on the scene, or of the prototype when there is none. The sheet of an unlinked actor in the sidebar always opens the prototype. |
| [Status effect names](#status-effect-names) | The status effects menu shows names, not just icons. |
| **Files** | |
| [File manager](#file-manager) | A faster file window with previews, folder uploads and search. Can also move, rename and delete. |
| **Writing** | |
| [GM Notes](#gm-notes) | Press F9 for a private notepad with tabs, pages and rollable dice. Can be given to players too. |
| [Text Commands](#text-commands) | Press F8 in any text to search and insert commands such as `[[/attack extended]]`. |

In English and Brazilian Portuguese. The Action Keeper panel is also in Spanish, German and Russian.

## Installation

In Foundry's **Add-on Modules** tab, use **Install Module** and paste this manifest URL:

```
https://github.com/Breezeblocksgs/Foundry-Automation/releases/latest/download/module.json
```

Then enable **Foundry Automation** in your world's module list.

## Coming from Better Windows or Action Keeper

Both modules are now part of this one. To switch:

1. Update Foundry Automation.
2. In your world, open **Manage Modules**, turn **Better Windows** and **Action Keeper** off, and reload.

Your windows, each token's number of slots and the settings you chose are kept; there is nothing to convert. While an old module is still on, it stays in charge of its part and GMs see a reminder.

The standalone modules worked with any game system. Foundry Automation needs D&D 5e.

## Guide

### Item automation

Every activity of an item, spell or feature gets an **Automation** section, for GMs, at the bottom of its **Effect** tab.

Open any item, spell or feature, open one of its activities, and go to the **Effect** tab:
- **Add action** — pick an action type and click **+**.
- **Configure the action** — for Remove Conditions, choose the conditions to remove.

Who is affected comes from the activity's own *Activation › Targeting*: *Self* affects the user; any other target type affects the creatures you target. Changes save immediately. The configuration is stored on the item, so duplicates keep it; compendium items must be imported first. Only GMs see the Automation section.

**In play**

Target the creatures (T) unless the activity targets *Self*, then use the activity normally.

| Situation | Result |
|---|---|
| Target has a chosen condition | Condition removed |
| Target has none of them | Nothing changes, you're told so |
| Condition imposed by another effect or rule | It stays, with a warning |
| No target, activity not targeting *Self* | Use blocked, nothing spent |
| Activity with an area | Applies to the creatures targeted once the area is placed |
| Target you don't own, GM online | Applied by the GM's client |
| Target you don't own, no GM online | Warning, nothing changes on that creature |

A bandage set up in version 0.1.0 keeps working as *Remove Conditions: Unconscious*.

### Areas of effect

Use an activity that has an area and place it. Everyone in it that the activity affects becomes your target, and the chat card lists them, so saves, damage and effects go to the right creatures. The card's *Place Template* button does the same.

Who counts comes from the activity's own *Activation › Targeting*:

| Type | Targets |
|---|---|
| Creature | Every creature |
| Ally | Creatures whose [faction](#factions) is an ally to yours |
| Enemy | Creatures whose faction is hostile to yours |
| Willing Creature | You choose among the creatures |
| Object | Vehicles |
| Creature or Object, Any | Creatures and vehicles |
| Self, Space | Nobody, your targets stay as they are |
| None | Creatures, if the activity has an attack, check, save, damage, healing or effects |

- **You** are only affected by your own area with *Target Self* on, below *Choose Targets*. Like that option, it appears when the activity has an area. Not offered for *Enemy* and *Object*.
- **Neutral** creatures in an *Ally* or *Enemy* area are offered in the list, unticked.
- **Choosing:** a list opens when *Choose Targets* is on, when a special condition is written (such as "Undead of your choice"), or when there are more creatures than the *Amount*. Point at a name to highlight its token. Closing the list targets nobody.
- **Walls** and levels are respected: only tokens Foundry counts as inside the area, on the same level.
- **Dead** creatures are never targeted.
- **Unseen creatures:** players only target what they can see. Hidden, unseen or secret creatures in the area are reported to the GMs in a private message.

Height within a level is not checked, because D&D 5e areas have none: untarget a creature flying above the area by hand.

**Cleaning up:** the area of an activity with an *Instantaneous* duration is removed after 5 seconds, counted from when its targets are chosen. Areas with their own behaviors, such as difficult terrain, stay.

**Effects and saves:** when you apply effects from the card, targets that succeeded on their save only get the ones with *Always Apply* on (in the activity's *Effect* tab). Whoever hasn't rolled yet gets them all, so roll the saves first.

**Effects from before the combat:** an effect that lasts until the start or end of a creature's turn waits for that creature's turn, even when it was applied before the combat began.

### Target Tracker

A small window shows the image of each creature the selected token is targeting, with a button to remove it as a target. It opens when combat starts, closes when combat ends, and can be moved, minimized or closed. Open it again from *Token Controls* on the left.

- **Targets belong to the token**, not to the user as in plain Foundry: select another token and your targets change to the ones it had. They are forgotten when you reload or change scenes.
- **Several tokens selected:** the first one counts. With none selected, the last one still does.
- **No names** are shown for the targets, since players may not know them. Point at one to highlight it on the scene.
- **GMs** who select a player's token see who that player targets with it, and can remove those targets too.

### Factions

Factions replace Foundry's token disposition, which is hidden and ignored.

- **The matrix** is in **Configure Settings → Foundry Automation → Factions**. Each row is how that faction feels about the ones in the columns: *Hostile*, *Neutral* or *Ally*. It doesn't have to be mutual: goblins can be hostile to bandits who are neutral to them.
- **A token's faction** is in its *Identity* tab. Tokens without one, new or already placed, use the default of their sheet type, chosen in the same window: characters are *Players*, NPCs are *Monsters*, groups and vehicles are *Default*.
- **Secret**, below the faction, is Foundry's own option: players can't tell which side the creature is on, and areas report it to the GMs instead of targeting it.

When someone casts at enemies or allies, what counts is how the **target's** faction feels about the **caster's**.

Factions also decide the color of token borders (how they feel about the characters' default faction), which creatures block movement or are difficult terrain, who D&D 5e's auras affect, which side summons join, and who shows Bloodied to players. The old disposition stays stored, so it is back if you turn the module off.

### Weapon Mastery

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

**For NPCs (GM)**

Open the NPC sheet in edit mode, click the cog next to **Weapon Mastery** in the sidebar and choose its masteries. They work with any of its weapons that have that mastery: each weapon's own mastery is set in the weapon's **Details** tab. Natural attacks may have none. Outside edit mode the section only shows when the NPC has masteries.

### Action Keeper

![The Action Keeper panel in use](https://media3.giphy.com/media/v1.Y2lkPTc5MGI3NjExaHczemx0eW9va3Nlano2anBubmNzcHQxcHV1M3R2aDkwcWYyY2VlbSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/KV65RqzfzL5Tom46kW/giphy.gif)

Select a token you own and click the clipboard in the Token controls. The panel shows its **Main Action**, **Bonus Action**, **Reaction** and **Movement**. It also opens when combat starts and closes when it ends.

- **Click a slot** to mark it as used, or available again.
- **Using an item, spell or feature** in combat marks its action, bonus action or reaction for you. If all are used, nothing changes and nothing is blocked. Argon's standard action buttons count too.
- **Every new round** makes all slots available again, for every token in the combat.
- **Configure** sets how many slots of each kind the token has, from 1 to 5.

**Extra actions**

| Source | What it adds |
|---|---|
| Haste, Potion of Speed | An **Extra Main Action** for as long as the effect is active. It includes one attack only. |
| Action Surge | An **Extra Main Action** until the end of the turn. |
| Extra Attack, and its higher levels | The first weapon attack spends the action; the next ones are free. The panel shows how many are left. |
| Your own effects | Add a change to any active effect: key `flags.foundry-automation.extra.main` (or `.bonus`, `.reaction`), type *Add*, value `1`. |

Regular actions are spent before the extra ones. Effects from other sources are recognized when they are named *Haste*, *Hasted* or *Hastened*.

**Movement**

During combat, each dash of the bar is 5 ft. It empties as the token moves, counting difficult terrain, climbing and so on like the ruler does, and fills again when you undo a move (Ctrl+Z) or when the creature's next turn starts. A mounted pair spends the mount's speed.

- **Dash** adds a second, purple bar with your speed. Use the panel's **Dash** button, Argon's, or a feature such as Cunning Action, Step of the Wind, Adrenaline Rush or Expeditious Retreat. Characters with one of those features also get a button that spends the bonus action.
- **Half your speed** is added by Tactical Shift, Instinctive Pounce, Forceful Blow and Cunning Strike's Withdraw.
- The **✕** takes back the last extra movement. All of it ends with the turn.
- The 2014 Cunning Action and Step of the Wind don't tell what you chose, so they ask if you are dashing.

**Players can't move a token farther than the movement it has left** while it is in combat. GMs always can, and teleports and pushes cost nothing. Creatures moved outside their turn also use what is left of their movement.

### Better Windows

![Opening and closing windows](https://media3.giphy.com/media/v1.Y2lkPTc5MGI3NjExbmlreW1ncm16MnFqcm83ZXJsOThic3liY3AxNmY0bXRjZnV4a2kybCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/Eciq0ExId6Xt9LWduH/giphy.gif)

**Creating windows (GM)**
In the Walls controls, pick **Create Better Window** and draw it like a wall. To turn walls into windows, select them and click **Convert Selected Walls to Better Windows**. Their sound restriction is kept, and so are the light and sight restrictions of see-through walls.

**Using them**
Click the window's icon to open or close it, like a door. GMs right-click it to lock or unlock it. Each state has its own icon.

**Configuring one (GM)**
Double-click the window:
- **Material**: *Opaque* always blocks sight and light while closed. *Glass* lets you choose what it blocks.
- **When Closed or Locked**: light, sight and sound restrictions. Nobody can pass.
- **When Open**: the same restrictions, and **Token Passage**: *Anyone can pass*, *Size-limited* or *Blocked*. With a size limit, a rider and its mount only pass if both fit.
- **Window Configuration**: state, sound and animation, as for doors. Foundry only shows an animation when a texture is set.

Foundry doesn't let modules add new kinds of objects to a scene, so a window is stored as a wall. If you turn the feature off, windows behave like doors.

### Automatic Light

In a scene's settings, turn on **Global Illumination** and then **Automatic Light**, right below it. The scene's darkness level then follows the calendar: with the default settings, light is 0.1 at 00:00, 1 at 12:00, and changes steadily in between (0.55 at 06:00 and 18:00). Light is the opposite of Foundry's darkness level, so light 0.1 is darkness 0.9.

The light changes when the world time changes, and a GM must be online. Lock the scene's darkness level to pause it. If the scene's Global Illumination Threshold is lower than its darkness at night, Foundry turns global illumination off during those hours.

### Level changes

These options are in a region's *Change Level* behavior.

**Elevation (GM)**

Open a region's *Change Level* behavior and pick **Elevation on Level Change**. For a 10–20 ft level: *Minimum* (default) gives 10, *Average* 15, *Maximum* 20. Levels with no maximum elevation, such as roofs, always use the minimum.

**Stopping tokens that decline (GM)**

In the same place, turn on **Stop on Level Change Denial** (off by default). The token can't move while the prompt is open, and choosing *Don't Move* or closing the prompt returns it to the last space outside the region, so entering again prompts again. On gridless scenes it returns to the last waypoint outside the region, usually where the move started.

If that space is a bad spot, such as inside a wall, set **Return Direction on Denial**. The token then goes to the first space outside the region in that direction, counted from where it stopped. Walls are ignored, so pick an open side.

**Blocking drag and drop (GM)**

Turn on **Block Drag and Drop** (off by default) to refuse any drag that would enter the region, with a warning. Tokens can still enter with the movement keys. This applies to GMs too.

### Hiding levels

Click the eye beside a level in the scene navigation, at the top left, to hide everything on it: its images, tiles, walls, doors, tokens, lights, drawings, sounds, notes and regions. Click again to show it. Only GMs have the eye, and only their own screen changes. Walls still block, and sounds still play.

Going to a hidden level shows it again, and so does reloading. What stands on a level is decided by its elevation, so a floor also seen from downstairs belongs to the upper level. Walls have no elevation: one shared by several levels disappears when all of them are hidden.

### Whole roofs

On by default. When a token sees the edge of a roof above it, the whole roof is shown, except the part that other walls hide, such as the building in front of it. Foundry alone shows a slice that changes with every step, tinted dark like explored fog. Walls still hide what is inside and behind the building.

It works on roofs made with a region that has the *Define Surface* behavior, with **Exposure** on and sight restricted. A building without **Exposure** stays black behind its walls.

A building's own walls never cut its roof. A wall is its own when both ends are inside the roof's region or at most a quarter of a grid space outside it. If a longer wall hides the roof, split it at the roof's edge.

### Holes in floors

Draw the missing tiles as holes in the floor's region, with *Define Surface* and **Restricts Sight** on. Tokens above then see who is under the holes, but not who is under the solid floor. Foundry alone hides almost everyone, because the floor beside the hole blocks the angle. Tokens below looking up follow Foundry's rules, and walls still block sight.

### Faster canvas

On by default, and set by each user for their own device. It skips light, vision and token calculations whose result can't have changed, and frees the images of scenes you left after 3 minutes instead of 15. Lights, effects and fog look the same.

### Mounts

Open a token's settings, go to the **Mount** tab and turn on **Can Be Ridden**. The tab is also in the prototype token.
- **GM Approval Required** (on by default) makes players ask the GM before they mount. Turn it off to let them mount at once.
- **Mounting Distance** (1 by default) is how many spaces away a rider can be. Height counts too.
- **Rider Elevation** (0 by default) is added to the mount's elevation while riding.
- **Movement Decided By** is the *Rider* (default) or the *Mount*. The other token follows and can't move or turn on its own, not even for a GM.

To ride, right-click the mount and choose **Mount** (the horse). The button only shows if you own the mount and one of your tokens is close enough. If the mount requires approval, players ask first: the GM gets a chat message with **Allow** and **Deny**. GMs mount at once.

To get off, right-click either token and choose **Dismount**. The rider goes to the nearest free space that no wall separates from the mount, at the mount's elevation. If there is none, it stays in place. Deleting the mount also ends the ride.

One rider per mount. While riding, the ruler uses the mount's speeds, and only the token that leads gets level change prompts. If the player who leads doesn't own the other token, a GM must be online for it to follow. Moving to another scene ends the ride.

### Sound on Demand

Open a token's settings, go to the **Sound** tab, turn on **Enable Sound** and choose an audio file. The other settings are those of Foundry's ambient sounds: radius, volume, easing, walls, darkness range and effects. The tab is also in the prototype token, so new tokens can start with a sound.
- **Play Continuously** (on by default) loops the sound around the token, wherever it goes. Players hear it when their tokens are in the radius. A hidden token is silent.
- **Play Sound**, the speaker button on the token's right-click menu, in its settings window and on its actor's sheet, asks for confirmation and plays the sound once. Any owner of the token can use it. The GM always hears it; players hear it if their tokens can. It works on hidden tokens and ignores the darkness range.
- **Show Radius** (off by default) outlines how far the sound reaches. Like the outline of an ambient sound, it is cut by walls and closed doors while *Constrained by Walls* is on. It follows the token, stays visible while the token is hidden or silent, and only GMs see it.

For a sound that only plays on demand, turn **Play Continuously** off. Volume follows each user's *Ambient* slider.

### Light on Demand

Right-click a token and click the flame to see its light sources: **Candle**, **Lamp**, **Hooded Lantern**, **Bullseye Lantern** and **Torch**. Click one to light it, and again to put it out.
- **Players** see the button on tokens they own that carry at least one of these items, even inside a container. One light at a time: lighting another puts out the first.
- **GMs** can light any of them on any token, several at once, without the item.

Items are recognized by their name, in English or in Foundry's language, or by their identifier. An item with quantity 0 doesn't count. Lighting doesn't use up the item, and a light stays on until someone puts it out, even if the item is gone.

The token's own light, set in its settings, is not changed. To choose the light each source makes, go to the module settings, **Light** tab, **Configure Lights**. Changes apply at once to what is already lit. The defaults follow the D&D rules, in feet.

### Teleport Token

Select one token, point the mouse at a place in the scene and press **M**. The token moves there at once, through walls, and snaps to the grid. It keeps its elevation, unless you are viewing another level: then it moves to that level's floor. Locked tokens stay in place.

Only GMs can use it, unless **Players can teleport tokens** is on in the module settings. Players can't use it while the game is paused. To change the key, go to **Configure Controls → Foundry Automation**.

### Status effect names

Right-click a token and open its status effects: every effect shows its name next to the icon, all visible at once.

### Text Commands

While editing a description, journal or other text, press **F8** or click the **</>** button in the editor's toolbar. The window lists the text commands of Foundry and dnd5e by category:
- **Click a name** to insert the command where you were typing. Selected text is replaced. The window stays open for the next one.
- **Click the arrow** to see what the command does, how to use it and an example.
- **Search** by name, code or description.

Replace placeholders such as `ID` after inserting. To change the key, go to **Configure Controls → Foundry Automation**. Inside a text, a key that types a character only works together with Ctrl or Alt.

### GM Notes

Press **F9** to show or hide your notepad, even while typing. It reopens where you left it, on the same page.

- **Tabs** are at the top and each has its own **pages** on the left. The buttons next to the tabs add, rename and delete.
- **Write** with Foundry's text editor: formatting, tables, links to documents and commands such as `[[/roll 1d20+5]]`. **F8** lists the commands.
- **Read** turns the commands into buttons you can click to roll. **Edit** goes back to writing.
- Everything is saved by itself, on the server, so your notes follow you to other devices.

Only GMs have it, unless **Players have notes** is on in the module settings. Each user has their own notes, and no window shows them to anyone else, not even to GMs. They aren't encrypted, though: someone technical may be able to read them with the browser's console, so don't write passwords in them.

To change the key, go to **Configure Controls → Foundry Automation**.

### File manager

The new window opens wherever Foundry asks for a file. To just manage files, press **Shift+F9** or click **Files** in the Settings sidebar.

- **Upload** many files at once, or drop files and folders from your computer on the window.
- **Search** filters the open folder. Mark *In subfolders* to look inside every folder below it.
- **Select** with click, Ctrl, Shift or Ctrl+A. Double-click or Enter opens a folder or picks the file.
- **Copy** selected files to another folder. **Where is it used?** lists the documents of this world that use a file.
- Drag an image to the canvas to create a tile, as before, with the Tiles tools active.

If another module already replaces the file picker, that one stays, and this window only opens with Shift+F9 or the button.

**Move, rename and delete (GM)**

Foundry has no way to do these, so they need a small helper program running on the server. It works with files in *User Data*, needs [Node.js](https://nodejs.org) 20 or newer, installs nothing and opens no port. Without it, everything else still works.

1. On the server, as the **same user that runs Foundry**, start it with the path of Foundry's `Data` folder:

   ```
   node /path/to/foundrydata/Data/modules/foundry-automation/helper/foundry-files-helper.mjs --data /path/to/foundrydata/Data
   ```
2. Copy the key it prints. Whoever has this key and can upload files can move and delete files, so keep it private.
3. In Foundry, open **Files**, click **Set up move and delete** and paste the key. Each browser asks for it once.

To keep it running with systemd, create `/etc/systemd/system/foundry-files-helper.service`, then run `systemctl enable --now foundry-files-helper`. The key is in `journalctl -u foundry-files-helper`.

```ini
[Unit]
Description=Foundry files helper

[Service]
User=foundry
ExecStart=/usr/bin/node /path/to/foundrydata/Data/modules/foundry-automation/helper/foundry-files-helper.mjs --data /path/to/foundrydata/Data
Restart=always

[Install]
WantedBy=multi-user.target
```

With Docker, run it in a second container that shares the data folder. Use the user and group ids of the Foundry container. The key is in `docker logs foundry-files-helper`.

```
docker run -d --name foundry-files-helper --restart unless-stopped --user 1000:1000 \
  -v /path/to/foundrydata:/data node:22-alpine \
  node /data/Data/modules/foundry-automation/helper/foundry-files-helper.mjs --data /data/Data --key-file /data/foundry-files-helper.key
```

Restart the helper after updating the module.

- **Moving or renaming** shows how many documents use the files, then updates them: this world's documents and its unlocked compendiums. Other worlds, locked compendiums, module settings and the world's background keep the old path.
- **Deleting** moves files to the **Trash**, where you can restore them. Documents aren't changed, so they work again after a restore. Only **Empty trash** erases for good. Until then, a deleted file can still be opened by someone who knows its new address.
- The helper refuses to touch Foundry's own folders, module and system files (except their `storage` folder), a world's data, and symbolic links. It never overwrites a file or changes its extension.

## Module settings

In **Configure Settings → Foundry Automation**, split into tabs. Players only see *Faster canvas*. Settings marked with ↻ need a reload.

| Tab | Setting | What it does | Default |
|---|---|---|---|
| **General** | Enable Foundry Automation ↻ | Turns the whole module on or off. | On |
| | Faster canvas ↻ | See [Faster canvas](#faster-canvas). Each device has its own. | On |
| | Debug logging | Logs automation decisions to the browser console (F12). | Off |
| **Automation** | Automatic targets in areas ↻ | Targets the creatures an activity affects when its area is placed. | On |
| | Remove instantaneous areas ↻ | Deletes the area of instantaneous spells and features by itself. | On |
| | Seconds before removal | How long those areas stay. | 5 |
| | Target Tracker ↻ | Each token remembers its own targets, shown in a small window. | On |
| | Weapon Mastery reminders ↻ | Posts the mastery messages and shows the NPC sheet section. | On |
| | Players can teleport tokens ↻ | Lets players use the Teleport Token key on tokens they own. | Off |
| **Factions** | Factions | Opens the matrix and the default factions. | Players and Monsters hostile |
| **Action Keeper** | Enable Action Keeper ↻ | Adds the panel and its button. | On |
| | Spend actions automatically | Using an item, spell or feature in combat marks its action as used. | On |
| | Extra actions from features | Extra slots from Haste, Action Surge and similar, and free Extra Attacks. | On |
| | Stop tokens without movement | In combat, players can't move a token farther than its movement left. | On |
| | Auto-open on combat start | Opens the panel when combat begins. | On |
| | Auto-close on combat end | Closes the panel when combat ends. | On |
| | Labeled buttons | Slots with icon and text. When off, small circles. | On |
| | Language | Language of the panel, for everyone. | English |
| **Windows** | Enable Better Windows ↻ | Adds the window tools, icons and rules. | On |
| | Default Material | Material of new windows, and of solid walls turned into one. | Glass |
| | Default Token Passage | Who passes through a new window while it is open. | Anyone can pass |
| | Default Largest Size | Size limit of new windows, when their passage is size-limited. | Medium |
| **Light** | Minimum / maximum | Light at the darkest and brightest hours, from 0 to 1. | 0.1 / 1 |
| | Darkest / brightest hour | Times of day with the least and most light. | 00:00 / 12:00 |
| | Light on Demand: light sources | The light made by each source: radius, angle, color, animation and so on. See [Light on Demand](#light-on-demand). | D&D rules |
| **Better Levels** | Show whole roofs ↻ | In the *Configure Levels* window. See [Whole roofs](#whole-roofs). | On |
| **Files** | File manager ↻ | Replaces Foundry's file picker. See [File manager](#file-manager). | On |
| **Notes** | Players have notes | Gives players their own [notes](#gm-notes). | Off |

The window defaults never change windows that already exist. The keys of Teleport Token, Text Commands, GM Notes and the file manager are in **Configure Controls → Foundry Automation**.

## Compatibility

- **Foundry VTT**: v14 (verified for 14.371). Continuous token sounds and *Show Radius* need 14.368 or newer.
- **Game system**: D&D 5e 6.1.0 or newer (verified for 6.1.2).
- **[Arms Reach](https://foundryvtt.com/packages/arms-reach)**: windows respect its door range, and a window's configuration has its per-object range.
- **Baileywiki Better Levels**: works alongside the *Change Level* options.
- **Trust**: when a player affects something they don't own, a GM's client does it, and only for actions stored on the item or the mastery of an attack that player rolled. Players can edit flags on items they own, so this assumes a trusted table.

## Development

The module is in `foundry-automation/`, with one folder per feature in `scripts/`. Run the tests there with `npm test`. New item automations go in `scripts/actions/`, one file per type; `registry.mjs` documents their shape.

Windows and action slots are saved under the flag scopes `better-windows` and `action-keeper`, so scenes made with the old modules keep working. Don't rename them.

## Credits

The window tool's icon is `grid-2x2` from [Lucide](https://lucide.dev), under the ISC License (see `foundry-automation/icons/LICENSE-lucide.txt`).

## Support

- Issues and bug reports: [GitHub Issues](https://github.com/Breezeblocksgs/Foundry-Automation/issues)
- Support the author: [Patreon](https://www.patreon.com/cw/Breezeblocksgs)
