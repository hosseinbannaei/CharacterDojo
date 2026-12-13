# 01 — Limb / PartKit

Status: **v1.5 kernel implemented**. This doc records the contract, the algorithms, per-slot recipes, budgets and the remaining v2 work.

## 1. Representation decision

Use **multi-profile ring lofts** as the primary representation, not SDF or sculpting:

- PS1 readability comes from controlled ring counts and deliberate hard edges; lofts give exact control.
- Every ring exports as clean triangles, no marching cubes, no remeshing.
- Multi-profile morphing solves the "one section cannot be shoulder and bicep" problem without a second topology system.
- RMF-swept tubes cover fingers, tails, hafts and curved horns using the same triangle kernel.

SDF stays a possible *authoring* front-end (sample a silhouette into rings), never the runtime representation.

## 2. Kernel contract

Input: `PartBlueprintV1`. Output: `BuiltPartResult`.

```ts
interface BuiltPartResult {
  group: THREE.Group;                         // per layer × per zone meshes
  primaryGeometry: THREE.BufferGeometry;      // merged convenience geometry
  secondaryGeometry: THREE.BufferGeometry | null;
  accentGeometry: THREE.BufferGeometry | null;
  layerPivots: Partial<Record<PartLayerId, [number, number, number]>>;
  stats: { vertices: number; triangles: number; chunkCount: number };
}
```

Every geometry is **non-indexed** with `position`, `normal`, `_outlineNormal`, `uv`, `zone`.

### 2.1 Ring loft

```
sort rings by t
for each adjacent pair (bot, top):
  for each perimeter segment s:
    emit (b0, t1, b1) and (b0, t0, t1)   // verified CCW(x,z) outward
    u = s/n .. (s+1)/n, v = bot.t .. top.t
cap ends with inset+zigzag (or socket on the proximal end)
```

Winding is independent of Y direction because rings are always CCW in `(x, z)`.

### 2.2 Pole-free caps

For an N-gon rim (N even, 6–14):

1. Inset ring at 55% toward the centroid, pushed `0.6·height` along the cap normal.
2. Rim→inset band: `2N` triangles.
3. Zigzag closure of the inset ring: `N-2` triangles, max valence 4, no centre pole.
4. Total `3N-2` (22 tris for N=8). Rim and cap triangles are marked `hard` so the silhouette stays crisp.

Zigzag closure:

```
lo = 0; hi = n-1;
while (lo + 1 < hi) {
  tri(lo, lo+1, hi); lo++;
  if (lo + 1 < hi) { tri(lo, hi-1, hi); hi--; }
}
```

### 2.3 Recessed socket

`capStyle.socket` replaces the proximal lid with an inward skirt:

- inner ring = rim scaled 84% toward the centroid, pushed inward by `0.3·radius`;
- wall triangles oriented **toward the axis** (cavity is outside the solid);
- floor capped with the same inset+zigzag builder, facing outward along the cap axis.

This keeps shoulders/hips watertight under hard rotation without a visible flat lid.

### 2.4 Crease normals + outline normals

The kernel welds corners by quantised position (`0.1 mm` grid) and stores each incident triangle with its **interior corner angle**.

- `normal`: sum of incident face normals whose angle to the face is within `shading.creaseAngle`, weight = `angle · area`. `hard` triangles use the face normal.
- `_outlineNormal`: sum of **all** incident face normals, weight = `angle · area`, normalised. Independent of crease and `hard`, so opposing flat-shaded corners extrude identically and outlines never crack.

`flatShading = true` compiles with `creaseAngle = 0` (faceted normals) while still emitting welded outline normals. `flatShading = false` uses `shading.creaseAngle` (default 40°).

### 2.5 Multi-profile morphing

`crossSection.profiles` accepts up to 4 extra polygons. At build time:

1. Ensure CCW.
2. Resample every profile to a common **even** count `N = clamp(max(points) + parity, 6, 14)` by equal arc length.
3. Rotate each extra profile to minimise squared distance against profile 0 (landmark alignment).
4. Each ring samples a (possibly fractional) `profileIndex` and blends adjacent profiles linearly.

Symmetric profiles stay paired because resampling starts at the same authored vertex and uses equal arc length.

### 2.6 Detail interpolation

`detail: 0..2` inserts 1–2 linearly interpolated rings between every authored pair before lofting. This raises silhouette quality without new authored rings. Volumes remain positive; covered by a test.

### 2.7 RMF tube sweep

Used for fingers, thumbs, claws and later hafts/tails:

```
T0 = normalize(P1 - P0)
ref = |T.y| > 0.92 ? X : Y
R0 = normalize(cross(ref, T0))
for each i:
  Ti = normalize(P[i+1] - P[i-1])
  Ri = normalize(Ri-1 - Ti * dot(Ri-1, Ti))   // parallel transport
  Bi = cross(Ti, Ri)
```

Twist accumulations can be added around `Ti`; caps use the same inset+zigzag builder.

### 2.8 Mirroring

`shading.mirrorX` mirrors **raw triangles** before compilation: negate X, swap B/C, swap UV B/C. Every corner is a defensive copy, so shared cap/tube points cannot be mutated twice. `mirrorGeometryX(geometry)` remains available for already-built geometry and now also mirrors `normal` and `_outlineNormal` and permutes every attribute.

## 3. Schema additions (v1.5, backwards compatible)

```ts
ProfileRingSchema += {
  profileIndex: number;        // 0..3, fractional blends
}

PartBlueprintV1Schema += {
  crossSection.profiles?: Vec2[][];   // 2..4 extra sections
  capStyle.socket: boolean;           // recessed proximal skirt
  shading.creaseAngle: 0..180;        // used when flatShading = false
  detail: 0|1|2;                      // interpolated rings
}
```

v1 JSON remains valid: all new fields have defaults. `importPartJson` parses old files unchanged.

## 4. Generation-1 budgets (verified by tests)

| Slot | Current budget | Notes |
| --- | --- | --- |
| Upper arm | 600 | 8-gon, 4–6 rings, deltoid loop |
| Forearm | 600 | bracer lip hard edges |
| Hand | 900 | palm + 4 fingers + thumb, RMF |
| Upper leg | 700 | hip flare, quad bulge, knee taper |
| Lower leg | 700 | calf offset, boot cuff |
| Foot/boot | 900 | shoe + sole + heel + collar |
| Torso | 1100 | 8-gon, chest/waist S-curve |
| Pelvis | 900 | skirt flare or armored tassets |
| Neck | 400 | 6-gon, soft |
| Head | 1100 | jaw/brow/crown, hard jawline |

Full character target: 5.5k–6.5k tris at default presets including caps; LOD1 should land near 55–65% of that.

## 5. Per-slot anatomy cheat-sheet (from Gemini consult)

Default even `N = 8`. Taper is proximal / distal diameter.

| Slot | Rings | Taper | Key offsets | Hard edges / loops | Tris |
| --- | --- | --- | --- | --- | --- |
| Upper arm | 5 | 1.20 / 0.85 | deltoid +X at t=0.15 | deltoid cuff, elbow 3-ring | 220–350 |
| Forearm | 4 | 1.15 / 0.65 | forearm +Z at t=0.25 | bracer lip, wrist rim | 180–300 |
| Hand | 3 + tubes | 0.80 / 1.05 | palm Z=0.55·X, curl 20° | knuckle ridge, cuff | 280–450 |
| Thigh | 5 | 1.25 / 0.75 | quad +Z at t=0.25 | hem/armor lip, knee 3-ring | 240–380 |
| Calf | 5 | 1.15 / 0.55 | calf −Z at t=0.25 | shin crest, boot collar | 220–360 |
| Foot/boot | 7 | 0.70 / 1.10 | L-spine, toe spring +0.02 m | sole rim, ankle cuff | 320–500 |
| Torso | 6 | 1.30 / 0.75 | chest +Z, spine −Z S-curve | clavicle, pecs, belt | 500–850 |
| Pelvis | 4 | 1.05 / 0.70 | brief taper at groin | belt rim, hip plates | 250–400 |
| Neck | 3 | 1.00 / 0.85 | forward tilt +Z 10° | none (soft 50°) | 120–200 |
| Head | 7 | 0.85 / 0.60 | jaw wedge t=0.2, cranium −Z | jawline, brow ridge | 450–750 |

### Archetypes

| Archetype | Changes |
| --- | --- |
| Heroic | torso X ×1.15, deltoid ×1.20, waist ×0.85, crease 35° (~4.8k) |
| Bulky / mech | chamfered 8-gon, radius ×1.25, joint step lips, crease 22° (~5.9k) |
| Lanky / rogue | length ×1.12, radius ×0.82, 6-gon limbs, crease 42° (~3.8k) |

## 6. Skinning compatibility

- Geometry stays non-indexed; `autoSkinner` clones and (if indexed) explodes.
- The skinner now:
  - permutes **all** attributes when mirroring (position, normal, `_outlineNormal`, uv, zone);
  - transforms baked `normal` and `_outlineNormal` with the inverse-transpose of the rest-remap matrix;
  - only recomputes normals for legacy geometry without `_outlineNormal`.
- Mitigations for capsule collapse (planned v1.6):
  - 3-ring bend clusters at elbow/knee (`t ± 0.04`);
  - `_boneHint` / `_rigidBone` attributes so armor shells bind 100% to their bone;
  - 1-ring flared socket skirt extending 2.5 cm past the joint pivot.

## 7. Remaining v2 work

1. Full 3D spline loft (parallel-transport rings along an authored spine) for curved parts.
2. `_ao` cavity attribute (sockets, lips, inner bend) for textureless AO.
3. Level-of-detail compiler: decimate by ring/side removal, keep caps watertight.
4. Sockets/colliders metadata in the part descriptor (`socket_<slot>` transforms, capsule radii).
5. Blueprint v2: `styleGen` + `generators[]` + `modifiers[]` with v1 migration.
6. Merge-on-export option: one geometry per material zone across all layers, keeping per-layer meshes only in the studio.

## 8. Acceptance tests (current)

- All 10 slots build closed, outward volumes.
- Caps produce positive volume for `closed` and `tapered`.
- Socket variants keep positive volume.
- Multi-profile/fractional indices build finite geometry.
- Detail 2 produces >1.5× triangles of detail 0.
- `_outlineNormal` is unit length and **identical** across shared positions.
- All normals unit length, UVs within [0,1], no NaNs.
- Mirror preserves positive volume and unit normals.
- All presets stay inside per-slot triangle budgets.
- OBJ/JSON round-trip unchanged.
