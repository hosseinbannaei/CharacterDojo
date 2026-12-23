# Vesper Migration & Blender CC0 Head Handoff

**Date:** 2026-12-24  
**Base Checkpoint:** `f8e0946` (original Vesper v5 anatomy checkpoint)  
**Remotes:** `filix` (`ssh://git@git.filix.ir:2222/wrench/CharacterDojo.git`), `origin` (`git@github.com:hosseinbannaei/CharacterDojo.git` / HTTPS)  
**Live Preview:** `http://127.0.0.1:5199/vesper-preview.html` (via `npx vite --host 127.0.0.1 --port 5199 --strictPort`)

This document captures the full conversation history, rejected approaches, implemented systems, external inspirations/licenses, verified state, known defects, and recommended next steps — including **`riel-gab/hairmesh`** for stylized hair authoring.

---

## 1. What We Built (Current State)

1. **Multi-Tier Region-Weighted LOD Pack (`mpfb_lods.cdld`, 93 KB)**
   - Script: `scripts/bake_anatomy_lods.py` (runs in Blender 5.2 with `--factory-startup` against untouched `public/anatomy/mpfb_anatomy.cdmp`).
   - Preserves the exact same base mesh identity while generating 3 decimated tiers: `retro_low` (1,540v / 3,076t), `low_poly` (2,744v / 5,484t), `mid_style` (4,617v / 9,230t), plus original base and smooth CC1.
   - Runtime: `src/engine/anatomy/anatomyLod.ts` (`resolveDetailTier`, `buildLodBodyGeometry` with optional faceting blend).
   - Schema/UI: Added `detailLevel`, `lowPolyFaceting`, `faceStyle`, `dollSmoothness`, `noirMood`, and `hair.waveBands` in `src/engine/anatomy/anatomySchema.ts`, `src/engine/anatomy/vesperPreset.ts`, and `src/components/AnatomyCustomizerPanel.tsx`.

2. **MPFB2 Head/Neck Separation Along Anatomical Loop Cut**
   - `stripHeadAlongNeckLoop` in `src/engine/anatomy/anatomyBuilder.ts` strips every triangle touching MPFB2's `head` bone (index `18`, weight `> 0.5`), leaving the full intact neck up to the exact **50-vertex / 52-quad boundary loop** (front throat `y = 1.4329, z = +0.0852` sloping up to nape `y = 1.4972, z = -0.0168`).
   - Removed rejected face-smoothing/hole-capping helpers (`smoothHeadToDollPlane`, `capFrontFaceHoles`, `cachedAdjMap`, `getBodyAdjacency`).

3. **Blender Official CC0 1.0 Parametric Head Pipeline**
   - Source: Blender Studio Human Base Meshes bundle **v1.4.1** (`Head - Generic Topology` & `Head - Planar`, both closed pure-quad **318 verts / 316 quads**, CC0 1.0, zero holes).
   - Script: `scripts/export_blender_heads.py` -> `public/anatomy/blender_heads.json` (31.6 KB).
   - Note: `exactTopoMatch: false` (generic and planar have different vertex/quad ordering, so switching modes swaps cleanly rather than vertex-morphing between them).
   - Runtime: `src/engine/head/blenderHeadRuntime.ts` with pure-quad Catmull-Clark Level 0/1/2 subdivision, optional faceting blend, front-face cylindrical UVs, and smooth region-weighted sculpting sliders:
     - `feminine`, `jawWidth`, `chinWidth`, `chinLength`, `cheekbone`, `noseScale`, `browRidge`, `lipFullness`, `craniumWidth`, `craniumDepth`.
   - Mounted in `src/engine/anatomy/anatomyRuntime.ts` directly onto MPFB2's deformed 50-vertex `neckRingCentroid` (`y - built.neckSeatY * scale - 0.017`, `z + 0.007`) with `createVesperHeadSkinMaterial` (non-skinned shader matching the neck's noir rim lighting, softer specular roughness `>= 0.56`).
   - **2D face projection is intentionally disabled (`uIsDoll2D = 0.0`)** while the bare head shape and neck fit are being tuned.

4. **CC0 VRoid Beta Bob Hair Preview (`Darkness_Shibu`)**
   - Source: `vroid/beta/Darkness_Shibu.vrm` (`Hair001.baked`), verified `"licenseName": "CC0"` in embedded VRM JSON metadata.
   - Script: `scripts/export_blender_heads.py` -> `public/anatomy/darkness_shibu_hair.glb` (866 KB, rotated `+Z` forward, normalized to face height `1.0`).
   - Loaded via `GLTFLoader` in `blenderHeadRuntime.ts`, tinted to Vesper's dark blue-black with `alphaTest: 0.25`, `DoubleSide`, aligned forward (`+0.165 * headHeightWorld` on Z, `1.12x` scale) after measuring exact GLB bounds (`Z = [-0.719, 0.329]`, center `-0.195`).

5. **Outfit, Hair Groom & Noir Shader Updates**
   - `src/engine/anatomy/vesperOutfit.ts`: Darker *Astral Chain*-noir wet oxblood lacquer shading, LOD-scaled bodysuit clearance, added `+0.0075` front-bust bell clearance.
   - `src/engine/anatomy/vesperHairGroom.ts`: Closed 8-point sculpted 3D teardrop lock volumes with outward CCW winding, lifted crown cap, widened curtain bangs, LOD-scaled segments.
   - `src/engine/anatomy/vesperMaterials.ts`: Darker noir lighting contrast (crushed cool-indigo shadows, cyan Fresnel rims, smooth blue-black wave hair shader).
   - `src/engine/anatomy/dollFaceTexture.ts`: Kept in repo (1024x1024 vector face canvas + amber iris glow, safe in Node/Vitest), currently inactive.

6. **Live Preview Lab & Editor Integration**
   - `src/vesper-preview/main.ts`: Full live HMR slider lab for **Head Mode** (`generic` / `planar`), **Hair** (`off` / `shibu_cc0` / `procedural`), **Head Subdiv** (`auto (LOD)` / `L0` / `L1` / `L2`), all 10 head sculpt sliders, **Detail / LOD Level**, **Low-Poly Faceting**, and **Noir Mood**.
   - `src/components/Viewport3D.tsx`: Preloads `loadBlenderHeadPack()` and `loadShibuHairTemplate()` alongside `loadAnatomyPack()` / `loadAnatomyLodPack()`.
   - Capture scripts: `scripts/capture_vesper_v6.mjs` and `scripts/capture_blender_head.mjs` (headless Edge CDP real-WebGL verification).

---

## 2. Conversation & Pivot Log (What Failed vs. What Worked)

1. **Workspace Setup & Vesper Migration Direction:**
   - Read `Dojo-Vesper` and `Dojo-12D` handoffs, cloned `CharacterDojo`, `LimbMeshGenerator`, `WrenchGUI` (built `dist/`), and initialized `DynamicFaceEngine`.
   - Goal: Migrate existing Vesper (not invent a brand new character) toward a stylized *Astral Chain*-noir low-poly look with a live LOD/detail slider and hot-reload preview.
2. **Pass 1 (Rejected — "almost everything is worse"):**
   - A floating porcelain face shell (`doll_face_porcelain_shell`) placed over the head bulged badly and looked awful. Removed immediately.
   - Disabling the 2D face revealed MPFB2's raw eye sockets and mouth opening had open holes (visible interior triangles).
   - Flat hair ribbons were inverted; fixed winding to outward CCW and raised the crown cap above the brow.
3. **Head Separation & Rejected Procedural Head Attempts:**
   - Located MPFB2's neck-to-head cut (`head` bone index `18`) and stripped only the head, leaving the clean 50-vertex neck ring.
   - Tested existing `src/engine/head/headMesh.ts` presets -> rejected ("monster heads", overly sharp pointy chin).
   - Researched low-poly Blender head tutorials (YouTube links provided by user; couldn't stream video/transcripts directly without tools) and attempted a pure-math quad-sphere head (`src/engine/head/stylizedDollHead.ts`) -> rejected ("looks stupid / bald alien egg with a jellybean ear"). **Lesson: do not hand-code human head anatomy purely from math equations.**
   - Discussed why AI agents struggle with 3D modeling (e.g., *Stair Truck Agent Trials*, `awesome-genmedia/skills`): verified visual contact sheets + artist-authored CC0 base topology dramatically outperform blind procedural vertex math.
4. **CC0 Character & Open-Source Creator Research:**
   - Downloaded and rendered **bare neutral clay contact sheets** in Blender 5.2 across Mint.gg CC0 heads/bodies, Blender Studio Human Base Meshes v1.4.1, and `madjin/vrm-samples`.
   - Audited embedded VRM metadata licenses strictly (excluding non-CC0 stable VRoid samples).
   - Studied `M3-org/CharacterStudio` (MIT) and `ANonABento/lochara` (MIT).
   - User inspected the sheets and chose **`blender_head_generic`** (plus liked the side profile of the **VRoid beta CC0 hairs**, especially `Darkness_Shibu`).
5. **Blender CC0 Head + `Darkness_Shibu` Hair Integration (Accepted Checkpoint):**
   - Pass 1 visual inspection caught: (a) slight jaw/nape step (`headWorldPos` too far forward/high), (b) `Darkness_Shibu` positioned `-0.018` on Z so forehead poked through the bangs, (c) pinched gaunt cheeks from overly aggressive `feminine` jaw taper.
   - Pass 2 fixed all three mathematically from measured bounds (`blender_heads.json` + GLB chunk bounds).
   - User tuned **Planar + Low-Poly Faceting 1.00 + Subdiv L1 + Feminine 1.00 + Jaw 1.09 + Chin Width 0.70 + Cheekbone 1.21 + Nose 1.16 + Lip Fullness 1.34 + `shibu_cc0`** in the live preview and confirmed: *"there are problems but... this is quite good actually... lets commit and push."*

---

## 3. Stylized Hair Authoring Plan: `riel-gab/hairmesh`

The user specifically flagged this free Blender addon for the next stage of hair development:

- **Repository:** <https://github.com/riel-gab/hairmesh>
- **Description:** Stylized and anime hair for **Blender 5.1+**: a port of [Stylized HairMesh Creator](https://catarackta.netlify.app/) by **catarackta** (made with the original author's permission).
- **License:** **GPL-3.0-or-later** (icons: CC0-1.0). **External offline authoring tool only — never copy its Python source into CharacterDojo.**
- **Version / Status (checked 2026-12-24):** v1.2.0 (`pushed_at: 2026-12-05`, ~312 stars, Python).
- **Why it fits CharacterDojo:**
  - Draw curves directly over our **exact Blender CC0 head (`blender_head_generic` / `blender_head_planar`)** point-by-point or freehand, stretch **walls** between neighboring curves to form locks, and convert everything into **clean, evenly-spaced quad meshes**.
  - Supports **Live (curves)** ↔ **Baked (quad meshes)** non-destructive iteration — only changed meshes rebuild!
  - Includes guides, crowns, junctions, symmetry, weld/attach ends along curves, and modifiers (`tube`, `mask`, `thickness`, `twist`, `noise`, `curls`, `fill`, `density`).
  - Imports `.hairmesh` files directly inside Blender 5.1+ (we already have Blender 5.1 and 5.2 installed locally).
- **Recommended Workflow for CharacterDojo:**
  1. Export our seated head mesh (`blender_head_generic` or `blender_head_planar`) into a Blender 5.1/5.2 template `.blend` with the HairMesh addon installed (`Edit > Preferences > Get Extensions > Install from Disk`).
  2. Author modular stylized hair pieces (**crown cap, bangs, side locks, back bob, ponytails**) using HairMesh curves/walls + **Convert** to clean quad meshes.
  3. Export **only the baked quad geometry** (`.glb` with clean UVs and optional LOD decimation — zero GPL code) into `public/anatomy/` and load via `GLTFLoader` in `blenderHeadRuntime.ts` (same pattern as `darkness_shibu_hair.glb`).
  4. Combine with a thin dark fitted **scalp/hairline cap** under the bangs so temple gaps can never show bare skin through hair parts.

---

## 4. Known Defects & Prioritized Next Steps

1. **Left-temple skin gap with `shibu_cc0`:** `Darkness_Shibu` has an asymmetric side part next to the hairclip; without a painted/modeled dark scalp cap underneath, bare forehead skin peeks through that vertical strip.
2. **Sharp cheek shadows on `generic` & faceted highlight on `planar`:** `blender_head_generic` has strong zygomatic planes amplified by our noir directional key light; consider softer fill or gentler cheek fairing.
3. **Bodysuit bust highlight at close range:** In the user's latest screenshot (`faceting: 1.00`, zoomed close to the chest), two small glossy highlight points still read sharply on the bodysuit bust — check whether the inner mesh clearance or specular roughness needs another tiny pass.
4. **Add more hair options:**
   - Author custom Vesper hair cleanly in Blender 5.1/5.2 using **`riel-gab/hairmesh`** (see Section 3).
   - Optionally export additional CC0 VRoid beta hairs already downloaded outside the repo in `DojoReferences/vrm-samples/vroid/beta/` (`Victoria_Rubin`, `Vita`, `HairSample_Female`).
5. **Re-enable & project the 2D face:** Once the user locks in the sculpted head proportions, project `dollFaceTexture.ts` (or a `CharacterStudio`-style `OverlayTextureManager` canvas) cleanly onto the Blender head's front UVs with blinks, brow/eye sliders, and expressions.
6. **Cleanup / minor fixes:**
   - Delete or archive unused `src/engine/head/stylizedDollHead.ts` once confirmed no longer needed for reference.
   - Fix headless Edge teardown stall after the 14th screenshot in `scripts/capture_blender_head.mjs`.
   - Consider `M3-org/CharacterStudio`'s `cull-mesh.js` pattern to automatically cull hidden skin under the bodysuit and eliminate any poke-through at all LODs.

---

## 5. Verification Status (2026-12-24)

- `npx tsc --noEmit -p tsconfig.json`: **PASS** (exit `0`)
- `npx vitest run src/engine/anatomy/anatomy.test.ts`: **PASS** (`3/3`)
- `pnpm run build`: **PASS** (exit `0`)
- Live HMR server (`http://127.0.0.1:5199/vesper-preview.html`): **HTTP 200**
- Real WebGL captures inspected across `generic`, `planar`, and `shibu_cc0` (14/15 views saved; 15th stalled on Edge process exit).
