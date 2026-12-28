# Treatment layer (TREATMENT thread)

Blemishes on the face, the six tools, stage logic and scoring. Fictional and
cosmetic: these are game interactions, not skincare instructions.

## Mount (CORE already does this in GameCanvas.jsx)

```jsx
import TreatmentLayer from '../game/treatment/TreatmentLayer.jsx';

<TreatmentLayer
  target={root}            // CharacterModel onReady root (uses root.userData.faceMesh and .areas)
  customer={customer}      // conditions [{type,count,area}], difficulty 1..5, parTimeSec, quotes {ouch,happy}
  activeTool={toolId}      // towel | extractor | vacuum | brush | cleanser | serum | null
  stage={stage}            // examine | prep | treat | clean | finish
  sandbox={false}          // no clock in the score
  quality="medium"         // low trims particles
  toolLevels={{ extractor: 2 }} // upgrades: speed and forgiveness per level (data/tools.js)
  onEvent={onEvent}
  ref={layerRef}           // optional: layerRef.current.focusNext() frames the next untreated blemish
/>
```

Mount it inside the same parent as the character (any transform is fine). It
works on any mesh: blemishes are raycast onto the real surface and anchored to
triangles, so they follow skinning, morph targets and head movement.

## Events (`onEvent`)

| type | fields | when |
|---|---|---|
| `ready` | total, blemishes[] | blemishes placed |
| `progress` | stage, value 0..1, done?, total? | any stage advances |
| `stageDone` | stage | prep, treat, clean or finish is finished in the scene (examine never auto-ends) |
| `blemishDone` | id, blemishType, quality, area | one target cleared |
| `mistake` | reason (slip, pressure, suction, sore), text, blemishId, blemishType, expected, stage | forgiving mistake; text is ready to show |
| `reaction` | mood (wince, relief, happy), text, soundPlayed | customer reaction; the layer already played the reaction sound |
| `treatmentDone` | stats {completed,total,mistakes,accuracy,timeMs,quality,score,stars,breakdown,allDone,parTimeSec,sandbox,customerId,byType} | treat stage ends (all clear, or the stage was left) |
| `pores` | out, total, longest (mm) | a packed nose: pores come out (at most 5 times a second) |
| `holes` | left | a hole opened or closed |
| `hint` | text | wrong tool on a target, tool used in the wrong stage, vacuum on bare skin. Worth a small toast |
| `hover` | blemish {id,type,name,tool,hint} or null | pointer moves onto or off a blemish (tooltip) |
| `inspected` | all | every blemish has been looked at during examine |

## Live state for a HUD

```js
import { useTreatmentState } from '../game/treatment/store.js';
const s = useTreatmentState(); // { stage, tool, done, total, progress, hover, hint, mistakes, prepBonus }
```

## What each tool does

- **Warm towel (prep):** press on the face. The towel drapes over the real surface, steam rises; hold until warm. Softened skin makes treatment 20% easier.
- **Extraction loop (treat):** snaps onto the bump under the pointer. Whiteheads, milia, ingrown hairs (and blackheads): press, then drag along the arrow; sideways wobble or a yank slips. Deep bumps: hold to build pressure, release to ease, keep the needle in the green arc.
- **Cotton swabs (treat):** also squeeze a blackhead out whole, when they are in hand.
- **Pore vacuum (treat):** hold and glide over blackheads and clogged pores; plugs lift out and shoot up the nozzle. On bare skin the LED turns amber; parking there is a small mistake.
- **Cleansing brush (treat):** spinning head, needs movement; oily, flaky, makeup and grime patches clear in blotches with a foam trail. Scrubbing a raised bump makes them wince.
- **UV lamp** (`UVLight.js`, switch `uvLamp` in `store.js`, key U): a violet circle that follows the pointer. `underLamp(material, glow)` lets a material react to it. The lamp is always part of the shaders, so turning it on builds nothing new.
- **Giant pimple** (`Paste.js`): a rope of paste that coils up below the hole while it is squeezed.
- **Packed nose** (`packedNose`, `PoreField.js`): hundreds of pores as one case. The loop pops them while it glides, the vacuum pulls them into its glass, a strip takes all that is under it. `controller.refillNose()` fills it up again.
- **Tissue:** wipes up loose strands and blood, then turns around to show them (`Haul.js`). It does not close holes.
- **Foam cleanser (clean):** rub foam over the glowing zones; when all are lathered the foam rinses away with the residue.
- **Glow serum (finish):** tap to drop serum, keep holding and move to spread it over each zone; finishes with a glow.

Camera: the layer calls `cameraApi.lock()` while a tool stroke runs and `unlock()` after, and a quick tap on a blemish calls `cameraApi.focus()`.
Sound: through `src/game/audio/AudioManager.js` with AUDIO's ids (see `sfx.js`); silent if audio is missing.

## Files

- `TreatmentLayer.jsx` React wrapper, `TreatmentController.js` engine, `SkinOverlay.js` skin shader patch,
  `Strands.js` every strand on the face in one draw call, `PoreField.js` packed nose, `Blood.js` beads and runs, `Haul.js` strips and tissues that show what they pulled,
  `Surface.js` raycast/anchors/placement, `Blemishes.js` domes and state, `Fx.js` particles,
  `Cue.js` rings and arrows, `Scoring.js`, `store.js`, `sfx.js`, `TreatmentSteps.js`.
- `../tools/` tool behaviours and procedural 3D tool models.
- `../data/blemishTypes.js` (10 types + aliases), `../data/tools.js` (6 tools + upgrades).
