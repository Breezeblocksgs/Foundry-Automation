# Changelog

## Unreleased

- Target Tracker: a small window shows who the selected token is targeting, with a button to remove each target. It opens when combat starts, and from the Token Controls. Each token now remembers its own targets.

## 0.22.2

- Effects that last until the start or end of a creature's turn now wait for that creature's turn when they were applied before the combat began. D&D 5e ended them all at the first turn of anyone.

## 0.22.1

- Save activities: applying effects from the chat card now skips the targets that succeeded on their save, except for effects with *Always Apply* on. D&D 5e has the option but ignored it.
- Factions: the *Faction* list of a token no longer closes right after it is opened.

## 0.22.0

- Character and NPC sheets have a button in the title bar to edit their token: the one on the scene, or the prototype when there is none.

## 0.21.0

- Factions: each token has a *Faction*, in its *Identity* tab, and a matrix in the settings says who is hostile, neutral or an ally to whom. They replace Foundry's token disposition everywhere: areas of effect, border colors and D&D 5e's rules for movement, auras, summons and Bloodied. Comes with Players and Monsters, hostile to each other. *Secret* is now a checkbox.
- Areas of effect: *Enemy* and *Ally* follow the factions, and neutral creatures in the area are offered in a list.
- Areas of effect: the caster is no longer affected by their own area unless the new *Target Self* is on, below *Choose Targets*.
- Areas of effect: the area of an instantaneous spell or feature is removed by itself after 5 seconds. The time can be changed, or the removal turned off, in the settings.

## 0.20.0

- Areas of effect: placing an activity's area now targets everyone in it that the activity affects, following its *Targeting* tab (type, amount, *Choose Targets*). The chat card gets the same targets, ready for saves and damage. Can be turned off in the settings.
- Item automation: actions on an activity with an area apply to the creatures in the area, so nobody has to be targeted before using it.

## 0.19.0

- Better Levels: GMs have an eye on each level of the scene navigation, which hides everything on that level for them only. Entering a hidden level shows it again.
- Better Levels: new settings window for roofs and floors. *Show whole roofs* moved there from the *Light* tab.

## 0.18.1

- Whole roofs: the shadow of a wall or building now also cuts the roofs behind it. Before, a roof seen in part was shown whole, even inside the shadow.

## 0.18.0

- Holes in floors: a token upstairs now sees who is below through the holes drawn in a floor's region. The solid part still hides them, and tokens below can't see up through it.

## 0.17.2

- Whole roofs: when the roof of a building with several floors opens, for example because a token inside is seen through the door, the rooms behind the walls stay hidden. Before, the whole floor was shown.

## 0.17.1

- Whole roofs: roofs seen from below now have their normal colors. Foundry tinted them dark, like explored fog.

## 0.17.0

- Whole roofs: a token on the ground that sees the edge of a roof now sees all of it. Foundry showed only a slice, with black cuts that slid around as the token moved. Turn it off with *Show whole roofs* in the module settings, in the Light tab.

## 0.16.0

- GM Notes: press F9 to show or hide a floating notepad with tabs, pages and Foundry's rich text editor. It saves by itself. *Players have notes*, off by default, gives players their own.
- File manager: a new window replaces Foundry's file picker everywhere, and opens by itself with Shift+F9 or the **Files** button in the Settings sidebar. It has a folder tree, small previews, search in subfolders, sorting, multiple selection, keyboard and right-click. Folders with thousands of files open at once. Turn it off with *File manager* in the module settings.
- File manager: upload many files or whole folders together, with progress and one question for names that already exist. Files can be copied to another folder.
- File manager: with the optional helper program on the server, GMs can move, rename and delete files and folders. Documents that use a moved file are updated, and deleted files go to a trash. See the README to set it up.

## 0.15.1

- Better Windows: selecting the window tool now moves the orange dot to it, so Solid Wall and the other wall presets no longer look selected at the same time.

## 0.15.0

- Light on Demand: right-click a token that carries a candle, lamp, hooded lantern, bullseye lantern or torch, even inside a container, to light it or put it out. Players have one light at a time. GMs can light any of them on any token, several at once. The light each source makes is set in the module settings, in the Light tab.

## 0.14.0

- Action Keeper: Haste, Potion of Speed and Action Surge add an **Extra Main Action** that disappears with them. Any other effect can add extra actions, bonus actions or reactions with the key `flags.foundry-automation.extra.main`, `.bonus` or `.reaction`.
- Action Keeper: with Extra Attack, the following weapon attacks of the same action are free, and the panel shows how many are left. *Extra actions from features* turns this and the extra slots off.
- Action Keeper: movement is now a bar with one dash for every 5 ft, emptied as the token moves in combat and restored by undo. It replaces the movement slots.
- Action Keeper: Dash, and features that let you move half your speed, add a second bar for the turn.
- Action Keeper: in combat, players can't move a token farther than its movement left. GMs can. *Stop tokens without movement* turns it off.
- Action Keeper: the standard action buttons of Argon Combat HUD spend the action.
- The movement recorded in combat now lasts until the creature's own next turn, instead of being cleared at every turn.
- Action Keeper: fixed the "not participating" message when more than one encounter is running.

## 0.13.0

- **Better Windows and Action Keeper are now part of Foundry Automation.** Turn the old modules off in *Manage Modules*. Your windows, each token's number of slots and your settings are kept. While an old module is still on, it stays in charge and GMs see a reminder.
- Module settings are split into tabs: General, Automation, Action Keeper, Windows and Light.
- Action Keeper: using an item, spell or feature in combat marks its action, bonus action or reaction as used. *Spend actions automatically* turns it off.
- Action Keeper: *Enable Action Keeper* turns the whole feature off.
- Action Keeper: the panel now opens for every player when combat starts. It could stay closed when the GM's reset arrived first.
- Better Windows: a rider and its mount only pass through a size-limited window if both fit.

## 0.12.0

- Automatic Light: a checkbox under *Global Illumination* in the scene settings makes the scene brighter or darker with the calendar's time of day. The minimum and maximum light, the darkest hour and the brightest hour are in the module settings. Locking the scene's darkness level pauses it.

## 0.11.1

- Status effect names: fixed names overlapping each other after the update, caused by browsers keeping the old stylesheet.
- The whole list of status effects is visible at once, without a scrollbar, and stays on the screen when the token is near an edge.

## 0.11.0

- Teleport Token: press M to move the selected token to the mouse cursor at once, through walls. The key can be changed in *Configure Controls*. GM only, unless the new *Players can teleport tokens* setting is on.
- The status effects on a token's right-click menu show their names next to the icons.

## 0.10.0

- *Faster canvas* setting (on by default, for each device): opening doors, changing lights and moving tokens take less work on scenes with many lights, walls and tokens. Lights, effects and fog look the same.
- The images of scenes you left are freed after 3 minutes instead of 15, the next time a scene loads, so changing between large maps uses less graphics memory.

## 0.9.0

- Mounts: a *Mount* tab in the token settings (off by default) makes the token rideable. An owner near it gets a *Mount* button on its right-click menu, and a GM allows or denies the request in chat. *GM Approval Required* (on by default) can be turned off for each mount.
- The rider stays centered on the mount, and both move and turn together. The mount's settings choose who leads (the rider by default), from how far it can be mounted, and how high the rider sits.
- While mounted, the movement ruler uses the mount's speeds, and the rider doesn't fall.
- *Dismount* button on both tokens puts the rider in the nearest free space.

## 0.8.1

- Sound on Demand: *Show Radius* option (off by default) outlines on the scene how far a token's sound reaches. Walls and doors cut the outline, and it follows the token. GM only.

## 0.8.0

- Sound on Demand: a *Sound* tab in the token settings (off by default) makes the token a source of sound, with the settings of an ambient sound. It follows the token as it moves.
- *Play Sound* button on the right-click menu, token settings and actor sheet of tokens with a sound. It asks first, then plays the sound once for everyone who can hear it.
- *Play Continuously* off keeps the token silent until the button is used.

## 0.7.0

- Text Commands window: every Foundry and dnd5e text command by category, with search, descriptions and examples. Click one to insert it where you are typing. Opens with F8 (changeable in *Configure Controls*) or the new button in the text editor's toolbar.

## 0.6.0

- Weapon Mastery: attacks with a mastered weapon post a chat reminder with a button that applies the mastery (Cleave, Graze, Nick, Push, Sap, Slow, Topple, Vex). *Weapon Mastery reminders* setting, on by default.
- NPC sheet: *Weapon Mastery* section, with a cog to choose which masteries the NPC can use.
- Topple asks for the Constitution save in chat; the target's player or a GM rolls it.

## 0.5.0

- Change Level region behavior: *Return Direction on Denial* option (8 directions, or Automatic by default) sets where a denied token lands.
- Change Level region behavior: *Block Drag and Drop* option (off by default) refuses drags into the region with a warning.

## 0.4.0

- Change Level region behavior: *Stop on Level Change Denial* option (off by default) holds the token while the prompt is open and returns it outside the region if denied.

## 0.3.0

- Change Level region behavior: tokens get the new level's elevation, with a Minimum (default), Average or Maximum option. Works with Baileywiki Better Levels.

## 0.2.1

- Declare verified compatibility: Foundry 14.371, dnd5e 6.1.2.
- Actions follow the activity's own Activation › Targeting (Self or targeted creatures); removed the redundant per-action Affects choice.

## 0.2.0

- Automation section on every activity's Effect tab (GM only), with modular action types.
- Remove Conditions action: one or more conditions, affecting targeted creatures or self.
- Multiple targets supported.
- Creatures you do not own are handled by the connected GM's client (socket relay).
- Removed the Configure Automations settings panel and the one-dose consumption requirement.
- 0.1.0 Bandage configuration is read automatically as Remove Conditions: Unconscious.

## 0.1.0

- Bandage — Remove Unconscious profile.
- GM configuration panel (settings menu) linking item activities to profiles via item flags.
- Pre-payment blocking for invalid targets, unowned targets and deselected consumption.
- EN and PT-BR localization.
