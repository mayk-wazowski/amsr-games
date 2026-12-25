---
name: pore-perfect-ui
description: Design rules and checks for the UI of Pore Perfect and the ASMR Games hub (menus, treatment buttons and tool tray, pause, results, shop, clinic, settings, hub page). Use when adding, changing, fixing or reviewing any screen, button, panel, text or style in this project, or when something looks wrong, is hard to read, or doesn't fit on a phone.
---

# Pore Perfect UI

The game is calm and close-up. The face is the star; the UI stays quiet, readable and out of the way.

## Where things are

| What | File |
|---|---|
| Colours, radii, fonts | `src/styles/variables.css` |
| Buttons, panels, chips, sliders, dialogs | `src/styles/global.css` |
| Each screen's layout | `src/styles/screens.css` |
| Shared parts (TopBar, Modal, Toggle, Slider, Segmented, Stars) | `src/components/common.jsx` |
| Icons | `src/components/Icon.jsx` |
| Screens | `src/screens/` |
| Hub page (loads no game styles) | `src/hub/Hub.jsx`, `src/hub/hub.css` |
| Ear Perfect (its own styles) | `src/games/ear/ear.css` |

`src/app/GameRoute.jsx` must import `variables.css`, then `global.css`, then `App.jsx` (which brings in
`screens.css`). In any other order the general button styles beat the screen styles and layouts break quietly.

## Rules

**Colour**
- Use the variables. Never invent a name: `var(--text)` doesn't exist and silently falls back.
  Text is `--text-0` (main), `--text-1` (secondary), `--text-2` (least important).
- Mint is for the main action and "on". Gold is coins and rewards. Peach is cases and warnings. Red is destructive.
- Solid candy colours with `--ink` text and a pressable lip (`src/styles/look.css`), no hairline borders. Mint, peach, gold, sky, lilac.
- One mint main button per view.
- Anything floating over the 3D room needs its own dark back (`rgba(14, 25, 27, 0.88)`). The room has white
  walls and other themes, so a see-through white button disappears.

**Text**
- Main text 15px or more, small text 12.5px or more. Tool names may be 11px on phones, nothing smaller.
- Headings, titles, big numbers and Play use `--font-display` (Bagel Fat One, one weight, never bold); everything else is Nunito.
- Big, centred titles on menus and results. Hints are light bubbles with dark `--ink` text, not dark boxes.
- Sentence case. No all-caps headings.
- Buttons say what happens: "Next case", "Finish", "Need 50 more coins".
- Plain, kind words. Say what to do next, not only what went wrong.

**Touch and keyboard**
- Buttons are at least 44 by 44 px, on phones too.
- Everything clickable is a `<button>` or `<a>`, never a `<div onClick>`.
- Icon-only buttons need an `aria-label`. On/off buttons need `aria-pressed`.
- Never remove the mint focus outline.
- Dialogs use `Modal`: it handles Esc, focus and Tab.
- A key shown on screen must work. Add new keys to the pause help, Settings and `README.md`.
- Show touch controls on touch screens and mouse controls on computers.

**Layout**
- Phones first: 390 px wide with no sideways scrolling. Grid columns use `minmax(0, 1fr)`, not `1fr`.
- Never hide a control off the edge. Wrap to a second row.
- During a treatment keep the middle of the screen clear, including the chin.
- A disabled button looks grey, not like a faded coloured one, and says why.
- An empty ad space takes no room.

**During a treatment**
- No pop-ups and no ads. Hints go in the bottom bar.
- Pausing stops the clock.
- Visitors have only Freeplay; the admin login has every mode and no ads. Ask `src/services/admin.js` (`useAdmin`, `screenAllowed`, `canStream`), and never show visitors a button that leads nowhere.
- Freeplay (`src/screens/FreeplayScreen.jsx`): at most 24 cases on the face at once; "Add" swaps finished ones for new ones.
- Hidden mode (H) stays clean for recording.
- On a stream (`ON_STAGE`) viewers see everything: no errors, menus, settings or chat link state there. Those go to `/control`.

**Motion**
- Short and soft (0.15 to 0.45 s, `var(--ease)`). Respect reduced motion.

## Steps for any UI change

1. Say in one line what the player is trying to do on that screen.
2. Reuse a shared part before making a new one.
3. Make the change at phone size first, then desktop.
4. Look at the real screen at 390x844 and 1366x768. Restart the dev server first if you changed many files.
5. Go through the checklist, then run `npm run build`.

## Checklist

- [ ] The main action is obvious in two seconds
- [ ] All text is readable over a white wall and a dark wall
- [ ] Nothing overlaps, is cut off or scrolls sideways at 390 px
- [ ] Every button is 44 px or more and works with Tab and Enter
- [ ] Loading, empty, locked, disabled and error states all look right
- [ ] Numbers and words agree (0 cases cleared is not "Satisfied")
- [ ] No errors in the browser console
