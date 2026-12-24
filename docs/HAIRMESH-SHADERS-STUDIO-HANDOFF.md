# HairMesh System, Shader Library, Studio Lighting & AAA UI Handoff

**Date:** 2026-12-24  
**Previous Checkpoint:** `38dac7a` (`Add Blender CC0 head pipeline, LOD pack, Darkness_Shibu hair preview, and handoff docs`)  
**Remotes:**  
- `filix` -> `ssh://git@git.filix.ir:2222/wrench/CharacterDojo.git`  
- `origin` -> `git@github.com:hosseinbannaei/CharacterDojo.git`  
**Live Preview Commands (stopped after server restart):**  
```powershell
Set-Location "d:\Work\Projects\WrenchWorks\WrenchGameSuite\CharacterDojo"
npx vite --host 127.0.0.1 --port 5199 --strictPort
```
- HairMesh Studio: `http://127.0.0.1:5199/hairmesh-preview.html`
- Vesper Lab: `http://127.0.0.1:5199/vesper-preview.html`

---

## 1. Discussion Summary & Key Decisions

1. **HairMesh Research (`riel-gab/hairmesh` v1.2.0):**
   - Researched `README.md`, `docs/workflow.md`, `docs/tools.md`, `docs/getting-started.md`, `docs/troubleshooting.md`, `CHANGELOG.md`, `CREDITS.md`, and latest release (`hairmesh-1.2.0.zip`, 927 KB, Blender 5.1+, **GPL-3.0-or-later**, icons CC0-1.0).
   - Verified local Blender versions installed: `4.5`, `5.0`, `5.1`, `5.2`.
   - **Pivot:** Instead of relying on Blender externally for hair, the user asked to **analyze HairMesh's public design and build CharacterDojo's own clean-room TypeScript HairMesh system** inside the browser (zero GPL code copied).
2. **Visual Audit of `docs/character-art-refs/`:**
   - Inspected all 7 references: `deception-red.png`, `deception-silver.png`, `trapt.png` (glamorous proportions + satin/gloss contrast), `ink.png` (bold cel + diagonal shadow-only ink crosshatching + sweeping bob), `portrait.png` (luminous pale ivory anime cel + thin ink contour), `retro.png` (faceted PS1 low-poly + zebra/dither textures), and `shadow.png` (stark graphic silhouette + single pop accent rim).
3. **2D Cross-Section Profile + Body/Head/Hair/Shader/Studio Scope:**
   - User highlighted wanting a **2D point cross-section system** for shaping strands top-down -> implemented as `customProfile` polygon + interactive draggable SVG editor in HairMesh Studio.
   - User explicitly requested **leaving clothing untouched** (`src/engine/anatomy/vesperOutfit.ts` was **not** modified).
4. **Relay Concurrency Transparency:**
   - User asked for concurrent Relay runs with `helium medium`. Note: the installed Relay MCP server schema (`relay_wave` / `relay_delegate`) only exposes `model: "auto" | "gemini-helium-low"` (no explicit `medium` option). Two concurrent 3-worker waves were dispatched with `model: "auto"` on disjoint files (routed to `gemini-helium-low` by Relay), then audited locally and visually polished over two full real-WebGL capture iterations.

---

## 2. Everything Added & Modified

### A. Clean-Room HairMesh Engine (`src/engine/hairmesh/`)
Pure math + Zod-validated serializable JSON recipes, **zero DOM/WebGL dependencies** in core compiler:
- **`src/engine/hairmesh/schema.ts`**: Versioned schema for `anchors` (welded joints via shared IDs, `smooth` 0..1, optional `attachedTo: { curveId, t, offset }`), `curves`, `walls` (`bulge`, `widthSegments`, `flipNormal`, `endTaper`, `spread`, optional `secondSurface` + `capEnds`), `profiles` (`quad | trapezoid | triangle | circle | half_circle` + optional **`customProfile`** 2D polygon `3..24` points, Start/Mid/End radii & rotation, curl wave, twist, tip collapse), `groups` (`symmetryX`, `loopStep`, `relaxIterations`, `faceting`, `weldThreshold`), and `scalpCap`.
- **`src/engine/hairmesh/geometry.ts`**:
  - Hybrid smooth/sharp Catmull-Rom curve evaluation (`evaluateCurveDense`).
  - Arc-length even-loop resampling (`resampleEven`, `samplePolylineAt`).
  - Arched **Wall Surface** builder with stable outward normal orientation (Pass 1 caught alternating normal flips & black tip creases — fixed using midpoint reference sign + smooth `prevN` fallback near pinched tips).
  - `extrudeWallToVolumeLock` (turns flat wall into 4-wall 3D Volume Lock preserving shared tip anchors).
  - Bishop parallel-transport **Profile Sweep** builder supporting `customProfile` 2D polygons.
  - Interior Laplacian relax, X-axis symmetry mirroring (reversed winding for outward normals), proximity vertex welding, optional faceting blend.
  - `buildFittedScalpCapGeometry(headGeo, offset, frontCutY, backCutY)` — generates a thin dark fitted scalp cap straight from any head mesh (excluding ears/face).
- **`src/engine/hairmesh/presets.ts`**: Three full, lush, gap-free editable hairstyles built directly in normalized **Blender CC0 head space** (`X=[-0.086,0.086] Y=[-0.117,0.117] Z=[-0.112,0.112]`):
  - **`createVesperBobHairMeshProject()`** — `654` quads / `1,308` tris / `757` welded verts (smooth overlapping fringe, seamless rear-to-side shell, zero sawtooth triangles or crown tuft).
  - **`createSweptSideBobPreset()`** — `728` quads / `1,456` tris (flared bob shell + dramatic diagonal sweeping eye-curtain lock inspired by `ink.png`).
  - **`createTwinTailsPreset()`** — `870` quads / `1,768` tris (full fitted cap + smooth bangs + symmetric curved twin tails using a 7-point `customProfile` cross-section).
  - **`createEmptyHairMeshProject()`** — blank head ready to draw curves from scratch.
- **`src/engine/hairmesh/index.ts`**: Barrel exports.
- **`src/engine/hairmesh/hairmesh.test.ts`**: 6 Vitest unit tests covering even-loop resampling, Vesper Bob compilation, curve-to-curve attachments, volume-lock extrusion, all 5 profile shapes, and fitted scalp cap generation.

### B. Interactive HairMesh Studio (`hairmesh-preview.html` + `src/hairmesh-preview/main.ts`)
Registered in `vite.config.ts` (`hairmeshPreview` build entry):
- Tools: **Select / Drag (`1`)** (`Alt+Drag` hugs Blender CC0 head surface), **Draw on Head (`2`)** (raycasts onto head, auto-welds existing anchors), **Wall (`F`)**, **Extrude Vol (`E`)**, **Insert Anchor**, **Weld Anchors**, **Tri / Quad Profile**, **Delete (`X`)**, **Undo / Redo (`Ctrl+Z` / `Ctrl+Shift+Z`)**.
- **Interactive 2D Cross-Section Profile SVG Editor**: drag points in `[-1, 1] x [-1, 1]` and add points live to reshape profile-swept locks in real time.
- Presets (`Vesper Bob`, `Side Bob`, `Twin Tails`, `Empty Head`), **Studio Lighting** dropdown, **Hair Shader + Procedural Pattern** controls, `Live` / `Both` / `Baked` views, `Wireframe`, `Noir` / `Clay`, `Generic` / `Planar` head toggle, `Scalp Cap ON/OFF`.
- Auto-saves to `localStorage`; **Export JSON** (editable recipe) and **Export `.glb`** (via `GLTFExporter`).

### C. Shader Library, Procedural Patterns & Studio Lighting (`src/engine/anatomy/shaderLibrary.ts`)
Zero external image textures — pure GLSL supporting **both skinned and non-skinned meshes**, exported from `src/engine/anatomy/index.ts`:
- **6 Shader Presets** (independently selectable per part: `body`, `head`, `hair`):
  - `noir_porcelain` (*Deception IV / Astral Chain* satin skin + crushed indigo shadows + cyan rim)
  - `ink_crosshatch` (clean lit ivory + diagonal ink hatching **only inside shadows** + crisp ink contour, matching `ink.png`)
  - `anime_cel` (luminous pale ivory 2-band cel + soft rose-cool shadow band, matching `portrait.png`)
  - `retro_ps1` (quantized shading + Bayer 4×4 dithering, matching `retro.png`)
  - `graphic_shadow` (stark high-contrast silhouette + pop accent rim, matching `shadow.png`)
  - `clay_sculpt` (neutral matte studio clay)
- **7 Procedural GLSL Patterns**: `none`, `zebra_stripes`, `halftone_dots`, `crosshatch`, `cyber_hex`, `marble_veins`, `gradient_band`.
- **5 Studio Lighting Presets** + `createStudioBackdropTexture()` cyclorama gradient generator: `midnight_noir`, `sculpt_studio`, `golden_editorial`, `graphic_shadow`, `clay_studio`.
- **Horizontal anime angel-ring hair highlight** (`uIsHair`, replacing an earlier vertical streak).

### D. Runtime, Schema & AAA UI Integration
- **`src/engine/anatomy/anatomySchema.ts`**: Added optional-with-default `studioLighting`, `head` (`AnatomyHeadParamsSchema`), `hair.source` (`hairmesh | shibu_cc0 | procedural | off`), and `partShaders.{body,head,hair}` (`PartShaderOverrideSchema`).
- **`src/engine/anatomy/anatomyRuntime.ts`**:
  - Mounts live HairMesh presets (`hairmesh`, `hairmesh_side`, `hairmesh_twins`) directly in Blender CC0 head space.
  - Mounts dark fitted **scalp cap** under **both** `hairmesh*` and `shibu_cc0` — **closes the left-temple bare skin gap on `Darkness_Shibu`**.
  - Connects per-part `createPartShaderMaterial` overrides for `body`, `head`, and `hair`.
  - **`vesperOutfit.ts` left completely untouched.**
- **`src/index.css`**: Dark obsidian-slate AAA theme (`.aaa-glass`, `.aaa-pill`, `.aaa-pill-active`, `.aaa-section-title`, `.aaa-kbd`, ultra-thin glowing sliders, custom scrollbars, preserved `.dojo-*` classes, responsive & reduced-motion rules).
- **`src/App.tsx`**: Subtle obsidian glass header bar, wordmark glow, and mode switcher polish (no logic/route changes).
- **`src/components/AnatomyCustomizerPanel.tsx`**: Rebuilt into a **6-tab AAA character creator panel** (`Body` | `Head` | `Hair` | `Shaders` | `Studio` | `Outfit`) with 5 silhouette presets (`Vesper`, `Editorial`, `Soft Doll`, `Athletic`, `Retro Low`), all 10 Blender CC0 head sliders, hair source switcher, per-part shader/pattern controls, and studio lighting cards.
- **`src/vesper-preview/main.ts`**: Upgraded into a matching **5-tab interactive Lab** (`HEAD` | `BODY` | `HAIR` | `SHADERS` | `STUDIO`) with live HairMesh preset switching, shader/pattern overrides, silhouette presets, and studio lighting.

### E. Capture Scripts
- **`scripts/capture_hairmesh.mjs`**: 9-view headless Edge WebGL capture for HairMesh Studio.
- **`scripts/capture_showcase.mjs`**: 13-view headless Edge WebGL capture across both HairMesh Studio and Vesper Lab (`hm_*` presets + `v_sculpt_hairmesh`, `v_face_shibu_capped`, `v_ink_crosshatch`, `v_anime_cel`, `v_retro_ps1_zebra`, `v_graphic_shadow`, `v_cyber_marble`).

---

## 3. Iteration Fixes Caught Visually

- **HairMesh Pass 1 -> Pass 2:** Fixed alternating inverted wall normals, puffy garlic-sausage bulge, crown hole, ear/temple gap, plastic teal clearcoat, and black tip creases.
- **HairMesh v3 Showcase Pass 1 -> Pass 2:** Replaced sparse Relay first drafts of `swept_side_bob` (4 walls) and `twin_tails` (2 walls) with full seamless shells + smooth overlapping bangs (eliminated sawtooth triangles & crown tuft).
- **Shader Pass 1 -> Pass 2:** Fixed overly orange skin in `golden_editorial` + `anime_cel`, restricted `ink_crosshatch` hatching strictly to shadow areas (instead of fishnet over lit skin), and replaced vertical laser hair highlight with a soft horizontal angel-ring band.

---

## 4. Verification Status (2026-12-24)

- `npx vitest run src/engine/hairmesh/hairmesh.test.ts src/engine/anatomy/anatomy.test.ts`: **9/9 PASS** (`6` hairmesh + `3` anatomy)
- `npx tsc --noEmit -p tsconfig.json`: **PASS** (exit `0`)
- `pnpm run build`: **PASS** (exit `0`, 5 HTML entries + all chunks built in 5.53s)
- Real WebGL headless Edge captures inspected across all views with **0 console/GLSL errors**.

---

## 5. Recommended Next Steps

1. **HairMesh Editing Tools:** Add **Scissors/Cut (`K`)**, **Box/Circle Select (`C`)**, **Sculpt Brush (`M`: move/smooth/inflate)**, **interactive drag-to-attach onto curves/parting lines**, and **Crown / Parting Line connector UI (`5`)** so users can author complex parted hairstyles effortlessly.
2. **2D Face Layer on Blender CC0 Head:** Once the head silhouette is locked, project `dollFaceTexture.ts` (or a `CharacterStudio`-style UV canvas overlay) onto the Blender head's front UVs with blinks, brow/eye sliders, and ink/anime style matching!
3. **True Layer-Free Body Painting:** Add a lightweight offscreen UV paint canvas (`OverlayTextureManager` pattern from `M3-org/CharacterStudio`) wired into `shaderLibrary.ts` so users can paint markings/tattoos/blush directly onto the body or head with zero external textures.
4. **HairMesh Preset Persistence into Main Editor:** Add a button in `HairMesh Studio` to save a custom recipe straight into `project.anatomy` so custom-sculpted hairstyles carry directly into `Playtest` / `PlayerApp`.
5. **Cleanup:** Remove unused `src/engine/head/stylizedDollHead.ts` once confirmed unneeded, and optionally tune the subtle bodysuit specular highlight spotted earlier on close-up zoom.
