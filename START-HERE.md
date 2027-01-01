# START HERE

Notes to pick this project up again at any time, with any AI or by hand. Last updated: January 1, 2027.

**Starting a new AI chat?** Give it this repository and say: "Read START-HERE.md and README.md first. Tell me your plan in short, plain words and wait for my yes before you build."

## What this is

A website with four relaxing games, made for players and for livestreams:

- **Pore Perfect:** pop pimples and clean skin in 3D. This is the main game, and the one for the live.
- **Ear Perfect:** clean out ear wax.
- **Smile Perfect:** scrape and clean teeth.
- **Pop Perfect:** pop bubbles.

## Where it stands

- Everything finished so far is in the `main` branch. 319 tests passed on December 31, 2026.
- It is not online yet. It runs on your own computer.
- Not tried yet: OBS, a phone, real YouTube chat, real gifts.
- The Ear and Smile sounds made later are NOT in `main`. They are in the branch `claude/ear-smile-sounds-like-pore`.

## How to start it

**To play:** install Node.js 22.13 or newer, open a terminal in this folder, then:

```bash
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173.

**To stream on a Mac:** double-click `Start Live.command`. Two windows open:

- the **stream page**, the only one that goes in OBS
- the **controls**, only for you

For a phone-shaped stream, use `Start Live Tall.command` instead.

## How to play

**Pore Perfect**
1. A customer comes in. Pick a tool, or turn on **Auto** and the game picks it for you.
2. Press, hold or pull on a spot until it pops.
3. Wipe with the tissue, then close the hole with the cleanser or the serum.
4. Press **Next case** to go to the next spot. Press **Finish** to see before and after.

**Ear Perfect:** drops, loosen the wax, pull it out slowly, clean the crumbs, rinse, dry, brush.

**Smile Perfect:** scrape the tartar, pick out food, polish, rinse, suction.

**Pop Perfect:** tap or slide over the bubbles.

**Viewers on your live:**
- type `pimple`, `blackhead` or `giant` to put one on the face
- send a gift: the bigger the gift, the bigger the pimple
- type `pop` to hit the boss, and `1`, `2` or `3` to vote, when you turn those on

Every tool, key and setting is in README.md.

## What to do next, in order

1. **Private test.** Make an unlisted YouTube stream with OBS and your real chat, for about an hour. Try typing, pretend gifts, sound and ending the stream. Also open the games on a phone. Write down what breaks.
2. **Pick the new look** for the homepage and menus: Night (dark, like the live page), Bright (white) or Big picture (the game fills the screen). Then build it, with the new Pop Perfect.
3. **Fix the small problems** in the list below.
4. **Go live**, once the private test is fine. Don't change code on the day of a stream.
5. **Put the site online.** It needs a domain, a contact email, and a picture for shared links. Ads come after that, because they need the domain and Google's approval.

## What to fix

**On the live**
- [ ] The new-subscriber card can cover a small gift's card on the wide page (`src/live/widgets.css`, `src/live/live.css`).
- [ ] Name labels can hide behind the vote card (`src/live/tags.js`).
- [ ] Damaged saved data can leave the controls page blank.
- [ ] One growing TikTok gift can count up to 4 times on the team goal. YouTube is not affected.
- [ ] The relay between the stream page and the controls needs a stricter check of who is calling (`server/live/relay.js`).

**On the website**
- [ ] A download that hangs can hold up the face.
- [ ] Sounds can pile up and play together after the phone or computer stops the audio (`AudioManager`).

Gifts sent while the chat link is down never reach the game. Add those by hand in the controls.

## What to improve or add

- [ ] **Homepage and menus:** replace the plain green and the hard-to-read font.
- [ ] **Pop Perfect:** remake it with 3D slime. Press a bubble until it bursts, and the slime fills a jar. Check its speed on a phone.
- [ ] **Sounds:** the pops need better ones. Don't make them with code again. Recording real sounds works best (`src/game/audio/generator/add_recordings.py`).
- [ ] **Ear and Smile sounds:** listen to the ones in the branch named above, then decide.

## Rules for whoever works on it

- Plan first, in short and plain words. Build only after the owner says yes.
- Work on a new branch. `main` changes only after the owner says yes.
- Before every push, run `npm run build`, then `cd server && npm install && npm test`.
- Play the visitors' version before you call something ready.
- Never put passwords, keys, `.env` files or the chat session ID in this repository. Anyone can read it.
- No rewards for likes, follows or subscribing. YouTube's rules don't allow it.
- Don't copy files, faces, sounds or names from other games.
- Don't put the site online or start a stream unless the owner asks.
- **Every push updates this file too:** tick off or remove what is fixed, add new problems you found, put what to fix next on top, and change the date at the top.

## If an update breaks the game

The version before the December 31 update is commit `5b3ef7bcb77593ef3ae48ff9b29df6de9e324db5`.

## Where things are

| What | Where |
|---|---|
| Homepage | `src/hub/` |
| Pore Perfect | `src/game/`, `src/screens/` |
| Ear, Smile, Pop | `src/games/` |
| Live page, chat, gifts, controls | `src/live/` |
| Ads (off) | `src/ads/` |
| Accounts and tests | `server/` |
