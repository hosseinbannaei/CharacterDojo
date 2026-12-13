# 00 — Suite Audit

Date: 2026-12-13. Scope: `WrenchGameSuite` workspace. Read-only audit of all packages plus a verification pass after the PartKit changes landed.

## 1. Repository map

| Package | Role | State |
| --- | --- | --- |
| `LimbMeshGenerator` | Parametric body-part generator + embeddable studio | v0.1 surface, kernel upgraded to PartKit v1.5 in this pass |
| `CharacterDojo` | Character assembler, 19-bone rig, capsule skinning, toon/outline materials, procedural weapons | Working; large single-store app, crude weapon primitives |
| `WrenchGUI` | Game-native React UI kit | Working; declaration build now emitted into `dist/` |
| `DynamicFaceEngine` | Placeholder | Only a `.git` folder; no source. Face logic currently lives in `CharacterDojo/src/engine/face/svgFaceMask.ts` |
| `tools/bridge-ask.mjs` | Long-timeout HTTP client for the local AIConsultant bridge | Added this pass; writes transcripts to `docs/research/raw/` |
| `docs/` | This documentation set | Added this pass |

There is **no git repository at the suite root**. Treat the workspace as a multi-package umbrella; each package has its own config.

## 2. Build / test health

| Check | Command | Result |
| --- | --- | --- |
| Limb typecheck | `tsc --noEmit -p LimbMeshGenerator/tsconfig.json` | Pass |
| Limb tests | `vitest run` (LimbMeshGenerator) | 18/18 pass |
| Dojo typecheck | `tsc --noEmit -p CharacterDojo/tsconfig.json` | Pass |
| Dojo tests | `vitest run` (CharacterDojo) | 7/7 pass |
| WrenchGUI declarations | `tsc -p WrenchGUI/tsconfig.lib.json` | Pass (emits `dist/index.d.ts`) |

Environment note: copied `node_modules` junctions pointed at the pre-move location `D:\Work\Projects\Wrench\LimbMeshGenerator\node_modules\.pnpm` which no longer exists. They were re-pointed at the sibling `CharacterDojo` install (same lockfile versions) and `WrenchGUI` was declaration-built. This is a local repair, not a source change; a clean `pnpm install` will recreate them normally.

## 3. LimbMeshGenerator audit

### What was right

- Clean zod-first blueprint (`PartBlueprintV1Schema`) with canonical rig slot specs.
- Deterministic triangle output, per-zone material split, pivot-preserving layer transforms.
- Strong test coverage for volume closure, slot coverage, shatter, overlay, mirroring, OBJ/JSON round-trip.
- Studio/preview separated from core; GLB/OBJ exporters.

### What was defective (ranked by visual impact)

1. **Non-welded triangle soup** — smooth/crease normals impossible; inverted-hull outlines cracked on every flat-shaded part. **Fixed** in PartKit kernel.
2. **Fan caps** — n-valent centre pole, pinched shading, degenerate UVs. **Fixed** with inset ring + zigzag closure (`3N-2` tris, no pole).
3. **Single cross-section per part** — shoulder cannot morph from square-ish trapezius to oval bicep. **Fixed** with `crossSection.profiles` + fractional `profileIndex`.
4. **No UVs** — procedural bands/gradients impossible, GLB consumers got nothing. **Fixed** (u around arc-length, v root-to-tip, cap radial UVs).
5. **No outline normals** — outline extrusion followed faceted normals. **Fixed** (`_outlineNormal`, angle-weighted all-incidence weld).
6. **Linear Y-only loft** — no twisting spine, sheared long parts. **Partially fixed** (RMF tube sweep exists for fingers; full 3D spine loft is the next kernel step).
7. **Blocky boot / disconnected fingers** — improved caps and RMF fingers; hand/foot topology still the weakest area.
8. **Per-zone/per-layer draw calls** — acceptable at 3-5 meshes/part, but not merged. Export merge strategy documented; runtime merge is a later step.
9. **No LOD/socket/collider metadata** — sockets exist in the rig but not in exported geometry. Weapons layer will own this metadata.
10. **Skinning ignores baked normals** — `autoSkinner` recomputed flat normals over proportioned positions. **Fixed** to transform baked normals with the inverse-transpose matrix and to permute all attributes when mirroring.

### Current output contract

Non-indexed `BufferGeometry`, one geometry per material zone per layer, plus merged per-zone convenience geometries.

Attributes:

| Attribute | Type | Meaning |
| --- | --- | --- |
| `position` | vec3 | object space |
| `normal` | vec3 | per-corner crease normal (flat when `flatShading`, smooth otherwise) |
| `_outlineNormal` | vec3 | welded, all-angle normal for inverted hull |
| `uv` | vec2 | u = perimeter, v = root→tip |
| `zone` | float | 0 primary, 1 secondary, 2 accent |

## 4. CharacterDojo audit

### Strengths

- Canonical 19-bone rig with mirrored slots, sockets and proportioned rest pose.
- Capsule-distance auto-skinner with proportion-aware thickness remap.
- Custom toon shader with per-zone materials, rim, PS1 snap.
- Inverted-hull outline, silhouette mode, GLB cache.
- Face mask system and store already exist.

### Defects

1. Outline extruded along geometric `normal` → cracks on every generated part. **Fixed** (`_outlineNormal`).
2. `flatShading` path called `toNonIndexed().computeVertexNormals()` on already-baked geometry → destroyed crease normals. **Fixed** (skip when `_outlineNormal` present).
3. Auto-skinner recomputed flat normals after remapping positions. **Fixed** (normal matrix transform).
4. Procedural weapons are primitive boxes/cylinders in `proceduralWeapons.ts`; no sockets/colliders/LOD. Replace with the PartKit weapons module.
5. Store is large and mixes project state, material config, rig state and UI; future refactor recommended but not blocking.
6. Draw calls: each slot has main + outline; 10 slots + face + weapon + hair/cloth will exceed 30 calls unless merged by material at export time.

## 5. Cross-cutting risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Non-indexed memory | ~3× vertex memory vs indexed | Accept for GLB/skinning compatibility; optionally ship indexed source and explode at export |
| Custom GLB attributes | `_outlineNormal` round-trips as `__outlinenormal` | Rename on load (`glbLoaderCache.normalizeCustomAttributes`) |
| Skinning normals | Wrong normals after rest remap | Inverse-transpose transform (implemented) |
| Determinism | Generated assets differ across runs | Seeded RNG for shatter/jitter/hair/cloth; no `Math.random` in generators |
| Draw calls | 30-60 meshes per character | Merge per material zone in a final assembly step |
| DynamicFaceEngine empty | Confusing package | Either implement or document it as deprecated; face lives in Dojo |

## 6. Highest-ROI remaining work

1. Full 3D spine loft (curved torso, tails, horns, boots) on top of the RMF sweeper.
2. Parametric weapons module (descriptor + builders + presets + tests) and Dojo integration.
3. Shared render-core (preview == runtime) with dithering, AO attribute, PS1 snap.
4. Cloth shell generation + XPBD worker.
5. Hair clump ribbons + guide-chain physics.
6. LOD generation + final per-material merge + collider cooking.
