# WrenchGameSuite — Procedural Character & Gear System

Living design, audit, and research notes for the suite that generates **all** character and gear geometry from numbers — no textures, no premade assets.

Start with the [Wrench Game Suite blueprint](blueprint/README.md) for the cross-package implementation plan, game UI, character runtime, reference workflows, and release gates.

The [implementation handoff](../WRENCH-SUITE-HANDOFF.md) records the paused working state, verification and continuation order.

## Documents

| Doc | Contents |
| --- | --- |
| [00-audit.md](00-audit.md) | Repository/package audit, verified state, ranked defects, metrics, risks |
| [01-limb-partkit.md](01-limb-partkit.md) | LimbMeshGenerator upgrade: PartKit v1.5 kernel, schema, budgets, per-slot recipes |
| [02-weapons.md](02-weapons.md) | Parametric weapon system: descriptor, core ops, sockets, colliders, attachment, budgets |
| [03-clothing-physics.md](03-clothing-physics.md) | Outer clothing layer, XPBD simulation, collision, determinism, export, performance |
| [04-hair.md](04-hair.md) | Textureless comic hair: geometry, shading, physics, LOD, pitfalls |
| [05-rendering.md](05-rendering.md) | Render/material unification, PS1 snapping, outline normals, dithering |
| [06-roadmap.md](06-roadmap.md) | Ordered milestones, acceptance tests, risk register |
| [research/](research/) | Raw consultation transcripts and prompt archive |

## Art direction: Generation 1

- **Shape language:** PS1 / PSP / NDS era — chunky readable silhouettes, faceted planes, deliberate hard edges, low ring counts.
- **Shading:** modern per-pixel toon bands, rim/fresnel, crack-free inverted-hull outline, optional PS1 vertex snapping and ordered dithering.
- **Budget:** 3.5k–6.5k triangles for a full character (10 body slots + weapon, before hair/cloth).
- **No textures, no premade assets:** every vertex, UV, normal and colour band is generated at runtime or authored as numbers.

## Verified state (2026-12-13)

- `LimbMeshGenerator` typecheck: **pass** (`tsc --noEmit`).
- `LimbMeshGenerator` tests: **18/18 pass** (Vitest 2.1.9).
- `CharacterDojo` typecheck: **pass**.
- `CharacterDojo` tests: **7/7 pass**.
- New PartKit kernel ships welded crease normals, `_outlineNormal`, UVs, `zone`, pole-free caps, sockets, multi-profile morphing, detail interpolation, raw mirrored winding.
- Downstream outline shader now extrudes along `_outlineNormal` (skinned) and auto-skinning preserves baked normals instead of recomputing flat ones.
