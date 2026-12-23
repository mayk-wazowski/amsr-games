# ASMR Games · Pore Perfect, Ear Perfect and Smile Perfect

A small game site. The homepage (`/`) is a fast game hub called **ASMR Games** that lists the games; **Pore Perfect**, a relaxing, realistic 3D skincare clinic, lives at `/pore-perfect` and only loads when someone opens it. Pick a face and play: pop, squeeze, peel and clean a random mix of cases in any order, then compare before and after.

This is a fictional cosmetic game, not medical advice.

## Play it in 2 minutes

You need [Node.js](https://nodejs.org) 22.13 or newer.

### Option A: play without accounts (quickest)

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173) for the hub, or http://localhost:5173/pore-perfect for the game. Progress saves on this device as a guest.

### Option B: play with online accounts (username + password)

Use two terminals.

```bash
# terminal 1: the account server (port 8787)
cd server
npm install
npm start
```

```bash
# terminal 2: the game
npm install
npm run dev
```

Vite forwards `/api` to the server, so sign-up, login, saving, leaderboards and the shop all work. See `server/README.md` for the database (SQLite by default, PostgreSQL in production), security details and tests.

### Option C: one port, ready-built

The zip already contains a built game in `dist/`. To serve the game and the API together:

```bash
cd server
npm install
npm start          # serves ../dist and /api on http://127.0.0.1:8787
```

To rebuild `dist/` after changing code: `npm install && npm run build` in this folder.

> Open the game through a web server (any of the options above). Opening `index.html` straight from the disk won't work.

### Hosting on your own domain

The site uses real paths (`/`, `/pore-perfect`, `/privacy`, `/about`, `/contact`), so the host must send any unknown path to `index.html`:

- **Account server** (`server/`, Option C): already does it.
- **Cloudflare (Workers Builds)**: import the GitHub repository; `wrangler.jsonc` is included. Build command `npm run build`, deploy command `npx wrangler deploy`.
- **Netlify**: add `public/_redirects` with the line `/* /index.html 200` (Cloudflare refuses that line, so it is not included).
- **Vercel**: `vercel.json` is included.
- **Apache / shared hosting**: `public/.htaccess` is included.
- **Nginx**: add `try_files $uri /index.html;` to your `location /`.

Upload the contents of `dist/` to the site root (not a sub-folder).

## Ear Perfect

The second game, at `/ear-perfect`. A visit cleans the left ear, then the right: soften the wax with drops, loosen the edge with the pick, pull it out slowly, pick up the crumbs, rinse, dry, then brush. **Freeplay** on its menu is one ear after another with no stars, ouches, coins or timer, and you pick the wax; **Just watch** cleans the ears by itself until you tap. Things found inside ears are kept on a little shelf (saved in the browser). Keys: **1** to **6** pick a tool, scroll or pinch (or **+** / **-**) moves the camera deeper.

- Code: `src/games/ear/`. `cases.js` has the kinds of wax, the surprises and the steps; `engine.js` is the 3D game; `EarGame.jsx` is the screens.
- Sounds: `public/assets/audio/ear/`, made by `src/games/ear/audio/generate_ear_sounds.py`.
- Coins and XP are shared with Pore Perfect (mode `ear` in `src/game/progression/`). It doesn't touch Pore Perfect's campaign, achievements or leaderboard.
- Online accounts: restart the account server after updating, so it knows the new mode.

## Smile Perfect

The third game, at `/smile-perfect`. One visit cleans a whole mouth: scrape off the tartar, pick out food, polish, rinse, suction. Keys: **1** to **5** pick a tool, scroll or pinch (or **+** / **-**) zooms.

- Code: `src/games/smile/`. `cases.js` has the kinds of tartar, the surprises and the steps; `mouth.js` builds the 3D mouth; `engine.js` is the game; `SmileGame.jsx` is the screens. It shares styles, noise helpers and three tools with `src/games/ear/`.
- **Freeplay** puts the player's own mix on the teeth (up to 20 patches, no coins or XP). **Just watch** in Freeplay cleans by itself until the first touch. Treasures found are kept on the device.
- Sounds: `public/assets/audio/smile/`, made by `src/games/smile/audio/generate_smile_sounds.py`.
- Coins and XP are shared (mode `smile`), with the same rules as Ear Perfect. Restart the account server after updating.

## How to play

1. Press **Play** on the menu: you go straight into a treatment with the next customer. Or press **Choose a face or mode** to pick the customer, their face (11 realistic faces) and outfit, or a mode.
2. Every visit is a **new random mix of cases** in random spots: 14 on the first customers, up to 22 on the hardest, with harder kinds (deep cysts, ingrown hairs, milia) as you go.
3. Treat them **in any order, with any tool**. The tool tray shows how many cases each tool has left. Using the wrong tool just shows a hint, or turn on **Auto** in the tool tray and pressing a case picks the right tool for you. **Next case** (or **N**) takes you to another case with the right tool in hand.
4. The round ends when the face is clear (or press **Finish** any time). Results: score, stars, medal, coins and XP, and a before/after slider you can save as an image card.

| Tool | For | How |
|---|---|---|
| Extraction loop | whiteheads, deep bumps, milia | press, then pull along the arrow (deep bumps: keep the pressure in the green) |
| Cotton swabs | juicy pimples | hold until it pops |
| Tweezers | ingrown hairs | grab and pull slowly along the arrow |
| Pore vacuum | blackheads, clogged pores | hold and glide over them |
| Pore strip | blackhead clusters on the nose | press and hold until it sets, then drag to peel slowly |
| Cleansing brush | oily, flaky, makeup and grime patches | scrub across |
| Clay mask | congested skin | paint it on, wait until it dries pale, then wipe it off |
| Pimple patch | angry spots | tap to stick it on, wait until it turns white, then drag to peel |
| Warm towel, foam, serum | optional care | for a small bonus |

Touching the eyes, lips or nostrils with a tool makes the customer flinch and say "Ouch!"; after a couple of warnings it counts as a small mistake. Each customer has a voice that matches them.

Modes: Campaign (10 customers that unlock in order), Replay (customers you finished), Freeplay (choose how many of each case, add more mid-round, no timer, no coins), Daily challenge and Weekly event (with special guests). Spend coins on tool upgrades (Shop) and clinic themes and decorations (Clinic).

Holiday outfits (Christmas, Halloween, New Year) switch on by themselves during those dates; players can also pick them on the customer card. Hats come off during a treatment so the face is always clear.

### Controls

| | Desktop | Phone / tablet |
|---|---|---|
| Zoom (toward the pointer) | Scroll wheel or trackpad pinch, also **+** and **−** | Pinch |
| Look closer at a spot | Double-click it | Double-tap it |
| Turn the head | Drag clear skin, or right-drag | One-finger drag on clear skin |
| Move the view | Space + drag, or middle-drag | Three-finger drag |
| Use a tool | Press on a case | Press on a case |

Zoom and turning always work, even while a tool is selected: a tool only takes the press when it starts on a case. Keys during a treatment: **N** next case, **H** hide the interface (for recording), **F** fullscreen, **R** reset the view, **1–9** and **0** pick tools, **Esc** pause (the pause screen lists the controls).

For OBS / livestreams: Settings › Minimal interface, then press **H** for a clean picture. No pop-ups and no ads appear during a treatment.

## Settings

**Auto tool** and **First-round guide** (shows the short how-to again) are under Treatment screen.

Graphics Auto / Low / Medium / High. **Auto** (the default) starts from a guess for the device and steps down or up with the frame rate. Changing quality applies at once (the 3D view isn't rebuilt). Reduce motion, separate volume sliders for ASMR, tools, cleaning, water, reactions, ambience, music and interface, mute all, music on/off, hints and camera speed.

## Project layout

```
src/main.jsx        routes: / hub, /privacy, /about, /contact, each game's path
src/hub/            the game hub: site.js (site name, contact email), games.js (the game list), pages
src/ads/            Google AdSense: config.js (all switches), slots, rewarded ads, cookie banner
src/app/            Pore Perfect app shell, stores, module joins (CORE); GameRoute.jsx is its entry
src/screens/        all screens: loading, menu, customers, treatment, results, profile, clinic, shop, settings
src/components/     shared UI, icons, character picker
src/game/scene/     canvas, lighting, room, camera controls
src/game/character/ head loading, skin materials, face areas, expressions, outfits
src/game/treatment/ blemishes, treatment steps, scoring, effects   (see its README for events)
src/game/tools/     the eleven tools (MoreTools.js: tweezers, swabs, strip, clay mask, patch)
src/game/audio/     AudioManager, sound list, settings panel, sound generator
src/game/data/      customers, tools, case types, caseMix.js (the random case mix)
src/game/progression/ shared reward and unlock rules (used by the game and the server)
src/services/       api, auth, progress (online with offline fallback)
server/             Node + Express API, SQLite/PostgreSQL, Argon2id accounts
public/assets/      characters, outfits, tools, room, textures, icons, audio
```

UI rules and a checklist for anyone (or any assistant) changing a screen: `.claude/skills/pore-perfect-ui/SKILL.md`.

## Adding a game to the hub

1. Put the game in its own folder (for example `src/games/soap/`) with a default React component. Keep its heavy code inside that folder.
2. Add it to `src/hub/games.js`: `status: 'live'`, a `path` such as `/soap-cutting`, and `load: () => import('../games/soap/App.jsx')`. The hub loads that code only when someone opens the game.
3. Add a cover image to `public/assets/hub/` (16:10, about 960×600) and set `cover`.
4. Rebuild. The hosting rewrites above already cover new paths.

The site name is set once, in `src/hub/site.js`. Add your contact email there too.

## Turning on ads

Everything is ready; nothing shows until you add your AdSense details. Until then every ad space takes no room and no ad script loads. Nothing ever shows a fake ad.

1. Put the site on your own domain and get it approved in AdSense (tips below).
2. Open `src/ads/config.js` and paste your publisher id into `client` (it looks like `ca-pub-1234567890123456`, from AdSense › Account › Account information).
3. In AdSense, create one display ad unit per placement (Ads › By ad unit › Display ads) and paste each unit's `data-ad-slot` number into that placement's `slot` in `config.js`.
4. Replace the line in `public/ads.txt` with the one AdSense gives you (Sites › your site › ads.txt).
5. In AdSense › Privacy & messaging, turn on Google's consent message for the EEA, UK and Switzerland (Google requires a certified consent tool there; the site's own cookie banner is the fallback for everyone else).
6. For the interstitial and rewarded ads, Google's H5 games ads (Ad Placement API) must be enabled for your account; until it is, those buttons simply don't appear.
7. Set `testMode: false`, rebuild (`npm run build`) and upload `dist/`.

### Placements (each has its own `on` switch in `config.js`)

| Placement | Where | Default |
|---|---|---|
| `hubTop` | top banner on the homepage | on |
| `hubSidebar` | sidebar on the homepage (stacks under the games on phones) | on |
| `hubInFeed` | ad card after every 3 game cards | on |
| `stickyAnchor` | bottom banner on the homepage and menus, players can close it | on |
| `loading` | loading card (only shows if a face takes a moment to load) | on |
| `results` | results screen, below the actions | on |
| `picker`, `shop`, `clinic`, `profile`, `leaderboard` | a banner on each screen | on |
| `interstitial` | full-screen ad between customers every 3 rounds (`everyRounds`), at a natural break, skippable | on |
| `rewardedDoubleCoins` | "Watch an ad to double your coins" on results | on |
| `rewardedDailyBonus` | 40 bonus coins once a day (Daily screen) | on |
| `rewardedOutfitTrial` | try every holiday outfit for 24 hours (off-season outfits show a lock only when this can be offered; if no ad is ready, the outfit is simply free) | on |
| `rewardedToolUpgrade` | one free tool upgrade a day (Shop) | on |
| `autoAds` | let Google add extra ads where it fits (also switch on Auto ads in AdSense) | on |

Rewards are given only when Google reports the ad was watched to the end, and the server pays each reward once per period (a database guard; `server/test/api.test.js` covers it). Web ad networks give the server no proof of a view, so rewards are kept small.

### Policy limits these defaults respect, and what to turn down

Defaults are set to the most Google's [AdSense Program policies](https://support.google.com/adsense/answer/48182) and [ad placement policies](https://support.google.com/adsense/answer/1346295) allow for a site like this:

- **No ads during a treatment**, and none next to game controls, so clicks can't be accidental.
- Every ad is labelled "Advertisement" and keeps its space, so the page never jumps under a finger.
- The sticky banner stays under 25% of the screen and can be closed (Better Ads Standards).
- Full-screen ads only between rounds, via Google's H5 games ads, which also caps how often they show (`data-ad-frequency-hint` is 2 minutes).
- Rewarded ads are always the player's choice.

If AdSense flags "ads outweigh content" or similar, turn these off first, in this order: `hubInFeed`, `hubSidebar`, the menu-screen banners (`picker`, `profile`, `leaderboard`), then `stickyAnchor`. If it flags accidental clicks, turn off `stickyAnchor` and raise `interstitial.everyRounds`.

### AdSense approval tips

- Use your own domain (not a free subdomain) and keep it live and fast.
- Fill in `contactEmail` and `domain` in `src/hub/site.js` so the Contact and Privacy pages are complete.
- Keep the Privacy policy (`/privacy`) and About page linked from every page (they are, in the footer).
- Have real content: at least one playable game and the hub's text. More games help.
- Don't click your own ads, and don't ask others to.

## Credits

Required credit lines (also in Settings › Credits in the game):

- Customer head: "Infinite, 3D Head Scan" by Lee Perry-Smith (Infinite-Realities, ir-ltd.net), licensed under CC BY 3.0 (creativecommons.org/licenses/by/3.0). Based on a work at triplegangers.com. Modified: textures upscaled and re-mastered, pore detail and facial expressions added.
- Customer characters: Microsoft Rocketbox Avatar Library, Copyright (c) 2020 Microsoft, MIT License (github.com/microsoft/Microsoft-Rocketbox).
- Potted plant: "Diffuse Transmission Plant" by Eric Chadwick / Darmstadt Graphics Group, from the Khronos glTF Sample Assets, licensed under CC BY 4.0 (creativecommons.org/licenses/by/4.0). Textures resized.

Everything else (code, all sounds and music, tools, the room and outfits) was made for Pore Perfect. Full source and licence list: `ASSETS_LICENSES.md` (includes the MIT notice) and `AUDIO_LICENSES.md`.
