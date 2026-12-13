# 06 — Roadmap

Ordered by visual payoff per unit effort. Each milestone ends with a verifiable acceptance gate.

## Milestone 0 — Kernel truth (done)

- PartKit v1.5: welded crease normals, `_outlineNormal`, UVs, zone, pole-free caps, sockets, multi-profile, detail, mirror.
- Downstream outline uses `_outlineNormal`; auto-skinning preserves baked normals.

**Gate:** typecheck pass; 18/18 Limb tests; 7/7 Dojo tests; outline normals identical on shared positions; all slots within budget.

## Milestone 1 — Weapon generator core (next, highest payoff)

1. `weaponSchema.ts`, `weaponKernel.ts`, `weaponPresets.ts`.
2. Sweep, extrude, lathe, plate; merge per zone; sockets; colliders.
3. Presets: dagger, arming sword, greatsword, axe, mace, spear, staff, bow, rifle, shield.

**Gate:** every preset has positive signed volume per closed component; ≤ 650 tris for swords/axes, ≤ 900 for polearms/rifles; sockets exist at authored transforms; GLB round-trip.

## Milestone 2 — Dojo integration

- Replace `proceduralWeapons.ts` primitives with the new builder.
- Attach `grip.R`; two-hand IK for `grip.L`.
- Collider sidecar; weapon LOD selection.

**Gate:** switch every weapon preset in the viewport without manual fixes; no console errors; draw calls ≤ 2 per weapon.

## Milestone 3 — Shared render-core

- One parameter object for palette, rim, toon bands, PS1 snap, dither, outline width.
- Preview and runtime identical.
- Runtime merge per material zone.

**Gate:** screenshot diff between preview and runtime under the same lighting < 2% mean pixel error; ≤ 12 draw calls per character.

## Milestone 4 — Fitted clothing

- Offset-shell bracers/greaves/cuirass/tassets.
- Thickness, hem fold, rigid/skinned binding.
- `aPinWeight` export for future sim.

**Gate:** 180–400 tris per piece; no z-fighting; positive volume; outfit swaps update in < 50 ms.

## Milestone 5 — Flowing cloth + XPBD

- Quad panels, constraints, pins, capsules, wind, worker.
- Determinism sidecar.

**Gate:** 220 particles < 0.5 ms/frame on mid hardware; same seed produces identical vertex positions across runs; no explosion after tab stall.

## Milestone 6 — Comic hair

- Base shell + ribbon clumps, guide-chain Verlet, hair shader.
- LOD0/1/2.

**Gate:** 800–1300 tris LOD0; silhouette reads at thumbnail size; no cracks; guides stable at 60 fps.

## Milestone 7 — Part v1.6 quality pass

- 3-ring bend clusters at elbows/knees.
- Full 3D spine loft for curved parts.
- `_ao` attribute and cavity darkening.
- `_boneHint` / `_rigidBone` for armor.

**Gate:** shoulder/hip sockets never expose holes at 120° rotation; elbow collapse < 8% volume loss; skin weights stay within owning chain.

## Milestone 8 — LOD + export pipeline

- LOD compiler (ring/side reduction, watertight caps).
- Per-material merge.
- Collider cooking + JSON sidecars.
- GLB attribute normalization.

**Gate:** LOD1 ≤ 65% tris, LOD2 ≤ 35%; silhouette preserved; GLB loads with `_outlineNormal` and `zone` intact.

## Milestone 9 — Studio & presets polish

- Preset browser with thumbnails (generated from the actual mesh).
- Sliders for every numeric recipe.
- Save/load `.part.json` v1 and v2.

**Gate:** a new user can produce a full character + weapon + one garment in < 10 minutes without reading docs.

## Risk register

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Long cloud consults time out | High | Medium | Use `tools/bridge-ask.mjs` with 900 s timeout; split prompts; save transcripts |
| Custom GLB attributes renamed | High | Medium | Normalize on load |
| Non-indexed memory | Medium | Medium | Accept; merge and LOD aggressively |
| Draw-call explosion | High | High | Merge per material zone |
| Cloth/hair non-determinism | Medium | High | Seeded RNG, fixed dt, sidecars |
| Skin normals wrong after remap | Medium | High | Inverse-transpose transform (done) |
| Weapon booleans temptation | Medium | Medium | Inlay + bridge only |
| Scope creep in Dojo store | High | Medium | Keep generator packages pure; app state separate |

## Weekly shape (suggested)

- Week 1: weapon core + presets.
- Week 2: Dojo integration + collider metadata.
- Week 3: render-core + dither + merge.
- Week 4: fitted clothing.
- Week 5: XPBD cloth.
- Week 6: hair geometry + shader.
- Week 7: hair physics + LOD.
- Week 8: Part v1.6 + export pipeline + polish.
