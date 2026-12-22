# Procedural Animation Methodology

## 1. Offline Reference Distillation (Zero Baked Clips)
Instead of embedding megabytes of raw keyframe arrays, our pipeline converts real motion-capture trajectories into **compact DCT-II cosine harmonic recipes**:

$$
\theta(u) = c_0 + \sum_{k=1}^{K} c_k \cos\left(\pi k u\right), \quad u \in [0, 1]
$$

**Why DCT-II instead of standard FFT?**
- **2× smaller payload:** Real even-symmetric cosine basis requires zero `sin` coefficients.
- **Zero Gibbs edge ringing:** Standard periodic FFT creates sharp overshoot spikes at the start/end of non-looping clips (jumps, kicks, rolls, punches). DCT-II assumes even reflection at `u = 0` and `u = 1`, yielding smooth `C¹`-friendly boundaries on both cyclic AND one-shot actions.
- **Natural optical denoiser:** Raw 120 Hz mocap contains single-frame marker spikes. Truncating to adaptive `K ∈ {10, 14, 18, 22, 28}` strips high-frequency sensor jitter while preserving human kinematic arcs.

### Adaptive Fitting Rule
For each of the 136 CMU BVH clips:
1. Extract the **highest-energy representative window** (up to `3.6 s`, skipping static T-pose capture padding).
2. Unwrap Euler angles (`np.unwrap`) so 360° flips and twists never suffer `±180°` wrap discontinuities.
3. Map CMU joints (`Hips`, `LowerBack`, `Spine1`, `Head`, `Left/RightShoulder`, `Arm`, `ForeArm`, `UpLeg`, `Leg`, `Foot`) to CharacterDojo's canonical rig.
4. Pick the **smallest `K`** such that:
   - Mean active-joint Pearson correlation **`r ≥ 0.975`**
   - Mean active-joint **`RMSE ≤ 2.2°`**

### Verified Data Benchmark Results (136 Clips, 0 Failures)
| Metric | Initial FFT (`K≤12`) | Refined DCT-II (`K≤28`) |
| --- | --- | --- |
| Total analyzed clips | 136 | **136** (0 failed) |
| Mean Joint RMSE | 5.314° | **2.062°** (median 1.966°, p95 3.849°) |
| Mean Joint MAE | 3.644° | **1.154°** |
| Mean Pearson `r` | 0.8172 | **0.9673** (84.6% ≥ 0.95) |
| Minimum Pearson `r` | 0.2313 | **0.8342** |
| Mean Hip Vertical Bounce RMSE | 4.785 cm | **1.446 cm** |

*See [CATALOG_100.md](./CATALOG_100.md) for all 136 individual clip measurements.*

## 2. Real-Time Blending: Inertialization & Damped SLERP
Abruptly swapping poses between `walk`, `melee`, `dodge`, and `jump` causes robotic snapping. `responsiveMotion.ts` prevents snapping via exponential per-bone quaternion SLERP + hip position damping:
- Locomotion/idle/fall: `lambda = 14` (silky, grounded transitions without Flash-style flicker).
- Snappy actions (`melee`, `dodge`, `hit`, `counter`, `jump`, `land`): `lambda = 28` (crisp anticipation and impact readability).
- All SLERP operations copy the target quaternion into a reusable scratch buffer (`_targetQ`) before calling `bone.quaternion.copy(prevQ).slerp(_targetQ, alpha)` to avoid self-aliasing bugs.

## 3. BloodRayne Parkour Jump & Acrobatic Directional Dash
Earlier builds had two feel bugs:
1. **Hub dash fired for only 1 frame (16 ms)** and did zero movement while standing still. Fixed by latching normalized `hubDashDir` (input or facing direction) and sustaining `13.0 m/s` burst speed across the full `0.40 s` window with a tapered deceleration tail.
2. **Combat dodge could not cancel attacks** and used a plain crouch lean. Upgraded `combatSim.ts` with **player dodge-cancel** (`staminaCost: 10`, `lungeSpeed: 13.0`, full i-frames `0..7`) and added **4 directional acrobatic poses**:
   - Forward (`dive`): **360° dive-roll somersault** (`+2π` pitch, tucked knees/head, spring-out recovery).
   - Left/Right (`cartwheel-left` / `cartwheel-right`): **aerial side-twist / cartwheel barrel roll** (`±2π` Z-roll, scissored legs, wide arms).
   - Backward (`backflip`): **BloodRayne retreating back-tuck flip** (`-2π` pitch, arched chest, apex knee tuck).
3. **Parkour Jump + Double-Jump Front-Flip:** Primary jump uses crisp vault posture (`jumpVelocity: 11.2`, `gravity: -27.5`) with tucked knee drive and opposite arm sweep. Pressing `Space` again in mid-air triggers a **`360°` tucked parkour front-flip double-jump** (`vy = 10.6`) with cyan burst ring VFX.

## 4. Mafia 2-Inspired Weight & Stride Locking
- **Stride-locked gait phase:** Phase advances strictly by horizontal world displacement (`deltaDist / (actorHeight * strideRatio * personality.strideScale)`), clamping max delta per frame (`1.5π`) so frame drops never produce "Flash" legs.
- **Inertial lean:** `forwardAccel` and `lateralAccel` feed smoothed spine/chest pitch and roll — leaning *into* starts and corners, and leaning *back* when braking hard or meeting a wall.
- **Upper-body gun layering:** Ranged dual-pistol aiming rotates only `chest`, `head`, and arms toward `aimTarget`, leaving legs stride-locked underneath.
