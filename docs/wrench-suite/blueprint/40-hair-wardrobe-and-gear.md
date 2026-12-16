# Hair, wardrobe, and equipment

**Current release.** V1 uses an editable fitted top and independent structured skirt. The catalog, simulation, and equipment sections below document broader architecture. [Human-first V1](../../CHARACTER-CREATOR-V1.md)

These systems compile numeric recipes against the same semantic body and rig used by both segmented and continuous generations. Body landmarks, scalp coordinates, bone IDs, collider IDs, and named attachment sockets are stable across render topology. A recipe that cannot resolve an anchor returns an editable diagnostic and keeps the last valid preview. Authored recipes contain no imported mesh or texture references.

## Shared attachment and simulation contracts

```ts
type Anchor =
  | { kind: 'joint'; id: JointId; local: Transform }
  | { kind: 'surface'; region: RegionId; uv: Vec2; normalOffsetM: number };

interface AttachmentBuild {
  meshBatches: MeshBatch[];
  sockets: Socket[];
  colliders: Collider[];
  simulation?: SimRecipe;
  diagnostics: Diagnostic[];
}

interface SimRecipe {
  restPositions: Float32Array;
  inverseMass: Float32Array;
  pins: { particle: number; anchor: Anchor }[];
  constraints: Constraint[];            // Stable order. Structural, seam, bend.
  colliderIds: string[];
  renderBindings: RenderBinding[];
}
```

Each frame evaluates pose and collision proxies before stepping simulation. Keep particle positions in character space and pass root acceleration into that space. Teleports, project changes, and topology changes reset at the new posed rest state. LOD changes keep overlapping guide IDs and initialize new points from interpolated old guides. Pins use the evaluated anchor pose every substep. Rendering interpolates between the last two fixed steps. Use a fixed 60 Hz tick, two substeps for the hero tier, a maximum of four catch-up ticks, and a stable seeded wind field. Start with arrays on the main thread for one character. Move the same solver into a worker only when profiling shows main-thread contention, transferring positions through two alternating buffers. Compare deterministic replay on the same runtime and toleranced replay across platforms. [Small Steps in Physics Simulation](https://diglib.eg.org/bitstream/handle/10.1145/3309486-3340247/02-14-macklin.pdf)

## Hair without authored cards or strand meshes

**Isometric first.** A generated, opaque silhouette cap defines the mass. Its scalloped perimeter comes from an editable hairline and a seeded clump profile. Sculpt the silhouettes of crop, swept crest, and long tail at 48, 96, and 192 px character height before increasing strand density. Short hair uses an object-space, procedurally evaluated anisotropic band on the cap. The long tail has guide simulation from the first release.

**Close-up strand effect.** Store scalp roots in semantic scalp UVs and describe each guide with length, control-point offsets, curl, width, taper, and color ramps. Seed a stable sequence of follower offsets per guide and bind them to parallel-transport frames on the simulated curve. Render followers as oriented analytic splats along projected curve segments. The shader calculates coverage from distance to the segment, tapers it from root to tip, and evaluates anisotropic highlights from the curve tangent. Draw with generated GPU instances and a depth-tested cap behind them. Instances are render primitives with screen coverage and GPU cost. The source has no strand meshes, hand-authored cards, or image textures. The original ribbon design remains available as an optional generated interchange bake. [Three.js ShaderMaterial](https://threejs.org/docs/pages/ShaderMaterial) · [Earlier ribbon proposal](../04-hair.md)

- Hair recipe fields include `id`, `seed`, `hairline`, scalp zones, guide counts, `lengthM`, bend and curl ranges, taper, inner/outer cone spread, palettes, damping, and collider groups. Store cut and comb changes as named guide or scalp-zone edits.
- Use stateless indexed randomness to keep surviving followers stable when changing density. Rebuild guide topology on recipe changes. During simulation update guide controls and frames only.
- Use a cap-only tier below 48 px, a cap plus mostly opaque broad splats from 48–140 px, and fine splats above 140 px on a supported renderer. Add 15% hysteresis and crossfade over 120 ms. Test motion against a checker background, bright rim light, and shoulder occlusion. Use stable sample coverage and a bounded per-clump follower count. If alpha sorting or overdraw misses the frame budget, reduce splat density before changing the outer silhouette.
- Initial hero limits are 16 guides × 6 points, 1,024 visible segment instances, one cap draw plus at most two strand passes, and 0.7 ms p95 GPU for hair on the agreed reference device. Isometric crowds use no per-follower CPU work. Treat these numbers as gates to profile.
- GLSL WebGL2 is the first backend. Keep guide and follower data renderer-agnostic so a later WebGPU compute pass can expand followers without changing recipes. Standard GLB export uses the cap and optional generated bake. Native replay reads the recipe and reevaluates simulation and shading.

## Wardrobe

| Recipe | Geometry and deformation | First fixture |
| --- | --- | --- |
| Fitted | Sample semantic body loops, offset along normals, build thickness at seams, stitch or cap exposed rims. Rigid plates bind to a joint. Flexible fitted sections inherit body weights. | Boots and segmented chest armor |
| Draped | Generate pattern panels in normalized seam coordinates, triangulate with stable diagonals, pair sampled seam IDs, initialize in the posed attachment frame, then solve distance, seam and bending constraints. | Shoulder cape and skirt |
| Layered | Select ordered body/under/outer groups, consume explicit coverage masks, and apply fabric-specific clearance. Recompile coverage on equip changes. Prioritize silhouette boundaries and backface visibility at openings. | Shirt under armor and coat over trousers |

Garment parameters include panel boundary curves, sewing edges, fit ease, thickness, material palette/roughness/bands, pins, coverage regions, and limits on stretch and drape. Begin at ≤180 simulation particles per garment and ≤450 render triangles for flowing pieces. Fit against posed joint capsules and selected pelvis/chest proxies. Resolve penetrating particles along the signed-distance gradient and remove inward normal velocity with bounded tangential friction. Use swept capsule queries when a pin or collider moves farther than half the minimum feature thickness in a tick. Start with one-way outer-layer collision against body and coarse under-layer proxies. Add garment self-collision only after cape and skirt meet cost and penetration gates. Use the Wrench renderer's material zones for seams and trim. [Prior wardrobe exploration](../03-clothing-physics.md)

## Equipment and game-only weapons

Promote the existing digital prop component generators behind a distinct equipment schema version once their declared fields match emitted behavior. Keep loft/sweep, extrude, lathe, and plate recipes in the geometry package. Expose named grips, straps, and mount transforms through the same attachment contract. Convert the existing separate CharacterDojo primitive presets into descriptor fixtures without making old saves depend on the new runtime.

First slice uses three clearly different stylized silhouettes, a rigid one-hand attachment, a two-hand pose target, and one visual LOD. Verify the known extrude cap flag with edge counts and verify finite attributes and consistent winding under reflection and nonuniform transforms. Runtime sockets should follow skeleton transforms and game collision should consume explicit primitive proxies. Authoring and GLB export should emit the same canonical transform; test it with a loaded GLB. In subsequent slices expose numeric pose offsets and per-generation visual scale. [Prototype schema](../../../../LimbMeshGenerator/src/weapons/weaponSchema.ts) · [Prototype kernel](../../../../LimbMeshGenerator/src/weapons/weaponKernel.ts) · [Earlier equipment plan](../02-weapons.md)

## Verification gates

1. **Fit**. Equip each fixture on short, neutral, and broad proportions in both segmented and continuous modes. Required anchors resolve. Skin and scalp follow the same semantic locations after topology and LOD changes.
2. **Motion**. Replay 30 seconds each of idle, turn, sprint, and hard stop with fixed seeds. Reject NaNs, unbounded stretch, diverging guide points, and persistent visible penetration at the reference camera. Log worst normalized constraint error and deepest collision. Target ≤10% fabric stretch and ≤5 mm penetration after two settled frames, with separate reset checks for teleport.
3. **Readability and cost**. Capture neutral and rim-lit shots at 48, 96, and 192 px. Check roots, hem, outline width, occlusion, and LOD crossings. Record p95 sim/GPU time, draw count, and visible pixels by tier in a crowded camera scene. Track the generator budgets separately from rendering overhead.
4. **Portability**. Round-trip the native descriptor, regrow with remote asset URLs disabled, and load the optional baked GLB in an independent viewer. Test a missing anchor and unsupported renderer. Keep the body, accepted edits, and an actionable diagnostic visible.
