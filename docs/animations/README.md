# CharacterDojo Procedural Animation System

This directory documents the **100% procedural, data-verified animation architecture** used across CharacterDojo and WrenchGameSuite.

## Core Design Goals
1. **Zero shipped premade assets or baked clips:** `dist-player/` contains zero `.bvh`, `.fbx`, `.glb`, `.anim`, or video/audio files (`scripts/verify-procedural-gate.mjs` enforces this on every build).
2. **Data-verified fidelity:** 136 diverse motion-capture clips from the open-source **CMU Graphics Lab Motion Capture Database** (`una-dinosauria/cmu-mocap` BVH format) were downloaded strictly offline (`../offline_anim_research/`, excluded from git and release builds), analyzed mathematically with Python/NumPy, and distilled into **compact DCT-II cosine harmonic recipes** verified against the raw BVH ground truth.
3. **BloodRayne responsiveness + Mafia 2 physical weight:** Instant acrobatic directional dashes (`dive` roll, `cartwheel-left`, `cartwheel-right`, `backflip`), parkour jump + mid-air double-jump front-flip, analytical **Two-Bone Foot IK**, **stance foot locking**, **wall-touch hand bracing**, **low-ceiling crouch**, and **acceleration/braking momentum lean**.

## Documentation Map
| File | Contents |
| --- | --- |
| [PROCEDURAL_METHODOLOGY.md](./PROCEDURAL_METHODOLOGY.md) | DCT-II harmonic synthesis math, adaptive fitting, inertialization blending, BloodRayne acrobatic movement curves, Mafia 2 weight feel |
| [FOOT_IK_AND_ENVIRONMENT_REACTIVITY.md](./FOOT_IK_AND_ENVIRONMENT_REACTIVITY.md) | Analytical two-bone leg IK, stair/slope alignment, anti-skate stance locking, obstacle proximity bracing, GitHub open-source references |
| [CATALOG_100.md](./CATALOG_100.md) | Full auto-generated table of **136 procedural animation recipes** with per-clip RMSE, MAE, Pearson `r`, hip bounce error, and peak angular velocity ratio |
| [BENCHMARK_REPORT.json](./BENCHMARK_REPORT.json) | Machine-readable quantitative parity metrics for every analyzed clip |

## Runtime Modules (`src/engine/motion/`)
- `responsiveMotion.ts` — Main real-time pose evaluator: stride-locked locomotion, BloodRayne parkour jump & double-jump front-flip, 4-way acrobatic dodge rolls, 3-hit melee combo curves, upper-body gun aim layer, inertialized quaternion SLERP smoothing.
- `footGroundIK.ts` — Closed-form analytical Two-Bone Leg IK (Law of Cosines), pelvis drop compensation, slope/stair normal ankle alignment (`normal.y >= 0.5` riser filter), anti-skate stance foot lock tracker.
- `environmentReactivity.ts` — Mafia 2 / Uncharted-style capsule proximity sensing, hand wall-touch bracing, shoulder lean-away, low-ceiling crouch, and inertial acceleration/braking torso lean.
- `proceduralLibrary.ts` — Runtime evaluator, search, and category index for all 136 data-verified recipes.
- `proceduralRecipes.ts` — Auto-generated compact DCT-II harmonic recipe table (tree-shaken out of `dist-player/` cold load unless explicitly imported by Studio/authoring/tools).

## Re-running the Offline Analysis Pipeline
```powershell
python d:\Work\Projects\Wrench\WrenchGameSuite\offline_anim_research\select_and_download_bvh.py
python d:\Work\Projects\Wrench\WrenchGameSuite\offline_anim_research\analyze_and_synthesize.py
```
This regenerates `proceduralRecipes.ts`, `CATALOG_100.md`, and `BENCHMARK_REPORT.json`.
