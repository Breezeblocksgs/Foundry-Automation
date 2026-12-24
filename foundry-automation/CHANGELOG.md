# Changelog

## Unreleased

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
