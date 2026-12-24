# CharacterDojo / Vesper — Known Issues Master List

**Date:** 2026-12-24  
**Checkpoint:** `a280049` (plus live polish edits in `vesperOutfit.ts`, `vesperMaterials.ts`, `anatomyRuntime.ts`, `src/vesper-preview/main.ts`)  
**Context:** Consolidated from live browser inspection (`vesper-preview.html`), code audit, [HAIRMESH-SHADERS-STUDIO-HANDOFF.md](HAIRMESH-SHADERS-STUDIO-HANDOFF.md), and [VESPER-BLENDER-HEAD-HANDOFF.md](VESPER-BLENDER-HEAD-HANDOFF.md).

---

## 1. Visual & Outfit Polish (Highest Impact)

- [ ] **1. Right arm opera-glove cuff notch / pinch** (`src/engine/anatomy/vesperOutfit.ts:579-664`)  
  The raised right arm's inner elbow/bicep crease still shows a small triangular skin notch where the arm bends and the cuff ribbon crosses the `abs(vRestPos.x) < uGloveCuffX` discard seam.
- [ ] **2. Raised hip ridge flares slightly proud** (`src/engine/anatomy/vesperOutfit.ts:513-550`)  
  The crimson trim ribbon on the outer right hip (viewer's left) lifts slightly off the hip silhouette in front and 3/4 views.
- [ ] **3. Bodysuit specular & bust highlight** (`src/engine/anatomy/vesperOutfit.ts`, `src/engine/anatomy/vesperMaterials.ts`)  
  Sharp white/cyan vinyl streaks run down the shins, forearms, and torso ridges, and the handoff flags two small bright highlight points on the bust when zoomed in close.
- [ ] **4. Sweetheart neckline top-corner stepping** (`src/engine/anatomy/vesperOutfit.ts`)  
  The bodysuit mesh extracts quads with `inside >= 3`, so the outer corners of the neckline/armpit transition can look slightly stepped compared to the smooth per-pixel SDF thigh cutouts.
- [ ] **5. No hidden-skin culling under the bodysuit** (`src/engine/anatomy/anatomyBuilder.ts` / `vesperOutfit.ts`)  
  Skin underneath the catsuit/boots is still rendered and skinned (increases poke-through risk across LODs and adds unnecessary draw/tri cost). Both handoffs note `M3-org/CharacterStudio`'s `cull-mesh.js` pattern as the fix.
- [ ] **6. Vesper Lab defaults not mirrored into `vesperPreset.ts`** (`src/vesper-preview/main.ts` vs `src/engine/anatomy/vesperPreset.ts`)  
  The improved settings tuned in Vesper Lab (`detailLevel: 0.92`, `shibu_cc0`, `headScale: 0.90`, `legElongation: 1.11`) only apply to Vesper Lab, not the main CharacterDojo editor/playtest preset.

## 2. Hair & Head Shape

- [x] **7. `Darkness_Shibu` side-part gap & high nape**  
  Lowered scalp-cap `backCutY` (`-0.062`), added subtle backward hair pitch (`-0.055 rad`) and lowered seating offset (`y: 0.004`), and replaced whole-triangle discard with Sutherland–Hodgman bisection clipping. Verified rear nape covers smoothly with zero clipping and temple contour is smooth (side-part hair opening still reveals the curved dark temple cap edge by design of `Darkness_Shibu`'s parted mesh).
- [x] **8. Hardcoded scalp-cap ear/face exclusion** (`src/engine/hairmesh/geometry.ts:811-999`)  
  `buildFittedScalpCapGeometry` now computes normalized bounds-relative hairline and protruding-ear ellipsoid exclusions from the actual head geometry vertices, scaling proportionally with `craniumWidth`/`chinLength` sliders.
- [ ] **9. Clean-room `HairMesh` presets read too helmet-like vs `shibu_cc0`** (`src/engine/hairmesh/presets.ts`, `src/hairmesh-preview/main.ts`)  
  `hairmesh` and `hairmesh_side` currently look thick and blunt compared to layered alpha-card strands; `HairMesh Studio` also still lacks cut (`K`), box select (`C`), sculpt brush (`M`), interactive curve-attach dragging, parting/crown connectors, and a "Save to `project.anatomy`" button.
- [x] **10. Sharp cheek shadows on `blender_head_generic` / faceted highlights on `planar`** (`src/engine/head/blenderHeadRuntime.ts`)  
  Fixed landmark alignment (nose/lip/brow Gaussians were ~1.2–1.5 cm too high), added monotonic `vLine` taper + sub-malar cheek fill + `faceSmooth` socket/brow softening + 3-pass selective cheek Laplacian smoothing, and added `Vesper Comic` / `Neutral Base` / `Planar Sharp` presets in Vesper Lab. Verified smooth in `Face` & `Clay Face` close-ups (`planar` keeps crisp geometric planes by design).

## 3. Shaders, Lighting & Runtime Bugs

- [ ] **11. `setClayMode(false)` doesn't restore custom shaders** (`src/engine/anatomy/anatomyRuntime.ts:408-416`, `src/engine/anatomy/shaderLibrary.ts`)  
  `setClayMode(true)` overwrites `uPreset = 5` (`clay_sculpt`) because `shaderLibrary.ts` has no `uClayMode` uniform, so toggling clay mode back off leaves custom shaders stuck on clay.
- [ ] **12. Orphaned MPFB2 facial submeshes when `faceStyle !== 'doll_2d'`** (`src/engine/anatomy/anatomyRuntime.ts:116-132`)  
  Even though the MPFB2 head is stripped and `uIsDoll2D` is forced to `0.0`, eyes/teeth/tongue are only hidden when `isDoll2D` is true.
- [ ] **13. Wasted assembly work on hidden hair/brows** (`src/engine/anatomy/anatomyRuntime.ts:233-253`)  
  `buildVesperHairGroom` and `buildVesperBrowsAndLashes` are always constructed and attached to `headBone` even when hidden (`visible = false`).
- [ ] **14. Hardcoded skin shader lighting vs `studioLighting`** (`src/engine/anatomy/vesperMaterials.ts:116-122, 752-758`)  
  `createVesperSkinMaterial` and `createVesperHeadSkinMaterial` hardcode their own key/fill/rim light directions and colors instead of syncing with the selected `STUDIO_LIGHTING_PRESETS`.
- [ ] **15. Non-uniform scale normal transform & screen-space crosshatching** (`src/engine/anatomy/shaderLibrary.ts:430, 529`)  
  `mat3(modelMatrix) * objectNormal` breaks under non-uniform scaling, and `ink_crosshatch` uses `gl_FragCoord.xy / 8.5`, which swims slightly when zooming/turning.
- [ ] **16. Single-cell vertex welding edge case** (`src/engine/hairmesh/geometry.ts:513-538`)  
  `weldCloseVertices` rounds to one grid cell, so vertices straddling a cell boundary within `threshold` won't weld.

## 4. Performance, Cleanup & Verification Gaps

- [ ] **17. Heavy default preview triangle count**  
  `Smooth CC1` gives smooth curves at `107k` body tris (`~160k` total) — ideal for studio hero shots, heavy for real-time playtest (needs clean lower-LOD outfit edge polish or silhouette smoothing for `9k` / `26.7k` tiers).
- [ ] **18. Dead code**  
  `src/engine/head/stylizedDollHead.ts` (493 lines) is completely unused.
- [ ] **19. Capture script teardown bug**  
  `scripts/capture_blender_head.mjs` stalls on Edge process exit after the 14th screenshot (per handoff).
- [ ] **20. Test gaps**  
  `src/engine/hairmesh/hairmesh.test.ts` doesn't cover `SweptSideBob`, `TwinTails` (`customProfile`), symmetry welding, or normal orientation; `src/engine/anatomy/anatomy.test.ts` doesn't cover `shaderLibrary` overrides or Blender head/HairMesh mounting.
- [ ] **21. Full build unverified in current session**  
  `pnpm run build` and main-editor integration haven't been re-run since the latest Vesper Lab polish edits.

## Deferred

- [x] **2D / stylized face layer (DynamicFaceEngine PoC M1–M5)** — Research doc written to [`DYNAMIC-FACE-ENGINE-ARCHITECTURE.md`](DYNAMIC-FACE-ENGINE-ARCHITECTURE.md). Pure-TS core (`dynamicFaceSchema.ts`, `dynamicFaceCore.ts`, `dynamicFacePresets.ts`), Three.js custom GLSL shader renderer (`dynamicFaceRenderer.ts`), 5 showcase presets (`vesper_comic`, `cyber_visor`, `eldritch_ten`, `glass_circles`, `mono_wave`), 7-emotion pad + part inspector + FFD macros in Vesper Lab. *Next:* M6 SVG compiler (`earcut`/`iOverlay`), M7 BVH proxy, M8 `DataTexture` batching, and mirroring into main CharacterDojo editor/playtest preset.
- **Additional CC0 VRoid beta hair exports** (`Victoria_Rubin`, `Vita`, `HairSample_Female`).
- **UV body painting overlay** (tattoos/markings/blush).
