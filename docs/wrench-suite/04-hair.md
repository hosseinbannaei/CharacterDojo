# 04 — Comic Hair Without Cards or Textures

Goal: fully simulated, stylized comic-book hair built from numbers, with no hair cards, no albedo textures, and no alpha-tested strands. It must read as hair at silhouette level, shade like ink-and-paint, and stay affordable in a WebGL scene.

## 1. Recommendation

**Primary: ribbon clumps over a jagged base shell.**
**Fallback: nested shells only (no ribbons) for LOD2 / low-end.**

Why not pure strand tubes: at PS1 budgets, dozens of tubes look like wires and cost too much. Why not a single noise-displaced shell: it cannot build the spiky, separated clumps that define comic hair, and physics looks like a wobbling helmet. Ribbons give distinct clumps, a strong silhouette, cheap triangles, and an obvious direction for anisotropic highlights. The base shell hides the scalp and gives volume between clumps.

## 2. Geometry

### Base shell

- Low-poly skull cap: 8–10 columns × 5 rows, scaled 1.04× the head, cut off at the hairline.
- Displace vertices with seeded value noise (±4–8 mm) and pull the fringe row into 3–5 triangular points.
- 120–220 tris.

### Ribbon clumps

- Each clump is a **ribbon**: a 2–3 segment strip, 2 vertices wide at the root widening to 2–3 at the tip, with a 4–6 mm midrib offset for volume.
- 8–16 clumps for LOD0; 4–6 for LOD1.
- Clumps are generated from a **guide curve** (3–4 points) with seeded width, length, bend, twist and tip taper.
- The tip is a wedge (2 triangles), never a flat cut.
- 40–90 tris per clump → 600–1100 tris total for LOD0.

Total hair budget: 800–1300 tris (LOD0), 350–600 (LOD1), 120–250 (LOD2).

### Attributes

| Attribute | Purpose |
| --- | --- |
| `position`, `normal`, `_outlineNormal`, `uv` | standard PartKit contract |
| `zone` | 0 base, 1 clump, 2 accent streak |
| `aClump` (float) | clump id / random 0..1 for colour jitter |
| `aRootDist` (float 0..1) | root→tip gradient and AO |
| `aGuide` (float) | index of the driving guide strand (skinning) |
| `aPinWeight` (float) | 1 at scalp, 0 at tip |

No textures, no alpha. Silhouette comes from actual triangles.

## 3. Shading recipe (textureless comic)

Per-pixel in the hair material:

1. **Base toon ramp** — 3–4 hard bands from `dot(N, L)`, slightly cool in shadow.
2. **Anisotropic highlight strip** — compute tangent `T` along the clump; `H = normalize(L + V)`. Use `pow(1 - |dot(T, H)|, k)` with `k ≈ 24–48` to get a thin band that slides along the ribbon. Step it with `smoothstep` so it reads as an ink highlight, not plastic.
3. **Rim light** — `pow(1 - dot(N, V), 2.5)`, boosted at grazing angles, tinted by the key light.
4. **Root AO** — multiply by `mix(0.55, 1.0, aRootDist)`; roots sit in shadow.
5. **Tip gradient** — blend base colour toward a lighter/darker tip using `aRootDist`, optionally two-tone for frosted/aged hair.
6. **Clump jitter** — shift hue/value by `(aClump - 0.5) * 0.08`; adjacent clumps separate visually.
7. **Dither** — optional 4×4 Bayer offset on the band thresholds to avoid banding on large ribbons.

Palette is uniform-driven (`uRootColor`, `uTipColor`, `uHighlight`, `uShadow`), so no textures and instant variants.

## 4. Physics

### Guides

- 8–12 guide strands, each a Verlet chain of 3–4 points from scalp to tip.
- Pinned root; gravity + seeded wind (same noise field as cloth).
- Distance constraints only (no bending on guides); damping 0.05.
- Collision against head/shoulder capsules (3–5 capsules), not the full rig.

### Skinning

- Each clump vertex is bound to the nearest guide segment and the head bone with a fixed blend (root: 80% head, tip: 80% guide).
- Guides are simulated in world space, then converted back to the head's local space; clump vertices follow by segment interpolation.
- Update only the clump vertex buffer, not the base shell (base shell is rigidly skinned to the head).

### Cost and determinism

- 12 guides × 4 points × 2 substeps ≈ 0.05–0.1 ms.
- Fixed `1/60` step, seeded wind, no `Math.random`.
- Simulate at half rate (30 Hz) for distant LOD1; LOD2 uses a baked pose.

## 5. Pitfalls

1. Ribbons flat-shaded with the body crease angle → they lose the strip highlight; use a lower crease angle (20–25°) for clumps.
2. Simulating every vertex instead of guides → cost explodes and ribbons tear.
3. Pinning the root to the scalp *and* skinning to the head → double transform; pick one.
4. Outline extrusion along ribbon face normals → ribbon edges crack; use `_outlineNormal` from the shared kernel.
5. Clumps rooted at the same point → visible "tulip" bundle; jitter roots across the scalp using a blue-noise-like seed.
6. Alpha-tested tips → shimmer and overdraw; use real tapered triangles.
7. No tip taper → hair looks like paper strips; taper to 15–25% width.
8. Over-bending guides → self-intersection; clamp bend to 35–45° per segment.

## 6. LOD

| LOD | Base shell | Clumps | Guides | Sim |
| --- | --- | --- | --- | --- |
| 0 | 200 tris | 12–16 ribbons | 12 × 4 | 60 Hz |
| 1 | 120 tris | 6 ribbons | 6 × 3 | 30 Hz |
| 2 | baked shell | 0 | 0 | none |

## 7. Implementation order

1. `hairSchema.ts`: clump count, length, width, bend, taper, palette, seed.
2. Guide curve generator + ribbon builder on top of the PartKit RMF tube/ribbon helper.
3. Base shell generator from the head ring (reuse the loft sampler).
4. Hair shader (toon + anisotropic strip + root AO + tip gradient).
5. Verlet guide simulation + clump skinning.
6. LOD and baked-pose export.
