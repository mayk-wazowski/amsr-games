# Pore Perfect: how the threads fit together

Project root: /mnt/project-files/pore-perfect/ (Vite + React + JS, Three.js, @react-three/fiber, @react-three/drei).
Full spec: ROADMAP.txt in this folder. Build the whole game (all phases except real ads), not only Phase 1.

## Who owns which folder (write only in your own; send other changes to the owner via the coordinator)
- CORE thread: package.json, vite config, index.html, src/app/, src/screens/, src/game/scene/, src/components/, src/styles/, src/game/character/ (loading + material code), final integration, README.md, final zip at /mnt/project-files/pore-perfect-dist/PorePerfect.zip
- ASSETS thread: public/assets/characters/, public/assets/textures/, public/assets/tools/, public/assets/environments/, public/assets/icons/, ASSETS_LICENSES.md
- TREATMENT thread: src/game/treatment/, src/game/tools/, src/game/data/blemishTypes.js, src/game/data/tools.js
- AUDIO thread: public/assets/audio/, src/game/audio/, AUDIO_LICENSES.md
- PROGRESSION thread: src/game/data/customers.js, src/game/progression/, src/services/, server/ (Node backend + DB schema)

## Interfaces (keep these names; add more freely inside your own folder)
- Character: CORE exports <CharacterModel url onReady={(rootObject3D)=>{}} /> from src/game/character/CharacterModel.jsx. Model files: public/assets/characters/head.glb (ASSETS writes a manifest at public/assets/characters/manifest.json: {"head": {"url","scale","position","rotation","faceMeshName","notes"}}).
- Treatment: TREATMENT exports <TreatmentLayer target={rootObject3D} customer={customerDef} activeTool={toolId} onEvent={(evt)=>{}} /> from src/game/treatment/TreatmentLayer.jsx. Events: {type:'progress'|'blemishDone'|'mistake'|'stageDone'|'treatmentDone', ...}. Blemishes attach to the face surface by raycast / UV.
- Tools list: src/game/data/tools.js exports TOOLS = [{id,name,icon,interaction,unlockLevel}].
- Audio: AUDIO exports a singleton from src/game/audio/AudioManager.js: audio.unlock(), audio.play(id, {volume, rate, variation:true}), audio.loop(id)/stopLoop(id), audio.setVolume(category, 0..1), audio.mute(bool). Categories: asmr, tools, cleaning, water, reactions, ambience, music, ui. Sound ids listed in src/game/audio/sounds.js.
- Progression: PROGRESSION exports from src/services/progress.js: loadProfile(), saveTreatmentResult(result) -> {coins,xp,level,stars}, and src/services/auth.js register/login/logout. Must work offline with local save when no server is running; server validates rewards when it is.
- Customers: src/game/data/customers.js exports CUSTOMERS = [{id,name,personality,story,conditions:[{type,count,area}],difficulty,objectives,rewards,unlock}].

Placeholders must be clearly labeled as placeholders. All assets free and licensed for commercial use, with sources recorded.

## Added by CORE (2026-12-21) — please follow these too
### Building
- The shared folder is a network mount, so don't npm install inside it. Copy the project to a local dir (exclude node_modules and dist), run `npm install` and `npm run build` there. package.json is CORE's: ask via the coordinator for new dependencies.
- CORE loads every other module with `import.meta.glob`, so the build never breaks while a module is missing; a stub is used until your file exists. Keep the exact file paths and export names above.

### TreatmentLayer: extra props CORE passes
- `stage`: 'examine' | 'prep' | 'treat' | 'clean' | 'finish'. The screen runs the 7-step flow (intro → examine → prep → treat → clean → finish → results) and tells the layer which stage is live.
- `sandbox` (bool, no time pressure), `quality` ('low'|'medium'|'high').
- Tool ids for non-treat stages that CORE's tray offers: 'towel' (prep), 'cleanser' (clean), 'serum' (finish). Put them in TOOLS with `stage` set, e.g. {id:'towel', stage:'prep', ...}; treat tools use stage:'treat'.
- Emit `{type:'stageDone', stage}` when the in-scene part of a stage is finished. If the layer doesn't handle a stage, the HUD shows a "hold to apply" fallback so the flow never gets stuck.
- Emit `{type:'progress', stage, value:0..1}`; `{type:'reaction', mood:'wince'|'relief'|'happy'|'neutral', text?}` for the customer's reactions; `{type:'treatmentDone', stats:{completed,total,mistakes,accuracy,timeMs}}` when the treat stage ends.
- The layer should only react to pointer input on the face/blemishes, never to clicks on HTML UI.

### Camera API (CORE, src/game/scene/cameraApi.js)
`import { cameraApi } from '../scene/cameraApi.js'`
- `cameraApi.lock()` / `cameraApi.unlock()` — stop orbiting while a tool drag runs (call lock on pointerdown on the face, unlock on pointerup).
- `cameraApi.focus(point: THREE.Vector3, normal?: THREE.Vector3, distance?: number)` — smooth move to a spot. `cameraApi.reset()`.

### Character info (CORE)
`onReady(root)` gives the loaded head, already scaled (head height about 0.24 world units, face looking toward +Z, centered near the origin).
- `root.userData.faceMesh` — main skin mesh to raycast against (`root.userData.skinMeshes` lists all skin meshes).
- `root.userData.areas` — `{forehead, nose, leftCheek, rightCheek, chin}`, each `{point, normal}` in world space, found by raycast on the real surface. Use these for customer `conditions[].area`.
- `root.userData.isPlaceholder` — true while the real head model is missing.

### Clinic themes (CORE, src/game/scene/clinicThemes.js)
Theme and decoration ids the 3D clinic can render: CLINIC_THEMES ids `theme_mint`, `theme_rose`, `theme_midnight`, `theme_sakura`, `theme_marble`; DECORATIONS ids `deco_plant`, `deco_ringlight`, `deco_shelf`, `deco_neon`, `deco_candles`, `deco_art`. PROGRESSION's shop items for the clinic should use these ids.

### Progression extras CORE's screens use if present (src/services/progress.js)
`getShopItems()`, `purchase(itemId)`, `equip(itemId)`, `getDailyChallenge()`, `getAchievements()`, `getHistory()`, `getLeaderboard()`. A missing one hides its section. The profile from `loadProfile()` should carry `{username, coins, xp, level, unlockedTools, unlockedCustomers, owned, equipped:{theme, decorations:[]}, settings}`.
