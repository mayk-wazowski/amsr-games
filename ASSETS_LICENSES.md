# Pore Perfect: visual asset sources and licenses

Every 3D model, texture and icon in `public/assets/characters/`, `public/assets/tools/`,
`public/assets/environments/`, `public/assets/textures/` and `public/assets/icons/` is listed here.
All are free to use in a commercial game. Two need a credit line in the game (see "Credits to show").

## Credits to show in the game (required)

Put these lines on a Credits or About screen (the Rocketbox line is required by the MIT License, which also asks that its notice below ships with the game):

> Customer head: "Infinite, 3D Head Scan" by Lee Perry-Smith (Infinite-Realities, ir-ltd.net), licensed under CC BY 3.0 (creativecommons.org/licenses/by/3.0). Based on a work at triplegangers.com. Modified: textures upscaled and re-mastered, pore detail and facial expressions added.
>
> Customer characters: Microsoft Rocketbox Avatar Library, Copyright (c) 2020 Microsoft, MIT License (github.com/microsoft/Microsoft-Rocketbox).
>
> Potted plant: "Diffuse Transmission Plant" by Eric Chadwick / Darmstadt Graphics Group, from the Khronos glTF Sample Assets, licensed under CC BY 4.0 (creativecommons.org/licenses/by/4.0). Textures resized.

## Third-party assets

| File | Source | Author | License | Changes |
|---|---|---|---|---|
| characters/head.glb, characters/head_lite.glb | three.js repository, examples/models/gltf/LeePerrySmith (commit ef8cc643), github.com/mrdoob/three.js | Lee Perry-Smith, Infinite-Realities (scan based on a work at triplegangers.com) | CC BY 3.0. License file: "Do what you want with the files, but always mention where you got them from" | Rescaled to metres, re-centred, UVs flipped to glTF convention. Albedo, normal and specular maps upscaled to 2K; pore and fine-detail normals added from the original 4K displacement map plus procedural noise; roughness/AO map derived from the specular map. Three expression morph targets (wince, happy, relief) and surface anchor points added. |
| characters/customer_f01, _f03, _f05, _f11, _f12, _m04, _m05, _m09, _m10, _m12 (.glb) and characters/portraits/*.webp | Microsoft Rocketbox Avatar Library (Assets/Avatars/Adults: Female_Adult_01, 03, 05, 11, 12 and Male_Adult_04, 05, 09, 10, 12), github.com/microsoft/Microsoft-Rocketbox | Microsoft (Rocketbox Studios) | MIT License (full text below) | Converted from the "_facial" FBX files: posed to rest, cut to head and shoulders, re-centred to match head.glb, textures converted to WebP, hair colour bled into transparent areas. Seven expressions built from the library's own blend shapes (wince, happy, relief, eyesClosed, blink, jawOpen, surprise). Portraits rendered from these models. |
| tools/warm_towel_on_face.glb | Made for Pore Perfect | Pore Perfect | Treat as CC BY 3.0, like the head | Its shape was fitted to the head scan's surface, so the head's credit line covers it. Only fits head.glb. |
| environments/deco_plant.glb | Khronos glTF Sample Assets, Models/DiffuseTransmissionPlant (commit 6927e3f7), github.com/KhronosGroup/glTF-Sample-Assets | Eric Chadwick, Darmstadt Graphics Group GmbH; Rico Cilliers (CC0 parts) | CC BY 4.0 and CC0 1.0 | Textures converted to WebP and resized to 512 px; mesh simplified and compressed; root node renamed. |
| environments/vase_flowers.glb | Khronos glTF Sample Assets, Models/GlassVaseFlowers (commit 6927e3f7) | Eric Chadwick; Rico Cilliers | CC0 1.0 | Textures converted to WebP and resized to 512 px; mesh simplified and compressed; root node renamed. |

## Original assets made for Pore Perfect (CC0, no attribution needed)

Built from code with three.js geometry and @gltf-transform, and textures made procedurally with Python. No third-party art, brands, logos or characters are in them.

- **Tools** (`public/assets/tools/`): extractor_loop.glb, pore_vacuum.glb, cleansing_brush.glb, warm_towel_rolled.glb, warm_towel_folded.glb, cleanser_bottle.glb, serum_bottle.glb, cream_jar.glb. Product bottles carry no brand name.
- **Environment** (`public/assets/environments/`): clinic_room.glb, treatment_bed.glb, tool_cart.glb, magnifier_lamp.glb, deco_ringlight.glb, deco_shelf.glb, deco_neon.glb (an original heart design), deco_candles.glb, deco_art.glb (an original abstract print), clinic_studio.hdr (procedural studio lighting).
- **Textures** (`public/assets/textures/`): floor_oak_*, marble_*, plaster_normal, leather_normal, terry_normal, knurl_normal, brushed_metal_normal, skin_detail (made by `src/game/character/textures/make_skin_detail.py`), art_print_albedo, and everything in `textures/blemishes/` (blemish decals, patch masks, foam and steam sprites).
- **More tools** (`public/assets/tools/` and `public/assets/textures/tools/`): tweezers.glb, pore_strip.glb, pore_strip_used.glb, cotton_swabs.glb, clay_mask_pot.glb, mask_brush.glb, pimple_patch.glb, pimple_patch_used.glb, pimple_patch_sheet.glb, with their pore strip, clay mask and patch textures and the icons tool_tweezers, tool_poreStrip, tool_swab, tool_clayMask, tool_maskBrush and tool_patch. No brand names.
- **Holiday outfits** (`public/assets/characters/outfits/`): christmas_hat.glb (Santa hat), christmas_scarf.glb, halloween_hat.glb (witch hat), halloween_collar.glb (cape collar), newyear_hat.glb (party hat), newyear_boa.glb (tinsel garland), with their knit, fur, felt and glitter textures.
- **Icons** (`public/assets/icons/`): tool_*.png, rendered from the tool models above.

## Checked and not used

- Ten24 / 3D Scan Store free head scans (male 2019, female 2023): free, but personal or non-commercial use only.
- Eisko free head scans: not cleared for commercial use.
- Sketchfab "neutral female head scan" by captureddimensions: a paid listing, not free.
- three.js `facecap.glb`: no license stated, so not used.
- Khronos `SheenChair`: CC0, but it carries a retailer's label texture, so left out.

## Sketchfab option (not used)

"Photogrammetry headscan Jon Tojek 2022" (CC BY 4.0) was considered, but this build environment cannot reach Sketchfab's servers, so its files could not be brought in even with a sign-in. The Rocketbox characters above cover the choice of customers instead.

## MIT License (Microsoft Rocketbox)

```
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
