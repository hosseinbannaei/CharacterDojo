# DynamicFaceEngine — Research, Architecture & Implementation Plan

**Date:** 2026-12-24  
**Location decision:** Implement as a pure TypeScript core inside `CharacterDojo/src/engine/face/` (zero `THREE`, DOM, or React imports in core modules), with a separate Three.js renderer module and React/Vesper Lab preview UI. Do **not** split into the empty sibling `DynamicFaceEngine/` repository until a second consumer exists and the runtime contract stabilizes.  
**License policy:** Permissive non-copyleft licenses suitable for commercial, free, and open-source games (MIT, Apache-2.0, BSD-2/3, ISC allowed; GPL/LGPL excluded from distributed code).

---

## 1. Core Architectural Principle

> **Deform in 2D, project into 3D, shade independently.**

Facial features live in their own 2D face-local coordinate system (`face-y-up`, centered on the face anchor), completely decoupled from the underlying 3D head mesh topology. The 3D head is only a surface onto which evaluated facial geometry is projected (or from which floating features offset).

This makes **non-humanoid and wildly stylized characters first-class**:
- Vesper-style comic-noir / anime eyes, brows, nose shadow, lips
- Cyclops (1 eye)
- Multi-eye / eldritch characters (e.g., 10 eyes via repeat/array modifier)
- No eyes / no nose with a giant expressive mouth
- Single horizontal digital line or animated sine/glitch wave-line eyes
- Fixed cyber visor shell with emissive internal symbols/eyes
- Floating glass circles/glasses that independently squash, crop, and reflect

An "eye" is **not** a hardcoded anatomical struct—it is one or more independent parts with optional procedural bindings (`blink`, `gaze`, `speech`).

---

## 2. Existing Foundation in `CharacterDojo/src/engine/face/`

Rather than starting from scratch, the new system builds alongside and reuses existing modules (keeping existing presets & tests green):

| Existing file | Role today | Reuse / relation |
|---|---|---|
| `faceSurfaceMap.ts` | 32×32 raycast-baked bilinear O(1) surface projection proxy (`HeadSurfaceMap`) | Directly reusable for `surface` attachment mode on `blender_head_generic` and future heads |
| `proceduralFaceSchema.ts` | Zod **3** schema with `eyes[]` + hardcoded `eyebrows`/`nose`/`lips` | Keep for backward compatibility; generalize in new `dynamicFaceSchema.ts` |
| `illustratedFace.ts` | Layered 2D polygons with `depth`, `subdivide`, `emissiveScale` | Keep for existing doll-face presets; share geometric ideas |
| `faceExpression.ts` | `blinkL`/`blinkR`, `gazeX`/`gazeY`, single `expression` scalar | Keep for legacy path; replace in new path with 7D normalized emotion weights |
| `svgFaceMask.ts` | Rasterized SVG mask presets (`visor_slit`, `cyclops`, `oni_mask`, etc.) | Keep as legacy presets; future SVG compiler upgrades this to vector meshes |

Note: `CharacterDojo/package.json` uses `zod: ^3.24.1` and `three: ^0.170.0`. All schemas stay Zod 3 compatible.

---

## 3. Research Synthesis (Web + External Architecture Review)

### 3.1 Candidate libraries (for later SVG/import compiler stages)

| Library | License | Role | Stage |
|---|---|---|---|
| `VTracer` | MIT | Colored raster → SVG vectorization | Deferred (M9) |
| `iOverlay` | MIT / Apache-2.0 | Polygon Boolean ops & self-intersection cleanup (WASM) | Deferred (M6) |
| `Poly2Tri.js` | BSD-3-Clause | Constrained Delaunay triangulation (needs clean input) | Deferred (M6) |
| `earcut` | ISC | Fast ear-clipping triangulation (Three.js already embeds Earcut-derived code) | Optional (M6) |
| `three-mesh-bvh` | MIT | Accelerated raycasting for arbitrary imported head surface proxies | Deferred (M7) |
| `Flubber` | MIT | Study reference for contour interpolation heuristics (not production solver) | Reference only |
| `Zod` | MIT | Authoring document schema validation (already installed `^3.24.1`) | Active (M1) |
| `Potrace` | GPL-2.0+ | Excluded (copyleft) | Excluded |
| `libtess.js` | SGI-B-2.0 | Excluded (unnecessary once `iOverlay` + `earcut`/`poly2tri` are used) | Excluded |

### 3.2 Key papers & talks studied

- **Sederberg & Parry (1986)** — *Free-Form Deformation of Solid Geometric Models*: topology-independent lattice deformation (4×4 bicubic Bézier FFD).
- **Schaefer, McPhail & Warren (2006)** — *Image Deformation Using Moving Least Squares*: local handle deformation reference (optional advanced editor tool).
- **Floater (2003)** — *Mean Value Coordinates*: arbitrary polygonal cages.
- **Lewis, Cordner & Fong (2000)** — *Pose Space Deformation*: nonlinear pose-dependent corrections.
- **Russell (1980)** — *A Circumplex Model of Affect*: UX basis for a 2D emotion pad (input only, never the sole storage model).
- **Loop & Blinn (2005)** — *Resolution Independent Curve Rendering*: GPU vector curve shading reference.
- **Junya Motomura — Guilty Gear Xrd (GDC 2015)**: deliberate artistic perspective correction, held poses, and per-keyframe silhouette overrides instead of physically rigid perspective.

### 3.3 Game-style design lessons

- **Wind Waker:** exaggerated iris gaze range and asymmetric reactions sell character at distance.
- **Miitopia:** simple primitives become infinitely expressive when freely layered, transformed, and bound to expressions.
- **Splatoon:** treat eye surround, sclera, iris, and graphic markings as independent parts with separate lighting/masking.
- **Guilty Gear / Arc System Works:** break geometric consistency intentionally (optional stepped/snappy transitions, profile compensation, pose-specific lighting).
- **Persona:** strong graphic silhouettes and `minimumLight` readability prevent expressions from crushing in dark scenes.
- **Hollow Knight:** expressions must work with zero mouth, iris, pupil, or anatomical eyelids—silhouette, spacing, and tilt carry emotion.
- **Murder Drones / Astro Bot:** separate the **display window / emissive graphic layer** from the **physical glass visor shell** (reflections, tint, scratches stay intact when the displayed eyes blink or morph into crosses/waves/hearts).

---

## 4. Target Architecture & Subsystems

### 4.1 Open-ended Part Data Model (`role: string`)

Every facial asset is a `FaceDocument` containing:
- `parts[]` — each part has:
  - `id`, `name`, `role: string` (open-ended: `eye`, `iris`, `pupil`, `brow`, `lash`, `nose`, `mouth`, `visor`, `glass`, `glyph`, `waveLine`, `halo`, `crack`, etc.)
  - `primitive` — built-in geometry/shader primitives:
    - Filled vector shapes: `ellipse`, `rect`, `roundedRect`, `diamond`, `heart`, `star`, `cross`, `crescent`, `almond` (tunable upper/lower arch, peak, wing), `browArc`, `lipShape`, `noseShadow`, `polygon` (custom 2D vertices)
    - **Procedural dynamic stroke/line primitive (key addition):** `waveLine` (polyline ribbon driven by `segments`, `thickness`, `amplitude`, `frequency`, `phase`, `speed`, `glitch`, `dash`, `roundCaps`, `arch`) — natively animated for digital line / ECG / sine wave / smile-wave eyes and mouths without baking SVG paths
    - `ring` (hollow annulus / floating glass circle outline)
  - `repeat` (**key addition for 10-eye / halo rigs**): `none` | `mirrorX` | `line` | `arc` | `ring` | `scatter` with `count`, `radius`/`span`, `startAngle`, `endAngle`, `seed`, `scaleJitter` so creators don't have to author 10 duplicate pose tables unless they want per-eye overrides
  - `attachment`: `"planar" | "curved" | "surface" | "floating"`
  - `masks[]`: list of `{ maskId, operation: "intersect" | "subtract" | "union" }` evaluated in the **mask owner's** local coordinate space (so moving a pupil never drags its clipping window)
  - `bindings`: `{ blink, winkSide, gazeX, gazeY, speech, bob, breath }` — any part (even a mouth, visor symbol, or 10 eyes) can opt into blink, gaze, or speech
  - `swapPolicy`: `"immediate" | "masked" | "crossfade"`
  - `poses`: sparse overrides per emotion (`neutral` is base; other 6 inherit missing channels cleanly)
- `masks{}` — reusable analytic SDF mask definitions:
  - `ellipse`, `roundedRect`, `aperture` (independent `upper`, `lower`, `slope`, `curvature` linked to blink/emotion), `window` (another part's frame)

### 4.2 Per-Part Pose Channels

Each emotion pose specifies (or inherits from `neutral`):
- `transform`: `position [x,y]`, `pivot [x,y]`, `rotation` (deg), `scale [sx,sy]`, `shear [hx,hy]`, `stretch` (area-preserving when `preserveArea: true`), `mirrorX`/`mirrorY`, `normalOffset` (physical separation), `wrap` (`0..1` curvature wrap weight)
- `crop`: `left`, `right`, `top`, `bottom`, `softness` (independent directional crop in local UV space)
- `opacity`, `tint [r,g,b]`, `layer` (integer compositing order, independent from `normalOffset`)
- `cageOffsets`: 16 `[dx,dy]` offsets for **4×4 bicubic Bézier FFD** (rest lattice is evenly spaced in `[0,1]²`)
- `aperture`: `openness [0..1]`, `lidSlope`, `lidCurvature`
- `waveform`: `amplitude`, `frequency`, `phase`, `thickness`, `glitch`, `arch` (for `waveLine` parts)
- `primitiveId` / `shapeId` (optional discrete shape swap per emotion with hysteresis)
- `lighting`:
  - `weights`: `[unlit, toon, matched, glass]` (normalized)
  - `emission [r,g,b]`, `emissionStrength`
  - `shadowInfluence [0..1]`, `minimumLight [0..1]`
  - `rimStrength`, `rimPower`, `roughness`

### 4.3 Seven-Emotion Automatic Blend Engine

- Canonical 7 emotions: `neutral`, `happy`, `sad`, `angry`, `fear`, `surprise`, `disgust`.
- **Runtime state is 7 normalized weights** (`w_i ≥ 0, Σ w_i = 1`), NOT a 2D coordinate (a 2D pad only has 2 DOF; 7 normalized weights have 6 DOF).
- **2D Emotion Pad UX:** fixed radial 6-sector layout around `neutral` at `(0,0)`. Barycentric triangle lookup inside the active sector produces convex non-negative weights involving at most `neutral` + 2 neighboring emotions (exact authored poses, zero overshoot, zero solver overhead).
- **Direct preset transitions:** blend the 7D weight vectors directly (never animate the cursor through unrelated sectors).
- **Time-domain damping:** `alpha = 1 - exp(-dt / tau)` with configurable `tau` (default `~0.085s`; `0` when scrubbing in editor).
- **Channel-aware interpolation:**
  - Linear: position, shear, normalOffset, wrap, crop, opacity, aperture, FFD control points, waveform params, tint (linear-light RGB)
  - Unwrapped shortest-arc angle: rotation
  - Logarithmic: positive scale (`exp(Σ w_i ln s_i)`) and optional area-preserving squash/stretch (`sx = exp(k), sy = exp(-k)`)
  - Discrete with **hysteresis** (margin `0.10` default): shape/primitive swap & layer order
- **Layered procedural evaluation order:**
  1. 7-emotion pose blend
  2. Gaze & convergence offset (multiplied by part `bindings.gazeX/Y`)
  3. Speech / viseme modulation (`rest`, `closed`, `A`, `E`, `I`, `O`, `U`, `FV`, `L`)
  4. Blink & wink (multiplicative: `O_final = O_emotion * (1 - B) * (1 - W)` so blinking never reopens a closed happy eye)
  5. Secondary motion / continuous wave phase
  6. Constraint clamping & FFD Jacobian orientation safety check
  7. View-dependent profile correction (`dot(N, V)` soft grazing fade + capped yaw offset)

### 4.4 Surface Attachment & Depth Policy

Four modes evaluated in the vertex shader (or CPU for `surface` proxy lookup):
- `planar`: flat plane at face origin (screens, masks, low-poly heads)
- `curved`: analytic elliptical cylinder `S(x,y) = [Rx·sin(x/Rx), y, Rz·(cos(x/Rx) - 1)]` + `normalOffset * N`
- `surface`: evaluates `HeadSurfaceMap` 32×32 raycast-baked bilinear proxy from `blender_head_generic` (or any imported head)
- `floating`: planar/curved offset well in front of the head with physical separation (floating glass circles, holo glyphs, detached glasses)

Depth policy:
- `depthTest: true` (never disable globally—hair/hands/helmets must occlude the face)
- `depthWrite: false` for attached ink/paint layers; explicit `renderOrder` from `layer`
- Small `normalOffset` (0.05–0.3% of head width for attached paint; genuine authored offset for floating glass)

### 4.5 Custom Shared GLSL Material

One shader family operating in the main scene depth buffer (no secondary scene/renderer):
- **4×4 bicubic Bézier FFD** evaluated in the vertex shader (or CPU fallback for dynamic vertex inspection)
- **Analytic SDF masking & directional crop** evaluated in the fragment shader (`ellipse`, `roundedRect`, `aperture`, `window`) using `fwidth(d)` anti-aliasing
- **Blended lighting:** `weights.x * base + weights.y * toon + weights.z * matched + weights.w * glass`, plus Fresnel rim, `minimumLight` floor, and independent additive `emission`
- **Glass shell mode:** Fresnel edge sheen + diagonal studio reflection glint + optional scanline/tint overlay

---

## 5. Phased Implementation Roadmap

1. **M1 — Face-domain rendering & open-ended schema (`dynamicFaceSchema.ts`, `dynamicFaceCore.ts`)** ✅ *Target this run*  
   Pure-TS schema (Zod 3), types, geometry builder (primitives + `waveLine` + `repeat` modifiers), and 4 attachment modes on `blender_head_generic`.
2. **M2 — Independent per-part transform, crop, squash/stretch, layer & offset controls** ✅ *Target this run*  
   Full pivot/rotation/scale/shear/area-preserving stretch/crop/layer/normalOffset/lighting controls.
3. **M3 — Analytic GPU SDF masks, aperture separation, procedural wave lines & glass shell** ✅ *Target this run*  
   GLSL shader (`dynamicFaceRenderer.ts`) with owner-space mask transforms, glass reflections, scanlines, and blended lighting.
4. **M4 — Seven-emotion automatic blend engine & procedural layers** ✅ *Target this run*  
   7D normalized weights, radial barycentric 2D pad math, damping, channel-aware interpolation, hysteresis swaps, multiplicative blink/wink, gaze, visemes, and view-dependent profile fade.
5. **M5 — 4×4 Bicubic Bézier FFD & Jacobian safety** ✅ *Target this run*  
   16-point lattice evaluation, semantic macro handles (`Smile`, `Frown`, `Arch`, `Squash`, `Tilt`), and Jacobian foldover check.
6. **M6 — SVG Vector Compiler (`VTracer`/`iOverlay`/`earcut` or `poly2tri`)** — *Later*  
   Canonical cubic IR, self-intersection cleanup, hole detection, adaptive interior sampling, compiled binary assets.
7. **M7 — Arbitrary Imported Head Proxy (`three-mesh-bvh`)** — *Later*  
   Upgrade `HeadSurfaceMap` to support non-frontal charts, hair/accessory filtering, and skinned triangle binding.
8. **M8 — Production Batching & GPU Parameter Textures** — *Later*  
   `DataTexture` parameter tables, merged per-character geometry batches (2–5 draws/char), projected-size LOD.
9. **M9 — Creator Import/Export Studio & Shape Correspondence** — *Later*  
   Raster segmentation UX, landmark-guided contour morphing, viseme authoring, painterly detail overlays.

---

## 6. Acceptance Criteria for PoC (M1–M5)

The **exact same `FaceDocument` schema, runtime evaluator, and GLSL renderer** must convincingly drive all four radically different presets on `blender_head_generic` inside Vesper Lab (`vesper-preview.html`):
1. **`vesper_comic`** — Stylized comic-noir face matching the Vesper target (sharp almond eyes, crimson iris + slit pupil + catchlight, winged lashes, sculpted brows, subtle nose shadow, dark crimson lips with highlight).
2. **`cyber_visor`** — Fixed glossy glass visor shell with independent emissive digital/wave eyes that blink and react without squashing the visor frame.
3. **`eldritch_ten`** — 10 luminous eyes spawned via the `repeat` modifier + giant toothy grin, zero nose, floating/surface mix.
4. **`glass_wave`** — Floating squishable glass circles with independent reflections & aperture crop, plus an animated wave-line mouth/eye mode (`mono_wave` preset included too).

Automated Vitest coverage must verify:
- Schema validation & sparse pose inheritance
- All 42 directed emotion transitions (`7 × 6`) produce finite, normalized weights and valid non-inverted transforms/FFD
- Barycentric 2D pad clamping & exact corner recovery
- Hysteresis prevents flickering near 50/50 boundaries
- Multiplicative blink never reopens an emotion-closed eye
- Positive scale log-interpolation & area-preserving squash (`sx * sy ≈ 1`)
- `repeat` modifier expands to expected count (`10` eyes) cleanly
- `waveLine` generator produces finite, non-degenerate triangle meshes
- FFD Jacobian detects intentionally inverted lattices
