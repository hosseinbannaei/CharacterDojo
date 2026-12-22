# Foot Ground IK & Environment Reactivity

This guide covers how CharacterDojo keeps feet planted on uneven terrain and makes the character body react physically to walls, obstacles, low ceilings, and momentum — inspired by open-source Three.js locomotion engines and grounded action games like *Mafia II*.

## 1. Analytical Two-Bone Foot IK (`src/engine/motion/footGroundIK.ts`)
Instead of heavy iterative solvers (FABRIK/CCD) for human legs, we use **closed-form Law of Cosines Two-Bone IK** (Daniel Holden, *"Simple Two-Joint IK"*):

Given upper leg length `L₁`, lower leg length `L₂`, and clamped reach distance `d ∈ [minReach, 0.995·(L₁ + L₂)]`:

$$
\cos(\gamma) = \frac{L_1^2 + L_2^2 - d^2}{2 L_1 L_2}, \quad \theta_{\text{knee}} = \pi - \arccos(\cos\gamma)
$$
$$
\cos(\alpha) = \frac{L_1^2 + d^2 - L_2^2}{2 L_1 d}, \quad \theta_{\text{hip}} = -\left(\arccos(\cos\alpha) + \text{atan2}(\Delta_{\text{fwd}}, d)\right)
$$

### Pipeline Inside Each Frame
1. **Per-foot terrain sampling:** `playerGame.ts` samples terrain height and surface normal `±0.16 m` laterally from the actor root for both `leftFoot` and `rightFoot`.
2. **Pelvis drop compensation:** `computePelvisDrop()` lowers `hips.position.y` by `centerFloorHeight - min(leftY, rightY)` (clamped to `0.24 m`) so the lower leg reaches downhill terrain/stairs without hyperextending or floating.
3. **Knee bend relief:** Only legs pushed *upward* relative to the lowered pelvis receive extra analytical flexion (`leftBendWeight`, `rightBendWeight`).
4. **Stair-safe slope ankle alignment:** `computeSlopeFootTilt()` projects the ground normal into actor-local space and clamps pitch/roll to `±28°`. **Vertical stair risers (`normal.y < 0.5`) are ignored** to completely eliminate stair-edge ankle jitter.
5. **Stance anti-skate lock:** `updateFootLockState()` tracks stance vs swing windows from gait phase (`[0, 2π)`), caching the planted world position during stance so feet resist sideways sliding.
6. **Airborne bypass:** Weight drops to `0` automatically during `jump`, `fall`, and acrobatic `dodge` rolls so mid-air flips are never dragged back toward the ground.

## 2. Environment Reactivity (`src/engine/motion/environmentReactivity.ts`)
Inspired by *Mafia II*'s tactile capsule awareness and *Uncharted*/*TLOU* wall-touch animations:

| Signal | Threshold | Physical Body Response |
| --- | --- | --- |
| `leftWallDist` / `rightWallDist` | `< 0.92 m` | Raises nearest arm & bends elbow to **brush/brace the wall**; rolls spine & chest **away** from encroaching obstacle |
| `frontWallDist` | `< 0.95 m` | Pitches spine back slightly and raises bracing forearms when approaching a wall/opponent head-on |
| `ceilingHeight` | `< actorHeight + 0.14 m` | Smoothly compresses hips (`up to 0.32 m`), bends knees, and ducks torso forward under low overhead geometry |
| `forwardAccel` / `lateralAccel` | Continuous | Exponentially smoothed **Mafia 2 inertial lean**: pitches forward when accelerating, leans back on braking, banks into sharp turns |

All probe inputs are computed via `probeObstaclesProximity()` (fast local-frame cylinder checks against nearby enemies/NPCs/props — zero heavy physics-engine overhead). When an actor is airborne, wall-bracing intensity automatically scales down to `0.35×`.

## 3. Open-Source & Industry References Studied
- **`una-dinosauria/cmu-mocap`** — 2,548 free CMU Graphics Lab BVH motion-capture files (136 downloaded offline & analyzed here).
- **`ianrmason.github.io/100STYLE`** & **`orangeduck/100style-retarget`** — Locomotion style dataset structure & retargeting patterns.
- **`PabloMesquida/three-procedural-locomotion`** — Procedural human gait cadence, footstep planning, and dynamic Two-Bone IK in Three.js.
- **`Aditya02git/Leg-IK_In_ThreeJS_With_Rapier`** — Dynamic foot placement on slopes/stairs with anti-sliding blending.
- **`m2-md/third-person-camera-rig-threejs`** — Critically damped spring camera follow architecture.
- **Daniel Holden (*theorangeduck*)** — *Simple Two-Joint IK* & *Inertialization* transition math.
- ***Mafia II* (2K Czech)** — Grounded weight shift, momentum braking, proximity shoulder dip, wall-touch bracing, and contextual cover lean principles.
