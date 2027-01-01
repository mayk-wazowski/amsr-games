# ASMR Games · Pore Perfect, Ear Perfect, Smile Perfect and Pop Perfect

**New here, or picking this up again?** Read [START-HERE.md](START-HERE.md): what to do, fix and add next.

A small game site. The homepage (`/`) is a fast game hub called **ASMR Games** that lists the four games; each one only loads when someone opens it. The biggest is **Pore Perfect** (`/pore-perfect`), a relaxing, realistic 3D skincare clinic. Pick a face and play: pop, squeeze, peel and clean a random mix of cases in any order, then compare before and after.

This is a fictional cosmetic game, not medical advice.

## Play it in 2 minutes

You need [Node.js](https://nodejs.org) 22.13 or newer.

### Streaming it (Mac)

Double-click `Start Live.command`. It opens two windows:

- **The stream page**, `/stream`. Only this one goes in OBS.
- **The stream controls**, `/control`, only for you. One line on top says what is wrong and what to do. Under it: a short checklist, a break, the newest gifts and a form to add one the game missed, the team goal, the chat link, pretend viewers and gifts, sound, blood, the character, the colors of the stream page and the controls (**Night**, **Cream** or **Wine**), and a restart.

For a stream that is only for phones, double-click `Start Live Tall.command` instead: it opens `/stream/tall`, the game filling a 9:16 picture, with a strip on top for the number of viewers, the newest subscriber, the likes and what to type. YouTube shows its own chat and buttons over the lower part and the right edge of a tall stream, so nothing important is there. Use one of the two at a time. YouTube can also cut a tall picture out of the wide page by itself, if you turn that on before you go live.

The stream page looks after itself. When the game stops or loses its picture, viewers see “Back in a moment” and it starts again; the waiting line, the unpopped spots on the face and the names are kept. Gifts sent while the game starts again are kept by the page around it (`src/live/ear.js`); only when the whole page is opened again can one be missed, in the second before it listens. Start Live also starts its own server again if that stops, and keeps the last version that worked if an update can't be prepared.

`/stream` shows the Live round in phone shape in the middle. The left panel has how many are watching, the likes, how many were popped, and the chat with the new subscribers and gifts in it. The right panel has the camera, the newest subscriber, the latest and the biggest gift, and what to type. The camera is added in OBS over the empty box on the right: with the page filling a 1920 x 1080 canvas, position 1264, 0 and size 656 x 369. With no camera, turn off **Frame for my camera** on `/control`, under **On the stream**: the box goes away and the newest subscribers and gifts get a list of their own there. The first start after an update takes a few minutes, because it prepares the changed game first.

The number of viewers is the one YouTube gives Social Stream Ninja, about every 30 seconds, when **Show viewer count** is on there. With no number nothing is shown, and it is never made up. A part of the page with nothing in it isn't there. All of this is only shown: nothing in the game happens for a like, a follow or a subscribe. From YouTube, likes and subscribers come only in Social Stream Ninja's YouTube API mode (below); with the open chat page the like number stays 0 and nobody shows as a new subscriber. YouTube names only public subscribers, up to 5 minutes late, and gives only the number of likes, no names. Comments with links, phone numbers or rude words stay off the screen, but no filter catches everything, so block words in YouTube Studio too. The rules are in `src/live/chatWall.js`. The pretend viewers on `/control` fill it, and the first real one clears them.

**The boss pimple:** press **Start a boss** on `/control`, or let one come by itself every 10 to 60 minutes (off at first). One enormous pimple fills a part of the face, with a health bar above the head. Viewers type **pop** to hit it (the same wait as after a pimple), gifts hit by their worth on top of what they bring anyway, and squeezing it hits too. The chat together does about the same whether 6 or 10,000 people type, so the fight lasts one to two minutes, and you can finish it alone. What viewers send meanwhile waits in the line. The numbers are at the top of `src/live/boss.js`; how it looks on the face is `bossFight.js`.

**Moments for Shorts:** the button **Mark this moment** on `/control` (or the C key, there and in the stream window) writes down the time. Bosses, huge pimples from gifts, big cysts and very long ones are marked by themselves. Press **I went live just now** when YouTube shows you as live, so the times fit your recording; you can also type the start time later. Copy or save the list after the stream. `/control` keeps it, and the last stream's too. The rules are in `src/live/clips.js`.

**Chat votes:** press **Next customer**, **Next case** or **Tool** on `/control` to ask the chat, or let a vote come by itself every 5 to 30 minutes (off at first). Viewers type **1**, **2** or **3** for 45 seconds. Each account has one vote and can change it; nobody gets anything for voting. A gift costs or adds no vote. Gifts in the line are treated first, then the spot or customer that won comes. A tool vote is only a wish: the screen says what the chat wants, and you pick the tool yourself. **Viewers can vote** switches votes off, and **Gifts only** does too. The rules and choices are in `src/live/vote.js`.

**The back:** a customer without a face: pick **The back** where you pick the customer look (Freeplay) or the face (`/control`). Everything works on it, also gifts, the boss and the face wash; brows, beard and nose hair don’t grow there, and the packed nose is a patch of pores. The model is made by `src/game/character/back/make_back.py`; nothing in it is copied.

**To link your chat:** open the stream controls and paste the session ID from Social Stream Ninja there, never in the stream window. The link also opens with a wrong ID, so type hello in your own chat: the controls say “Everything is running” once it arrives.

**Two ways to read YouTube in Social Stream Ninja.** Use one of them, not both, or a comment can count twice.

- **The open chat page** (the usual way): nothing to sign in to. Keep that chat window open and never minimize it, or the chat can pause. It has to show “Live chat”, not “Top chat”, which hides what YouTube takes for spam; the app switches it by itself, so look once. Messages have the viewer's @handle and no channel ID, and likes and new subscribers don't come in. If someone changes their handle, they look new until the next stream.
- **Its YouTube API mode**: messages have the real channel ID. You sign in with the Google account of your channel and allow the app to read your YouTube, and Google limits how much it may read in a day. Its own guide is at [socialstream.ninja/docs/youtube-setup-guide.html](https://socialstream.ninja/docs/youtube-setup-guide.html).

**How it looks:** the page around the game is `src/live/Stage.jsx` and `stage.css`; the messages, names and bars over the game are in `live.css`. Everything there grows with the window (`stageZoom` in `src/live/onStage.js`), so it reads the same at 1280 x 720 and at 1920 x 1080. How many wait stands at the top beside how many are on the face, and the team goal between the two buttons at the bottom, so neither lies on the face.

**How the two pages talk:** `server/live/relay.js`, a small relay inside the server that Start Live starts. It answers only pages opened from this computer. What the controls page says is decided in `src/live/checks.js`, when the game is started again in `src/live/watchdog.js`, and the pretend viewers are in `src/live/tests.js`.

**What viewers can do.** The rules are in `src/live/liveQueue.js`, the amounts in its `GIFT_LEVELS` and `LIVE_RULES`.

| Viewer | On the face |
|---|---|
| Types “pimple” or “blackhead” | one of it, with their name |
| Types “giant” | a giant pimple, with their name |
| Likes, follows, subscribes | nothing: it is only counted and shown on the left |
| Joins, renews or gives memberships | a giant pimple and a blackhead cluster (5 or more given at once: a show like the gifts below) |
| Gift under $1 / from $1 | three tiny ones, gone in one touch, with a small message from the side / a giant one and four more. The more it is worth, the bigger the giant one, up to about $75 |
| Gift from $5 | **Face wash**: foam covers the face, everything under it pops and closes, then a giant one as big as the gift |
| Gift from $10 | **Pimple party**: the face fills up at once, with one giant one as big as the gift |

- **The command is the word alone** (capitals, a “!” in front and emoji are fine). “I hate pimples” is just a comment.
- **Gifts only:** the switch **Viewers can type for a pimple** under **Chat commands** on `/control` turns the commands off. Then only gifts and members bring something, the game adds cases of its own, and the stream page says what gifts do instead of what to type.
- **Cooldown:** after a pimple or blackhead the same viewer waits 30 seconds, after a giant 60. Change both on `/control` under **Chat commands**; the text on the stream follows. What they type meanwhile is ignored.
- **Viewers are told apart by their account**, never by a plain name: by the YouTube channel ID where the message has it, otherwise by the @handle, which [belongs to one channel only](https://support.google.com/youtube/answer/11585688). `/control` says which of the two is coming in. A message with neither is left out, and a switch there lets such viewers in by name.
- **At most 30 commands wait**, 6 of them giants, and one lands every half second at most. When the line is full a command is ignored and no cooldown starts.
- **A big crowd:** from 20 waiting commands on, a place only goes to someone who had none in the last ten minutes. Everyone who sent a gift gets a first spot before the rest of anybody's batch. With more than 60 paid spots waiting each gift brings fewer, and with hundreds of gifts at once a few people share a spot with their names on it. The same sentence from many accounts shows twice at most beside the game. "Show the comments" on `/control` takes them all off.
- **Ending the stream:** "End the stream" on `/control` closes the line, pops what is left for two minutes at most (gifts first), gives one last face wash, and stays on a goodbye with the names of who sent gifts. You can turn back at any time. The next stream then starts empty by itself (`src/live/ending.js`).
- The same message sent twice, bots (`BOTS` in `src/live/chatFeed.js`, and those marked in Social Stream Ninja) and anything else do nothing. Rude names and adverts show as “A viewer” (`src/live/viewerNames.js`).
- The game only reads the chat. It never posts, likes or subscribes for anyone.
- YouTube's [spam policy](https://support.google.com/youtube/answer/2801973) names rewards for likes, views or subscribers as not allowed, so keep them out of the rules.
- A name shows when the pimple lands and again when it is popped. **Next case** goes to the viewer who has waited longest.
- What waits, what is on the face and a show in progress survive a restarted round and a reloaded page. Gifts sent while the chat link is down never reach the game: add those by hand.
- The **team goal** bar (“10 more gifts and we rip the strip off”) counts gifts only and is off until you turn it on. It is set on `/control`, or with the Team goal button behind the T key.
- **Pretend viewers** show with “Test” names, and leave the names, likes and goal after a minute. Never press them in a public stream: made-up viewers are [fake engagement](https://support.google.com/youtube/answer/3399767).
- **Close-ups:** while the game pops by itself the camera goes close to every spot and creeps in while it comes out, goes back on the way to the next part of the face, and shows the whole face for a face wash and a pimple party. The switch **Go close to every pop** on `/control`, under **On the stream**, keeps the whole face in view instead (`film()` in `TreatmentController.js`).
- **Blackheads** are mostly squeezed out between the cotton buds while the game pops by itself, so the whole plug is seen; the vacuum takes every third one. By hand both work.
- **Another face by itself:** a long stream gets a new face every 20 minutes, between two pops; the spots viewers sent come along. Pick how often, or never, on `/control` under **Settings** (`src/live/newFaces.js`).
- **The count:** the line at the top now and then says how many pores, hairs and spots came out in this stream, and how long the longest one was, with the name of the viewer whose spot it was. A new record and round numbers (100, 250, 500, every 1,000) get a short message. It lasts over a reload, starts over with **New stream**, and has a switch on `/control` under **On the stream** (`src/live/tally.js`).
- **Many viewers waiting:** from six spots in the line the hands get faster, up to a good half more pops at twenty, so nobody waits as long. Small holes close by themselves about 20 seconds after the pop.
- **New cases:** in a Live round the game brings nose hair, a unibrow, beard hairs and a big cyst by itself, one at a time and at most two at once, only while four or fewer viewers' spots are waiting. The packed nose fills up with other plugs each time (usual, long, runny, stuck). Each has a switch on `/control` under **New cases**, or behind the T key. Commands and gifts don't bring them (`src/live/extras.js`).
- `/control` can do all of this without showing it on the stream. The line about Super Chat has a switch there: turn it off while the channel can't get any.
- YouTube turns Super Chat and gifts off in [private, unlisted and age-restricted streams](https://support.google.com/youtube/answer/9277801), so a private test can't show a real one.

Update the copy you stream from the day before, never on the day itself, and try it once with a test chat.

### Your admin login (Mac, one-time setup)

1. Double-click `Set Up Admin.command`, then choose a username and a password.
2. Double-click `Start Live.command`.
3. Open http://localhost:4173/admin in Chrome and sign in. You stay signed in for 30 days, counted again each time you use it.

Forgot the password? Do step 1 again. The login is kept in `~/.asmr-live`, so a new version of the game keeps it.

| | Visitors | Admin login |
|---|---|---|
| Pore Perfect | Freeplay | Freeplay, Campaign, Replay, Daily, Weekly, Shop, Clinic, Profile, Live |
| `/stream`, `/control`, pretend viewers | not on a public site | yes |
| Ads | yes, once they are turned on | none, on any page |

- `/stream` and `/control` on the computer that runs the game never ask for a sign-in, so OBS and the stream work even if the account server doesn't start.
- The server decides who is admin (`server/src/admin.js`). Only the setup script can give the role. The site has no address for it, and there is no password in the code.
- What each person sees is decided in `src/services/admin.js`. The hiding is in the browser: the code is public, so someone could open Live in their own browser, but it touches nothing of yours.
- A public site without an account server has no `/admin` page. Once a server is hosted, run `npm run make-admin` on it.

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

The second game, at `/ear-perfect`. A visit cleans the left ear, then the right: soften the wax with drops, loosen the edge with the pick, pull it out slowly, pick up the crumbs and scrape the walls, rinse, dry, then brush. **Freeplay** on its menu is one ear after another with no stars, ouches, coins or timer, and you pick the wax; **Just watch** cleans the ears by itself until you tap. Things found inside ears are kept on a little shelf (saved in the browser). Keys: **1** to **6** pick a tool, scroll or pinch (or **+** / **-**) moves the camera deeper.

- Code: `src/games/ear/`. `cases.js` has the kinds of wax, the surprises and the steps; `engine.js` is the 3D game; `EarGame.jsx` is the screens.
- Look: the face is dressed by `src/game/character/dressHead.js`, with the same skin as Pore Perfect. `film.js` is the wax on the walls, a small picture that the pick, the water and the swab paint on.
- Sounds: `public/assets/audio/ear/`, made by `src/games/ear/audio/generate_ear_sounds.py`, which also writes the list in `sounds.js`. Sounds that follow the hand go through `src/games/touch.js`: louder the faster it moves, silent while it rests.
- Coins and XP are shared with Pore Perfect (mode `ear` in `src/game/progression/`). It doesn't touch Pore Perfect's campaign, achievements or leaderboard.
- Online accounts: restart the account server after updating, so it knows the new mode.

## Smile Perfect

The third game, at `/smile-perfect`. One visit cleans a whole mouth: scrape off the tartar, pick out food, polish, rinse, suction. Keys: **1** to **5** pick a tool, scroll or pinch (or **+** / **-**) zooms.

- Code: `src/games/smile/`. `cases.js` has the kinds of tartar, the surprises and the steps; `mouth.js` builds the 3D mouth; `engine.js` is the game; `SmileGame.jsx` is the screens. It shares styles, noise helpers and three tools with `src/games/ear/`.
- **Freeplay** puts the player's own mix on the teeth (up to 20 patches, no coins or XP). **Just watch** in Freeplay cleans by itself until the first touch. Treasures found are kept on the device.
- The scraper also shaves the yellow film off the teeth (`Paint.shave` in `mouth.js`), and tartar loses flakes before a piece breaks off (the cracks in `tartar.js`).
- Sounds: `public/assets/audio/smile/`, made by `src/games/smile/audio/generate_smile_sounds.py`, the same way as Ear Perfect's.
- Coins and XP are shared (mode `smile`), with the same rules as Ear Perfect. Restart the account server after updating.

## Pop Perfect

The fourth game, at `/pop-perfect`: bubble wrap and pop-it sheets. Tap or slide to pop. It is light and needs no 3D.

- Code: `src/games/pop/`. `PopGame.jsx` is the game and its screens; `sound.js` plays the pops.
- No coins, XP or account.

## How to play

This part is about Pore Perfect.

1. Opening the game starts a **Freeplay** round with the next **customer with a story**: two short lines, a reason to hurry and an ending. The ✕ on their card skips them, a switch under Pause turns them off, and after a mix of your own the game opens with your mix. Every word is in `src/game/data/stories.js`. Pause, then **Leave this round**, to choose what is on the face, the face (11 realistic ones) and the outfit. The other modes are on the admin's menu.
2. In the other modes every visit is a **new random mix of cases** in random spots: 12 on the first customers, up to 16 on the hardest, with harder kinds (deep cysts, ingrown hairs, milia) as you go.
3. Treat them **in any order, with any tool**. The tool tray shows how many cases each tool has left. Using the wrong tool just shows a hint, or turn on **Auto** in the tool tray and pressing a case picks the right tool for you. **Next case** (or **N**) takes you to another case with the right tool in hand.
4. A pop leaves a **hole** with bits of gunk around it. Press the hole with the foam cleanser or the serum to clean it out and close it (Auto picks the cleanser, or the cold cotton for a whole nose of open pores). The clock stops at the last pop, and the holes don't change the score. **Just watch** closes the hole of a giant pimple or a cyst with the cold cotton right after the tissue, and sews every third one with the **needle** (it closes by itself when many spots are waiting). In a Live round the oldest hole closes by itself when the face fills up. Deep bumps and giant pimples **bleed** a little, and so do some of the others, mostly after a slip: a bead in the hole, sometimes a thin run down the skin. The tissue, the cleanser and the serum take it off. **Less gore** in Settings and the pause menu turns the blood off.
5. What comes out **stays on the skin** beside its hole. The vacuum pulls it in (its glass fills up), a strip takes it along, and the **tissue** wipes it up with the blood. A strip or tissue then turns around to show everything it picked up.
6. A **giant pimple** squeezes out a long rope of paste that coils up into a pile.
7. A **packed nose** is one case with hundreds of pores. Hold the loop and glide: they pop one after the other. The vacuum, the pore strip and the **spatula** work on it too: slide the spatula over the skin and it pushes several plugs out at once and carries them along on its edge. At the end, hold the **cold cotton** on the empty pores and they close one after the other. The skin stays damp and shiny for a while. **Just watch** does it as soon as a nose is empty: tissue, cold cotton, then a look at the clean nose. The counter at the top shows the pores out and the longest one. In Freeplay four sliders set how many plugs there are, how long, how hard (runny ones slither out, stuck ones have to be worked loose until they snap; a warm towel helps) and their color. They're saved on the device, with a Reset.
8. **Nose hair**, a **unibrow** and **beard hairs** are three cases in Freeplay, and in a Live round when the streamer has them on. The tweezers take one hair at a time: press on a hair, drag it away until the skin comes up and the root lets go. On a unibrow or a beard the strip is a **wax strip**: press it on, wait until it sets, then peel it off with all the hairs. **Just watch** plucks a few and waxes the rest.
9. A **big cyst** (Freeplay and Live) takes three steps: open it with the lancet along the dotted line, squeeze it empty with the swabs, then draw the sac out with the tweezers. Auto picks the right tool for each step. With Less gore on it stays clean.
10. The **UV light** (bulb button or U) makes clogged pores glow. Every tool still works under it.
11. The round ends when the face is clear and the holes are closed (or press **Finish** any time). Results: score, stars, medal, coins and XP, and a before/after slider. With a packed nose, hairs, a big cyst or a giant pimple the slider shows that place from close by. **Save picture** makes one picture of before and after side by side with the pores cleared, the longest one and the hairs, wide on a computer and tall on a phone.

| Tool | For | How |
|---|---|---|
| Extraction loop | whiteheads, deep bumps, milia | press, then pull along the arrow (deep bumps: keep the pressure in the green) |
| Cotton swabs | juicy pimples | hold until it pops |
| Extraction loop, vacuum or strip | a packed nose | glide the loop or the vacuum over it, or lay a strip across |
| Spatula | a packed nose, blackheads, clogged pores | hold and slide it over the skin |
| Cold cotton | empty pores and holes | hold it on them until they close |
| Needle | the big hole of a giant pimple or a cyst | press for a stitch, or hold until it is sewn closed; the thread and the line fade by themselves |
| Tissue | loose strands and blood | hold and wipe |
| Lancet, swabs, tweezers | big cysts | open along the dotted line, hold to squeeze, drag the sac out slowly |
| Tweezers | nose hair, unibrows, beard hairs | press on one hair and drag it away |
| Tweezers | ingrown hairs | grab and pull slowly along the arrow |
| Pore vacuum | blackheads, clogged pores | hold and glide over them |
| Pore strip | blackhead clusters on the nose; wax for unibrows and beards | press and hold until it sets, then drag to peel slowly |
| Cleansing brush | oily, flaky, makeup and grime patches | scrub across |
| Clay mask | congested skin | paint it on, wait until it dries pale, then wipe it off |
| Pimple patch | angry spots | tap to stick it on, wait until it turns white, then drag to peel |
| Foam cleanser, serum | the holes pops leave | hold on a hole until it closes, or wash the whole face |
| Warm towel | optional care | for a small bonus |

Touching the eyes, lips or nostrils with a tool makes the customer flinch and say "Ouch!"; after a couple of warnings it counts as a small mistake. Each customer has a voice that matches them.

Modes: visitors get Freeplay, and the admin login gets all of them. Campaign (10 customers that unlock in order), Replay (customers you finished), Freeplay (choose how many of each case, add more mid-round, no timer, no coins), Daily challenge and Weekly event (with special guests). Spend coins on tool upgrades (Shop) and clinic themes and decorations (Clinic).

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

## What all four games share

Everything here is in `src/extras/`, with one small hook in each game. None of it shows on a stream, and play next and the daily special are hidden for the admin.

- **Before and after picture:** a button at the end draws one card with both pictures. A phone opens its share sheet, a computer downloads it. `picture.js` saves it, `src/game/resultCard.js` draws it. Nothing is sent anywhere by the game itself.
- **Play next:** a card at the end leads to the game that wasn't opened for the longest time.
- **Today's specials:** one customer or sheet in each game, the same for everybody that day, worked out from the date (`daily.js`), so no server is needed. They are listed on the home page, and `?daily` behind a game's address opens it.
- **Settings:** volume, vibration (only on phones whose browser can vibrate, so not on iPhones) and less gore. One choice counts in all games. In Pore Perfect less gore means no blood, in Ear and Smile Perfect milky wax and tartar instead of brown. Pop Perfect has nothing to tone down.

## On a phone

Phones get a small room, a small light file and small collars (made by `src/game/scene/make_light_files.py`), a closer face, and calmer shadows. The first download is about 1.8 MB of game files instead of 4.6 MB. `src/app/device.js` says what counts as a phone.

## Settings

**Auto tool** (off unless you turn it on: the tool in hand only changes when you pick another) and **First-round guide** (shows the short how-to again) are under Treatment screen.

Graphics Auto / Low / Medium / High. **Auto** (the default) starts from a guess for the device and steps down or up with the frame rate. Changing quality applies at once (the 3D view isn't rebuilt). Reduce motion, separate volume sliders for ASMR, tools, cleaning, water, reactions, ambience, music and interface, mute all, music on/off, hints and camera speed.

## Project layout

```
src/main.jsx        routes: / hub, /privacy, /about, /contact, each game's path
src/hub/            the game hub: site.js (site name, contact email), games.js (the game list), pages
src/ads/            Google AdSense: config.js (all switches), slots, rewarded ads, cookie banner
src/games/          Ear Perfect, Smile Perfect and Pop Perfect, one folder each; what Ear and Smile share is beside them (touch.js, fx.js, warm.js, audio/render.py)
src/live/           the Live screen: chat feed, viewer line, name checks
src/app/            Pore Perfect app shell, stores, module joins (CORE); GameRoute.jsx is its entry
src/screens/        all screens: loading, menu, customers, treatment, results, profile, clinic, shop, settings
src/components/     shared UI, icons, character picker
src/game/scene/     canvas, lighting, room, camera controls
src/game/character/ head loading, skin (skinDetail.js: pores, oil, soft light), rounder heads, eyelids, face areas, expressions, outfits
src/game/treatment/ blemishes, treatment steps, scoring, effects   (see its README for events)
src/game/tools/     the eleven tools (MoreTools.js: tweezers, swabs, strip, clay mask, patch)
src/game/audio/     AudioManager, sound list, settings panel, sound generator (recordings.js: real recordings, see AUDIO_LICENSES.md)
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

1. Put the site on your own domain and add it in AdSense. Prove it is yours with the meta tag, placed in the `<head>` of `index.html`.
2. Replace the line in `public/ads.txt` with the one AdSense gives you.
3. Once approved, paste your publisher id into `client` in `src/ads/config.js`.
4. Make four display ad units in AdSense and paste their `data-ad-slot` numbers into `units`: `home`, `homeSide`, `results`, `menus`. Several places share a unit.
5. In AdSense › Privacy & messaging, publish Google's consent message for the EEA, UK and Switzerland. The site has no cookie box of its own.
6. If you turn on Auto ads in AdSense, use only Anchor and Vignette, and exclude `/pore-perfect`, `/ear-perfect`, `/smile-perfect`, `/pop-perfect` and `/stream`, so no ad can land on a treatment or on your stream.
7. Set `gameAds: true` only after Google approves the site for H5 Games Ads. That turns on the full-screen and reward ads. With online accounts, also set `AD_REWARDS=on` for the account server; until then it refuses to pay ad rewards.

### Where the ads are (each has its own `on` switch in `config.js`)

The homepage and the results start with few ads on purpose. Switch more on once AdSense is running well.

| Page | Banners |
|---|---|
| Homepage | 1 (under "Coming soon"), plus a side one on computers. Off: top, end |
| Results in Pore, Ear and Smile Perfect | 1 (150px below the buttons). Off: under the score, under "More games" |
| Shop | 3 (top, halfway, end) |
| Profile | 3 (top, above the leaderboard, end) |
| Pore Perfect's customer picker and clinic decorating, Pop Perfect's sheet picker | 1, at the end |
| Treatments, popping, loading, menus, Freeplay setup, settings, info pages | none |

With `gameAds` on: a skippable full-screen ad every 3 rounds, and reward ads (double coins, daily bonus, outfit trial, tool upgrade). Rewards are given only when Google reports the ad was watched to the end, and each reward is paid once per period. Google gives the server no proof of that, so a cheater could claim one unseen.

### Rules to keep

- No ads during play or next to game controls. See [ad placement policies](https://support.google.com/adsense/answer/1346295).
- Never more ads than content on a screen, and none on loading or menu screens. See [publisher policies](https://support.google.com/adsense/answer/10502938).
- No home-made sticky banner on phones. Google allows [those on computers only](https://support.google.com/adsense/answer/10734935).

If AdSense flags "more ads than content", turn off in this order: `picker`, `clinic`, the shop and profile banners. If it flags accidental clicks, raise `interstitial.everyRounds`.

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
