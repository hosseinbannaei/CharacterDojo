# 03 — Clothing Outer Layer + Physics

Goal: an outer garment layer with believable motion, deterministic export, and web-friendly cost. No textures; cloth shading comes from geometry, normals, UVs and vertex/zone attributes.

## 1. Geometry strategy

Two families, chosen per garment:

### A. Fitted pieces (bracers, greaves, cuirass, tassets)

- **Offset shell** over the body loft: sample the parent ring at `t`, push outward by `thickness` (8–25 mm), rebuild a closed shell.
- Open hems are a 2-ring fold (outer → inset → inner) so the garment looks thick without a texture.
- Skinned rigidly or with the same capsule weights as the body; no simulation.
- Budget: 180–400 tris per piece.

### B. Flowing pieces (skirts, capes, tabards, coats, sleeves)

- **Single-sided quad panels** with open hems (no thickness). Backface rendering is enabled in the material, or a second shell is generated for two-sided cloth.
- Build on a grid: `columns × rows`, typically `12 × 8 = 96` particles, 2 tris per cell.
- Every panel has:
  - `aPinWeight` (1 at the waist/shoulder, 0 at the hem),
  - `aUv` for procedural gradient/trim,
  - optional `aStiffness` for pleats.
- Budget: 200–450 tris per garment; 1–3 garments per character.

### Hem treatment

- 1-ring inset instead of a raw open edge; catches rim light.
- Alternate panel widths by ±5% to suggest pleats; no texture needed.
- Hard crease flag on the hem ring so the silhouette reads.

## 2. XPBD solver

Use **CPU XPBD**, fixed timestep `1/60 s`, 1–3 substeps, in a worker when available.

Parameters (starting points):

| Parameter | Value |
| --- | --- |
| Substeps | 2 (cap 3) |
| Distance compliance | `1e-6 … 1e-5` |
| Bending compliance | `5e-4 … 2e-3` |
| Damping | `0.02 … 0.08` per step |
| Gravity | `-9.81 m/s²` |
| Max stretch | clamp to 1.1× rest length |
| Wind | seeded 3D value noise, 0.3–1.5 m/s, gust every 2–5 s |
| Particle count | 180–240 per garment (LOD0) |

Constraints:

- **Distance** on structural edges (horizontal + vertical).
- **Bending** on 2-ring-apart pairs, weak, to keep pleats instead of shrink-wrap.
- **Pins**: `aPinWeight` is folded into the inverse mass (`w = 1/m · (1 - pin)`), so pinned vertices never move.
- **Collision**: character approximated by **19 capsules** (one per bone) with radii from proportions; skin the capsules to the animated bones each frame. Cloth particles collide against the nearest 2–3 capsules only.

Determinism:

- Seeded RNG for wind and initial jitter; no `Math.random`.
- Fixed step accumulator; never integrate with wall-clock delta.
- Store `pinWeight`, rest lengths, constraint lists and seed in the exported sidecar.

## 3. Performance budget

Target mid laptop (integrated GPU, 60 fps):

| Item | Cost |
| --- | --- |
| 220 particles × 2 substeps | ~0.25–0.45 ms/frame |
| 19 capsule collision queries (broadphase by bone AABB) | ~0.1 ms |
| Worker transfer (positions only, 220×3 floats) | <0.05 ms |
| Draw calls | 1 per garment (+1 outline) |

If a garment exceeds 300 particles, drop to LOD1 (halve rows/columns) before adding substeps.

## 4. Export

GLB geometry attributes:

- `position`, `normal`, `_outlineNormal`, `uv`, `zone`
- `aPinWeight` (float, 1 = pinned)
- `aRestLength` optional (float, structural rest length)

Sidecar JSON:

```json
{
  "garment": "skirt_noir",
  "solver": "xpbd",
  "dt": 0.0166667,
  "substeps": 2,
  "distanceCompliance": 1e-6,
  "bendCompliance": 1e-3,
  "damping": 0.04,
  "wind": { "seed": 1337, "baseSpeed": 0.8, "gustSeconds": [2, 5] },
  "collision": { "capsules": "canonicalRig", "friction": 0.25 },
  "pins": "aPinWeight"
}
```

At runtime the engine rebuilds constraints from topology + rest lengths; the GLB is the visual mesh, the sidecar is the simulation contract.

## 5. LOD

| LOD | Grid | Particles | Distance |
| --- | --- | --- | --- |
| 0 | 12×8 | ~96 (+ hem) | < 6 m |
| 1 | 8×6 | ~48 | 6–15 m |
| 2 | rigid skinned mesh | 0 | > 15 m |

LOD2 uses the last simulated pose baked to a skinned mesh; no simulation.

## 6. Failure modes to avoid

- Simulating on the render thread with variable `dt` → jitter and non-determinism.
- Colliding against triangle meshes instead of capsules → 10× cost.
- Pinning only by position instead of inverse mass → pinned vertices drift.
- Full 2-sided thickness for capes → doubled particles and self-collision cost.
- Rebuilding rest lengths every frame → cloth "melts" and stretches.
- Not resetting the accumulator after a tab stall → explosion; clamp `dt` to 3 steps.
