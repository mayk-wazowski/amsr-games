# Pore Perfect audio: sources and licenses

**Every sound and music track in `public/assets/audio/` is original work, synthesized from scratch for Pore Perfect.**
No samples, recordings, sound libraries, AI generation services or third-party music were used.

- Source: `src/game/audio/generator/` (Python: numpy + scipy; encoded with ffmpeg's libvorbis and libmp3lame).
- License: original, synthesized. Owned by the Pore Perfect project; free to use commercially, in videos and on livestreams. No attribution needed.
- Version 2 (Dec 21): towel, steam, pops, squeezes, vacuum, brush, foam and cream remade with granular textures, friction models and noise-excited resonators for a close-mic, tactile sound; new ASMR layers and sounds for tweezers, pore strip, cotton swabs, clay mask and pimple patch; four customer voice sets (f1 younger feminine, f2 older feminine, m1 younger masculine, m2 older masculine) including 'ouch' and 'hey' reactions. Customer voices are formant-synthesized, not recordings of anyone.
- Version 3 (Dec 24): every pop, squeeze, pull, peel, pluck and slurp remade in `recipes_pop.py`, in stereo: a real 'pop' that lands with the picture, wet squish instead of fine crackle, warm lows and less around 5 kHz, as studies of ASMR sounds suggest (Shimokura 2022, doi 10.3390/audiolres12050056; pmc.ncbi.nlm.nih.gov/articles/PMC11444235). New: juicy pop, giant pop, stretch loop, strip rip, hole closing. Still original: nothing was copied from those studies or from any recording.
- Version 4 (Dec 26): the popping, pulling, peeling, vacuum and swab sounds remade again in `recipes_wet.py`, plus new ones for blood, long strands, packed pores, the tissue and the vacuum glass. Version 3 leaned on a pure tone and sounded like a cartoon bubble; these are built from separate little tears and slips sounding through a small moving hollow. Background read for it: Minnaert bubbles and rising pitch (Moss et al. 2010, gamma.cs.unc.edu/SoundingLiquids), stick and slip in peeling tape (PMC3961747), ASMR and ear difference (PMC9598278), uneven repeating patterns (arXiv 2504.00621). Nothing was copied from them. The Dec 24 pops live on in `pop/`, for Pop Perfect's bubble wrap.
- Real recordings: none used. Freesound downloads need an account and API key, the Sonniss GDC bundles are tens of GB, and BBC Sound Effects (RemArc) is licensed for non-commercial use only, so it can't ship in this game. If you later add a CC0 recording, list it here with its link and license.
- Techniques: physical-model water bubbles (van den Doel bubble model), modal synthesis for metal tools and chimes, formant synthesis for the customer's non-verbal reactions, FM electric piano, subtractive pads, filtered-noise textures, synthetic convolution reverb.
- Tools used to make them: numpy (BSD), scipy (BSD), pyloudnorm (MIT), ffmpeg (LGPL/GPL). These are build tools only; none of their code ships with the game.

## Files

| Folder | Sound ids | Files (OGG + MP3 each) | Source / license |
|---|---|---|---|
| asmr/ | pop (18), wet_tail (16), squelch (14), squeeze (8), squeeze_loop, squeeze_bit (14), pop_small (12), pore_tick (14), hair_pull (7), extract_complete (8), pop_juicy (12), pop_giant (7), stretch_loop, stretch_bit (18), strand_pull (18), strand_long (8), plug_tug (12), plug_snap (14), plug_soft (12), hair_tug (10), hair_pluck (16), cyst_cut (12), cyst_open (6), sac_slide (12), sac_out (6), blade_touch (8), scrape_loop, scoop_pop (16), cold_dab (6), cold_loop, pore_close (14), skin_snap (8), scrape_bit (14), ice_tick (10), strip_rip (7), strip_haul (4), blood_bead (8), tissue_touch (6), tissue_loop, tissue_lift (6), hole_close (8), gunk_ooze (6), skin_tap (8), skin_rub (6), skin_rub_loop, strip_peel (6), strip_peel_loop, peel_bit (18) | 440 | original, synthesized |
| tools/ | tool_pickup (4), tool_putdown (4), tool_select (3), vacuum_loop, vacuum_start, vacuum_stop, vacuum_slurp (12), pore_suck (12), vacuum_empty (5), pump (5), dab (10), cream_rub (6), glove_move (6), glove_snap (3), tweezer_click (8), tool_tap (5), cap_open (4), cap_close (4), serum_drop (6), dropper_squeeze (4), tweezer_pluck (9), hair_slip (5), strip_press (5), swab_press (8), swab_roll (10), patch_apply (4), patch_peel (6) | 151 | original, synthesized |
| cleaning/ | brush_loop, brush_stroke (8), foam_loop, foam_lather (5), foam_wipe (6), cotton_swipe (8), mask_brush (6), mask_wipe (6) | 41 | original, synthesized |
| water/ | drip (6), splash (3), rinse_loop, towel_press (8), towel_lift (6), towel_wring (4), steam (4), steam_loop, spray_mist (5), towel_pat (5) | 43 | original, synthesized |
| reactions/ | react_relief_f1 (3), react_relief_f2 (3), react_relief_m1 (3), react_relief_m2 (3), react_content_f1 (3), react_content_f2 (3), react_content_m1 (3), react_content_m2 (3), react_approve_f1 (3), react_approve_f2 (3), react_approve_m1 (3), react_approve_m2 (3), react_happy_f1 (3), react_happy_f2 (3), react_happy_m1 (3), react_happy_m2 (3), react_wince_f1 (3), react_wince_f2 (3), react_wince_m1 (3), react_wince_m2 (3), react_breath_f1 (3), react_breath_f2 (3), react_breath_m1 (3), react_breath_m2 (3), react_ouch_f1 (4), react_ouch_f2 (4), react_ouch_m1 (4), react_ouch_m2 (4), react_annoyed_f1 (4), react_annoyed_f2 (4), react_annoyed_m1 (4), react_annoyed_m2 (4) | 104 | original, synthesized |
| ui/ | ui_click (4), ui_hover (3), ui_confirm (2), ui_back (2), ui_error (2), ui_toggle_on, ui_toggle_off, ui_open (2), ui_close (2), ui_type (4), mistake (2), success_chime (3), sparkle (3), stage_complete, treatment_complete, star_1, star_2, star_3, count_milestone, coin (3), xp_tick (2), level_up, purchase | 44 | original, synthesized |
| ambience/ | amb_spa, amb_treatment | 2 | original, synthesized |
| pop/ | Pop Perfect's own copies of pop, pop_small, squelch, squeeze and strip_peel | 30 | original, synthesized |
| music/ | music_spa, music_lofi, music_results | 3 | original, synthesized |

Total: 186 sound ids (plus 12 alias names such as react_ouch, ui_whoosh, chime), 1102 files in each format.

## Levels

- One-shots are normalized by short-term loudness per sound type (pops loudest at about -13 to -17 LUFS, hover ticks quietest at about -34 LUFS).
- Loops and music are normalized by integrated loudness (music -24 LUFS, ambience -32 to -36 LUFS).
- Nothing peaks above -1 dBFS (true peak). The game also runs a safety limiter, so stacked sounds never clip on a recording or stream.
- All loops are built circularly, so they repeat with no click or gap.

## Regenerating

```
cd src/game/audio/generator
python3 -m pip install numpy scipy pyloudnorm
python3 generate_sounds.py --out ../../../../public/assets/audio --js ../sounds.js
```

The output is deterministic (fixed seeds), so the same files come out every time. Edit recipes in `recipes_wet.py` (pops and pulls), `recipes_asmr.py`, `recipes_sfx.py` or `recipes_tonal.py` and the registry in `generate_sounds.py`.

## Adding real recordings

Record close to the phone's microphone in a quiet room, many takes in one file with a short pause between them. Then:

```
cd src/game/audio/generator
python3 add_recordings.py pop my_pops.m4a              # use only the recordings
python3 add_recordings.py squelch slime.m4a --mode mix # play them among the made ones
python3 add_recordings.py pop --remove                 # back to the made sounds
```

It cuts the file into takes, trims them, matches the loudness and fills in `src/game/audio/recordings.js`. Write down here what was recorded and by whom.

## Ear Perfect

The sounds in `public/assets/audio/ear/` are original too: synthesized by `src/games/ear/audio/generate_ear_sounds.py`, with no samples or recordings. Remade on Dec 27 from the same building blocks as Pore Perfect's version 4 (`recipes_wet.py`).

## Smile Perfect

The sounds in `public/assets/audio/smile/` are original too: synthesized by `src/games/smile/audio/generate_smile_sounds.py`, with no samples or recordings. Remade on Dec 27, as Ear Perfect's.
