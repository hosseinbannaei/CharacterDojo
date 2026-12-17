# CharacterDojo Regular Human V1 — Source-to-Recipe & Acceptance Evidence

## 1. Docs Read and Controlling Contract
Read in order from `D:/Work/Projects/Wrench/WrenchGameSuite`:
1. `CharacterDojo/docs/CHARACTER-CREATOR-V1.md` (controlling contract)
2. `CharacterDojo/docs/CHARACTER-CREATOR-REFERENCES.md`
3. `docs/blueprint/manifest.json`
4. `CharacterDojo/docs/WRENCH-SUITE-HANDOFF.md`
5. `CharacterDojo/docs/BODY-AUTHORING-BLUEPRINT.md`
6. `CharacterDojo/docs/BODY-REFERENCE-ATLAS.md`
7. `CharacterDojo/docs/HAIR-AUTHORING-BLUEPRINT.md`
8. `docs/blueprint/20-character-runtime.md`, `30-reference-and-transformation.md`, `40-hair-wardrobe-and-gear.md`, `50-delivery.md`, `73-shading-props-and-motion.md`
9. `CharacterDojo/docs/references/painterly-anime-thumbnail.png`

## 2. BlenderNext Sources Opened (Read-Only, Auto-Exec Disabled)
Tooling: `Blender 5.2.1 LTS` invoked with `-b --factory-startup --disable-autoexec`.

- **Axes & Normalization**:
  - BlenderNext uses **+Z up, -Y forward, +X left (right-handed, metric `scale_length = 1.0`)**.
  - CharacterDojo (`canonical_19_v1`) uses **+Y up, +Z forward, right-handed, meters (~1.82 m height)**.
  - Conversion: `(x, y, z)_blender -> (x, z, -y)_dojo`, normalized by `k = 1.82 / 1.951 = 0.9329` (crown-to-sole height of `Jumper_06` = `1.951 m`, hair top = `1.978 m`).
  - Mirror policy: `Jumper_06` mirrors half-meshes across `X = 0` via `MIRROR` modifiers (except `Neck`, 50 base verts unmirrored). CharacterDojo authors `.L` regions and mirrors across `X = 0` via `mirrorRegionRecipe()` into `.R`, keeping `neck`, `chest`, `waist`, `pelvis`, `head` centered.
  - All measurements taken in **REST pose** (`pose_position = 'REST'`, `ARMATURE` modifiers muted, `MIRROR` modifiers evaluated, `Pistol` hidden).

| Source File (`I:/BlenderNext/`) | Objects Inspected | Base Verts / Polys (Pre-Mirror) | Purpose |
| --- | --- | --- | --- |
| `Library/Characters/Jumper/Jumper_06.blend` | `Head`, `Neck`, `UpperBody`, `MidBody`, `Pelvis`, `UpperArm`, `Forearm`, `Hand`, `Thigh`, `LowerLeg`, `Feet`, `Hair`, `Rig` (27 bones) | Head 57v/48p, Neck 50v/48p, UpperBody 17v/12p, MidBody 17v/12p, Pelvis 17v/12p, UpperArm 57v/58p, Forearm 49v/45p, Hand 52v/50p, Thigh 34v/32p, LowerLeg 57v/58p, Feet 57v/58p, Hair 77v/56p | Primary Regular Human proportions, section tapers, silhouettes |
| `Templates/Wrench_Female_Base_01.blend` | `Torso.001`, `Pelvis_06`, `Neck.002`, `Head_03.002`, `Foot_05`, `LowerLeg_06.001`, `Forearm` | Evaluated 146–422v | Secondary neutral torso & neck cross-check |
| `Library/Parts/Bodies_Torsos.blend` | `Torso_06`, `Pelvis_06`, `Neck_06`, `Abdomen_01` | Eval 76v, 57v, 21v, 27v | Neutral torso/pelvis/neck proportions without Jumper's collar |
| `Library/Parts/Heads_Base.blend` | `Head`, `Head_02`..`Head_06` | Base 26–42v | Low-poly head width/depth ratios & jaw taper |
| `Library/Parts/Limbs_Hands_Feet.blend` | `Hand`..`Hand.004`, `Foot_05`, `Foot_06`, `ForeArm_06` | Base 30–404v | Bare foot (`Foot_06`: 56v, `0.206m x 0.092m`) & hand plane width/depth |
| `Library/Parts/Hair_Styles.blend` | `Hair`, `Hair_04`, `Hair_05`, `Hair_06` | Base 65–118v | Scalp volume & front/back hair overhang |
| `Library/Characters/Maggy/Maggy_03.blend` | `Torso.001`, `UpperArm.003`, `UpperLeg_06.001`, `Plane.*` | Torso 236v | Secondary stylized dress/hair plane check |
| `Library/Characters/Dolls/Doll_Base_06.blend` | `Doll`, `Torso_05.003` | Doll 1,958v | Doll socket & skirt reference |
| `Library/Characters/ElfInDress/ElfInDress5_05.blend` | `Torso` | Base 2,157v | Dress volume cross-check |

## 3. Shared Runtime Entry Points
- Schema & persistence: `CharacterDojo/src/engine/schema/characterSchema.ts`, `src/engine/procedural/document.ts`
- Rig: `CharacterDojo/src/engine/rig/canonicalRig.ts` (`canonical_19_v1`, Y-up, +Z-forward)
- Body recipe & compiler: `CharacterDojo/src/engine/body/frames.ts`, `recipe.ts`, `compiler.ts`, `starters.ts`, `doll.ts`
- Shared assembly & runtime: `CharacterDojo/src/engine/procedural/body.ts`, `assemble.ts`, `runtime.ts`
- Wardrobe: `CharacterDojo/src/engine/procedural/wardrobe.ts`
- Reference fit: `CharacterDojo/src/engine/reference/index.ts`, `poseDetector.ts`, `src/components/ReferenceFitPanel.tsx`
- Shaders: `CharacterDojo/src/engine/shaders/noirToonMaterial.ts`
- Editor & Playtest: `CharacterDojo/src/components/steps/Step1Body.tsx`, `BodyAuthoringPanel.tsx`, `WardrobePanel.tsx`, `Step3ShaderStyle.tsx`, `Viewport3D.tsx`, `Playtest.tsx`

## 4. Measurement-to-Recipe Mapping (Normalized to 1.82 m Canonical Frame)

| Region | BlenderNext Source & Object | Measured Rest Landmarks / Sections (Normalized `k=0.933`) | Destination Recipe Fields (`createPlainFigureRecipe` / `headRecipe` / `hairRecipe`) | Deviations & Cause |
| --- | --- | --- | --- | --- |
| **Head** | `Jumper_06.Head` + `Heads_Base.Head_02..06` | Height `0.240 m`, max `halfW=0.095 m`, `halfD=0.109 m`, chin `halfW=0.063 m` | `neutralHumanHeadRecipe()` (`craniumWidth: 0.73`, `craniumDepth: 0.85`, `eyeSocketDepth: 0.042`, `jawWidth: 0.45`, `chinWidth: 0.14`) | Head stays separate from body loft so 2D face projection & scalp hair anchors work |
| **Neck** | `Jumper_06.Neck` (upper) + `Bodies_Torsos.Neck_06` + `Wrench_Female_Base_01.Neck.002` | `halfW=0.048–0.052 m` upper, `0.065–0.070 m` clavicle base, `halfD=0.045–0.052 m` | `neck` sections `clavicle_base` (`w=1.18, d=1.08`), `neck_mid` (`w=0.94, d=0.98`), `jaw_seat` (`w=0.88, d=0.94`) | Excluded Jumper's flared jacket collar (`halfW=0.150 m`), which belongs to outerwear |
| **Chest** | `Jumper_06.UpperBody` + `Wrench_Female_Base_01.Torso.001` | Height `0.387 m`; lower rib `halfW=0.104 m, halfD=0.088 m`; sternum `0.168 x 0.123 m`; collar `0.111 x 0.080 m` | `chest` 4-section loft: `rib_lower` (`w=0.70, d=0.84`), `sternum` (`w=1.10, d=1.24`), `clavicle_shelf` (`w=1.20, d=1.04`), `collar_top` (`w=0.78, d=0.84`) | Added `clavicle_shelf` section so upper rib transitions cleanly to deltoid/neck |
| **Waist** | `Jumper_06.MidBody` | Height `0.199 m`; bottom `0.096 x 0.065 m`, pinched navel `0.086 x 0.074 m`, top `0.106 x 0.065 m` | `waist`: `lower_waist` (`w=0.88, d=0.96`), `navel_pinch` (`w=0.74, d=0.92`), `rib_base` (`w=0.70, d=0.86`) | Tapered top/bottom ratios so chest/pelvis transitions have no shelf step |
| **Pelvis** | `Jumper_06.Pelvis` + `Bodies_Torsos.Pelvis_06` | Height `0.235 m`; crotch `0.125 x 0.056 m`; trochanter/seat peak `0.175 x 0.125 m`; top crest `0.100 x 0.055 m` | `pelvis`: `crotch` (`w=0.96, d=0.78`), `seat_mid` (`w=1.28, d=1.24, offV=-0.22`), `hip_crest` (`w=0.80, d=0.86`) | Kept `poleFree` caps for clean thigh socket clearance |
| **Shoulders & Upper Arm** | `Jumper_06.UpperArm` + `shoulder.L` | Bone `0.268 m`; deltoid cap `0.081 x 0.079 m`, mid-bicep `0.059 m`, elbow `0.061–0.068 m` | `shoulder.L/R` octagon deltoid (`clavicle 0.78`, `deltoid_peak 1.06`, `deltoid_cap 0.94`) + `upperArm.L/R` | Canonical 15° A-pose retained for clean rigging |
| **Forearm** | `Jumper_06.Forearm` | Bone `0.269 m`; brachio peak at `t=0.22` (`0.074 m`), mid `0.046 m`, wrist `0.043 x 0.037 m` | `lowerArm.L/R` (`elbow 0.96`, `brachio 1.24`, `forearm_taper 0.98`, `wrist 0.82 x 0.70`), **overlays cleared** | Removed legacy hardcoded sleeve/cuff overlays from bare regular human |
| **Hand** | `Jumper_06.Hand` + `Limbs_Hands_Feet.Hand.002` | Length `0.11–0.15 m`; palm `0.038–0.042 m` wide, `0.055 m` broad depth, thumb break | `hand.L/R`: `wrist_base`, `knuckle_palm` (`w=1.06, d=0.82`), `finger_tip` (`w=0.74, d=0.52`) + compiled thumb wedge | Mitten 4-finger wedge + thumb block (canonical rig has no finger bones) |
| **Thigh** | `Jumper_06.Thigh` | Bone `0.375 m`; hip root `0.083 x 0.088 m`, quad peak `0.092 x 0.099 m`, knee `0.053 x 0.058 m` | `upperLeg.L/R`: `hip_root` (`w=0.94, d=0.98`), `quad_peak` (`w=1.08, d=1.10, offV=0.10`), `patella_top` (`w=0.88, d=0.94`), `knee_hinge` (`w=0.84, d=0.88`) | Smooth hip/knee transition |
| **Lower Leg** | `Jumper_06.LowerLeg` | Bone `0.465 m`; knee `0.060 m`, calf bloom `t=0.32` (`0.067 x 0.069 m`, rear offset `-0.041 m`), Achilles `0.052 m` | `lowerLeg.L/R`: `knee_top` (`0.92`), `calf_bloom` (`w=1.12, d=1.22, offV=-0.28`), `achilles` (`0.86`), `ankle` (`0.80`) | Bare ankle (`0.035–0.043 m`) uses `Foot_06` measurement instead of Jumper's boot cuff |
| **Feet** | `Jumper_06.Feet` + `Limbs_Hands_Feet.Foot_06` | Bare `Foot_06` `0.206 m x 0.092 m` (`halfW=0.046 m`); flat sole `z=0`, raised instep, tapered toe | `foot.L/R`: `heel` (`0.78 x 0.86`), `arch` (`0.84 x 0.90`), `ball` (`1.04 x 0.72`), `toe` (`0.74 x 0.48`), grounded sole | Bare foot proportions for unstyled human; boots/shoes remain layerable |
| **Hair** | `Jumper_06.Hair` + `Hair_Styles.Hair_05/06` | Height `0.245 m`, width `0.240 m` (`halfW=0.120 m`), depth `0.283 m`, parted bangs + side/back mass | `createRegularHumanHairRecipe()` (`regular_human_bob_v1`: parted fringe + side/back locks) | Generated from scalp UV guides; zero imported hair mesh |

## 5. Geometry Counts & Clay Review
Counting convention: **Body, head, and wardrobe buffers are non-indexed (`toNonIndexed`) triangle lists** so sharp crease normals and smooth regions coexist without vertex-index sharing across creases (`3 vertices = 1 triangle`). **Hair (`compileHairRecipe('low')`) is indexed `BufferGeometry`** (729 shared vertices / 1,320 triangles).

| Component | Vertex Count | Triangle Count | Mesh Submissions |
| --- | --- | --- | --- |
| Body (without head) | 4,878 (non-indexed) | 1,626 | 18 (`pelvis`, `waist`, `chest`, `neck`, L/R `shoulder`, `upperArm`, `lowerArm`, `hand`, `upperLeg`, `lowerLeg`, `foot`) |
| Head (`neutralHumanHeadRecipe`) | 1,092 (non-indexed) | 364 | 1 |
| Hair (`regular_human_bob_v1`, low tier) | 729 (indexed) | 1,320 | 1 |
| **Bare Regular Human Total** | **6,699** | **3,310** | **20** |
| Wardrobe (`v1_fitted_top` + `v1_structured_skirt`) | 2,208 (non-indexed) | 736 | 6 (bodice + 4 sleeve segments + skirt) |
| **Regular Human + V1 Outfit Total** | **8,907** | **4,046** | **26** |

- **Clay & Wireframe Review**:
  - Blender reference clay renders (`scratch/ref_clay_front.png`, `ref_clay_profile.png`, `ref_clay_three_quarter.png`, `ref_clay_wireframe.png`) compared against CharacterDojo neutral clay & wireframe captures (`step_4_shot_1.png`, `step_4_shot_2.png`, `step_4_shot_3.png`, `step_11_shot_1.png`).
  - **Remaining shape deviations**:
    1. Because `CharacterDojo` builds each canonical bone region as an independent closed segmented loft (`pelvis`, `upperLeg`, `shoulder`, `neck`, `head`) rather than a single welded torso-to-thigh cage, narrow horizontal segmentation seams remain visible at the upper thigh/pelvis socket (especially when `legThickness` is pushed to `1.80×`), at the neck/head jaw overhang, and at the top of `shoulder.L/R` when `shoulderWidth` is widened (`1.23×`) under the fitted top neckline.
    2. Hands use a low-poly palm wedge + thumb block (`hand.L/R`) rather than articulated fingers because `canonical_19_v1` intentionally has 0 finger bones.

## 6. Features Implemented & Verified
- **Deliverable Saved Character**: `CharacterDojo/docs/fixtures/regular-human-v1.character.json` (editable `wrench.character` v1 JSON; verified zero `.blend`, `.glb`, raw vertex/face dumps, or embedded image data).
- **Layered Wardrobe (`wardrobe.ts`, `WardrobePanel.tsx`)**:
  - Ordered layers (`fitted_top`, `structured_skirt`) with stable IDs, anchors, visibility, fit sliders (`clearance`, `thickness`, `length`, `flare`, `hipEase`, `waistOffset`, `sleeveLength`, `neckline`), and style controls (`primaryColor`, `secondaryColor`, `motif`, `motifScale`).
  - Verified add, edit, proportion-driven refit (`Torso Thick 1.25`), geometric stack-order clearance on reorder, hide/show revealing intact bare anatomy underneath (`step_27_shot_1.png`), remove, and save/reopen persistence.
- **Reference Fit (`poseDetector.ts`, `reference/index.ts`, `ReferenceFitPanel.tsx`)**:
  - Extended proposal/selection UI with MediaPipe PoseLandmarker adapter (`mapMediaPipePoseToCanonical`, `detectPoseWithFallback`).
  - **MediaPipe auto-detector status**: recorded as **pending** offline WASM/model bundle; local deterministic silhouette-cue fallback + explicit manual editing are active and verified.
  - Verified occluded/blank input (`ref_occluded_test.png`) raises alert error and leaves prior body intact (`step_19.png`).
  - Verified front image (`ref_front_test.png`) proposes visible widths (`Shoulder width 1.23×`, `Hip width 1.13×`, `Head scale 0.77×`, `Leg thickness 1.80×`) while excluding ambiguous front-only depth (`Torso depth / bulk`) and unobserved landmarks (`Torso length`, `Arm length`, `Leg length`) at editable defaults with explicit reasons (`step_23.png`).
- **Noir & Painterly Anime Looks (`noirToonMaterial.ts`, `Step3ShaderStyle.tsx`, `BodyAuthoringPanel.tsx`)**:
  - Implemented `painterly_anime` preset + `uPainterlyMode` shader path across body, wardrobe (`createBodyMotifShader`), and hair (`createHairStudyShader`): broad matte shadow bands, warm palette-dependent shadows, low-frequency surface-anchored breakup, zero global outline by default, and selective rim accents.
  - Verified matched `3/4` views switching `Noir` (`step_29_shot_1.png`) and `Painterly Anime` (`step_29_shot_2.png`) on identical geometry and outfit, and persistence across save/reload (`step_40_shot_1.png`, `step_40_shot_2.png`).
  - Preserved `Broken Shadow` (Shattered Human), `Jointed Doll`, `Doll`, and `Floating Doll` (`createFloatingDollProject` with shorter `height: 0.84`, both legs intact, configurable arm gaps, and non-destructive `rootElevation`).

## 7. Verification Commands & Observed Outcomes
| Check | Command | Outcome |
| --- | --- | --- |
| Unit & integration tests | `npm test` (in `CharacterDojo`) | **19 test files, 61 tests passed** (includes `wardrobe.test.ts`, `referenceFit.test.ts`, `v1Deliverable.test.ts`, `release.test.ts`, `doll.test.ts`, `compiler.test.ts`, legacy `CharacterProjectV1` compatibility) |
| Editor TypeScript + Vite build | `npm run build` | **Passed** (`tsc -b && vite build`) |
| Asset-free runtime build | `npm run build:runtime` | **Passed** (`dist-runtime/runtime.js` 194.03 kB, `publicDir: false`) |
| Doll MCP smoke | `npm run mcp:doll:smoke` | **Passed** for Scout, Heavy, and Specter |
| Fresh browser reload + network trace | Reload `http://localhost:5173/`, Step 5 upload `regular-human-v1.character.json` | **Passed**: 50 HTTP 200 script requests on `localhost:5173`, **0** `.blend`/`.glb`/external image or model requests, **0** console errors; wardrobe + Painterly Anime restored cleanly |
| Playtest smoke | Click `Playtest` on loaded `regular-human-v1.character.json` | **Passed**: character + fitted top + structured skirt + Painterly Anime rendered in Isometric Arena (`step_42_shot_1.png`) with 0 console errors |
| FiliX (`AIWorkstation`) | `filix-workstation:blueprint_status`, `Get-Process` / port `1420` check | **Observed**: `docs/blueprint/manifest.json` read & verified via `filix-workstation` MCP (`Wrench Character Creator V1`, 4 phases). FiliX desktop/dev app was not running (`port 1420` closed, no active process), though `ccgui-next.exe` exists in `AIWorkstation/src-tauri/target/{debug,release}`. `filix-workspace` item remains `pending` in `docs/blueprint/manifest.json`. |
