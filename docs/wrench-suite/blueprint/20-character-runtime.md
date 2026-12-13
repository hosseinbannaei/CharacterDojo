# 20 — Character Runtime Blueprint

Status: design contract. This is the character-level numeric representation and compiler plan. It composes the existing `LimbMeshGenerator` PartKit and CharacterDojo rig/runtime; it does not define reference-image fitting, clothing, or hair.

## 1. Direction and delivery order

The character is a deterministic document of numbers, not a collection of opaque meshes. A compiler turns that document into an editable scene, a posed runtime character, and portable exports. All geometry needed for a character must be reproducible from the saved document, generator version, and seed.

Build in this order:

1. **Generation 1: isometric, stylized silhouette.** Strong head/torso/limb proportions, clear equipment read, deliberate facets, hard shadow shapes, face elements that remain legible at game-camera distance. Keep a single canonical game skeleton and support generated ring-loft body parts plus rigid equipment.
2. **Generation 1.5: authored local detail.** Add profile landmarks, panel geometry, cavity/AO values, per-zone palettes, and optional face animation while preserving the same numeric document and rig.
3. **Generation 2: smooth stylized to semi-realistic.** Raise profile/ring and cross-section resolution, use smooth crease normals and deformation-aware topology, improve weight fields, and support richer face shapes. This is a quality tier of the same IR and compiler, not a separate asset format.

For an isometric game, validate assets at the intended camera, projected character height, and motion. A face or small panel that only reads in a close orbit view does not count as useful game detail.

## 2. Canonical character IR

Use a versioned, unit-explicit JSON document. Coordinates are meters, right-handed, Y-up; `+Z` is the character's forward direction; neutral facing is `+Z`. Angles are radians internally. IDs are stable strings. Randomness comes from a document-level integer seed and a named deterministic stream per generator. No runtime output depends on wall clock or unseeded random values.

Illustrative TypeScript contract (Zod schema in implementation):

```ts
type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Quat = [number, number, number, number]; // x,y,z,w
type BoneId = string;

interface CharacterDocumentV1 {
  format: 'wrench.character';
  version: 1;
  units: 'meters';
  axes: { up: '+Y'; forward: '+Z'; handedness: 'right' };
  id: string;
  seed: number;                 // uint32
  generator: { id: string; version: string };
  rig: RigDocument;
  body: BodyDocument;
  face: FaceDocument;
  appearance: AppearanceDocument;
  lod: LodPolicy;
  metadata: { name: string; tags: string[] };
  extensions?: Record<string, unknown>;
}

interface RigDocument {
  definition: 'wrench_humanoid_19_v1';
  restPose: 'apose_v1';
  proportions: Record<string, number>; // named, bounded, unitless ratios
  boneOverrides?: Array<{ bone: BoneId; translation?: Vec3; rotation?: Quat }>;
  attachments: Array<{ id: string; bone: BoneId; translation: Vec3; rotation: Quat; scale: Vec3 }>;
}

interface BodyDocument {
  mode: 'segmented' | 'continuous';
  styleTier: 'iso_stylized' | 'smooth_stylized' | 'semi_realistic';
  generators: BodyGenerator[];
  modifiers: NumericModifier[];
  materialZones: MaterialZone[];
}

interface BodyGenerator {
  id: string;
  kind: 'profile_loft' | 'swept_tube' | 'ellipsoid' | 'panel' | 'rigid_primitive';
  slot: string;
  side: 'L' | 'R' | 'C';
  bind: { mode: 'rigid' | 'weighted'; bone?: BoneId; weights?: WeightField };
  frame: { origin: Vec3; rotation: Quat };
  parameters: GeneratorParameters;   // Discriminated on kind in the validated schema.
  zone: string;
  seedOffset: number;
}

interface WeightField {
  mode: 'capsule_blend' | 'chain_distance' | 'explicit';
  bones: BoneId[];
  radius: number;
  blendWidth: number;
  jointBands?: Array<{ center: number; width: number; smoothness: number }>;
}

interface NumericModifier {
  id: string; stage: 'shape' | 'surface' | 'material';
  targetIds: string[]; kind: string; params: Record<string, number | string | number[]>;
}

interface MaterialZone {
  id: string; paletteIndex: 0 | 1 | 2; roughness: number; metalness: number;
  emissiveRgb?: Vec3; emissiveStrength?: number;
}

interface AppearanceDocument {
  palette: [Vec3, Vec3, Vec3];        // Linear RGB, components in [0, 1].
  toon: { bandThresholds: number[]; shadeScales: number[]; rimStrength: number };
  outline: { widthPxAtReferenceHeight: number; color: Vec3 };
  attachments: { hair?: HairRecipe; garments: GarmentRecipe[]; equipment: EquipmentRecipe[] };
}

interface LodPolicy {
  referenceHeightPx: number;
  tiers: Array<{ minHeightPx: number; maxBodyTriangles: number; maxFaceTriangles: number }>;
  hysteresis: number;                 // Fractional change from the current boundary.
}
```

This is the canonical persisted representation, not the Three.js scene graph. Every field affecting output belongs in the document or is a versioned compiler default. Unknown fields should be rejected for the active major version and preserved in `extensions` only when namespaced. Numeric bounds and array maxima are schema constraints, not just UI limits. Canonicalize key ordering and float serialization before hashing/cache keys.

### 2.1 Numeric body recipe

The initial `profile_loft` recipe compiles into PartKit-compatible authored rings and cross sections. Use numbers only: `height`, `center: [x,z]`, cross-section profile index, side count, rotation/twist, and flags for hard crease/socket/cap. The default is 8 sides and 4–7 rings for Generation 1. Generation 2 may use 12–24 sides and 8–20 rings where silhouette warrants it. Keep seam landmarks (front, back, left, right) stable when resampling profile polygons; align corresponding landmarks before interpolation.

The validated generator has a discriminated union keyed by kind. For the loft, each ring is `[t, centerX, centerZ, radiusX, radiusZ, profileIndex]` with offsets and radii in meters. Require finite positive radii, sorted normalized `t` values, and fractional profile indices between zero and the last supplied profile. The canonical loft accepts 2–24 rings and 1–5 profiles. Validate the narrower limits before adapting to legacy PartKit. Add each other kind with its kernel and validators and return an unsupported-kind diagnostic until it can compile. Legacy external parts live in a versioned extension read by the compatibility loader.

Example torso generator:

```json
{
  "id":"body.torso", "kind":"profile_loft", "slot":"torso", "side":"C",
  "bind":{"mode":"weighted","weights":{"mode":"chain_distance","bones":["hips","spine","chest"],"radius":0.23,"blendWidth":0.08}},
  "frame":{"origin":[0,0.96,0],"rotation":[0,0,0,1]},
  "parameters":{"rings":[[0.00,0,0,0.15,0.10,0],[0.20,0,0,0.17,0.11,0],[0.62,0,0,0.20,0.12,1],[0.88,0,0,0.14,0.10,1],[1.00,0,0,0.11,0.08,0]],"profiles":[[[0.0,-0.8],[0.7,-0.6],[1.0,0],[0.7,0.6],[0,0.8],[-0.7,0.6],[-1,0],[-0.7,-0.6]],[[0,-1],[0.72,-0.7],[1,0],[0.72,0.7],[0,1],[-0.72,0.7],[-1,0],[-0.72,-0.7]]],"cap":"socket","creaseAngleDeg":35},
  "zone":"body.primary", "seedOffset":101
}
```

For an isometric silhouette, use proportion presets and numeric controls that materially affect the silhouette: total height, head-to-body ratio, shoulder/hip width, torso length, arm/leg length, limb thickness, hand/foot scale, stance width, and asymmetric focal exaggeration. Prefer a compact named parameter set with validated ranges over dozens of arbitrary offsets. Save resolved generator parameters so regenerated outputs do not shift when future preset defaults change.

## 3. Rig contract and binding

Generation 1 keeps CharacterDojo's 19 deform bones (plus scene root) as `wrench_humanoid_19_v1`; bone names and parentage are immutable within this ID. Rest positions and socket locations are part of the rig definition, versioned separately from project data. Ratio controls alter bone offsets consistently before inverse bind matrices are computed. Validate the resulting hierarchy for finite transforms, minimum segment lengths, and no mirrored/negative scale.

Use two binding modes:

- **Rigid attachment:** head armor, hands, feet, face elements, and small hard forms bind 100% to one bone or named socket. Transform is stored relative to the attachment frame.
- **Weighted body:** torso and bending limbs receive normalized weights across no more than four bones per vertex. Compute weights from distance to bone capsules/segments, then apply a smoothstep transition within `blendWidth`; normalize with stable bone-ID tie breaks. Preserve an explicit `rigidBone` hint for armor/cuffs and hard boundaries. Position, normal, and outline normal must use the same skinning transform; normals use inverse-transpose / appropriate skin normal matrix.

Generation 1 body mesh defaults to skinned ring lofts with 3-ring bend clusters near elbows and knees, and overlap cuffs/socket skirts so rotations never reveal open gaps. Use the canonical A-pose for preview and export bind pose. Continuous mode must not mean one unweighted static object: it is a continuous surface with the same bone weights and bind contract.

## 4. Segmented and continuous compilation

`mode` selects surface construction and editing semantics while keeping the same `BodyGenerator[]`, rig and materials.

### Segmented mode (first ship)

Compile each anatomical region independently: torso, pelvis, head/neck, upper/lower arms, hands, upper/lower legs, feet. Each generator owns a local frame, its rings and binding rule. Fit pieces to canonical bone/socket frames and use overlapping joint skirts. Faces and rigid accents remain separate scene nodes. This is the reliable modular authoring and export path; body components can be individually regenerated and swapped.

### Continuous mode (second stage)

Compile connected regions as a coordinated set of loft fields. Create shared boundary rings at shoulder, hip, neck, elbow and knee; match vertex count, phase, position, and tangent across each seam, then stitch with a bridge band. A joint can be a small multi-profile transition patch. Do not boolean-union/marching-cubes these parts in the first implementation. Emit continuous appearance with predictable topology and skin weights. If a seam cannot satisfy correspondence or positive-volume checks, stop with an actionable diagnostic and offer segmented fallback; do not silently create a hole.

Scope the first connected compiler to the humanoid rig. At elbows and knees emit a common indexed ring once, then sample a matched band on both sides. At shoulders and hips reserve fixed holes in the torso/pelvis control cage, with front/back edge IDs and matching arm/leg port counts. Emit that branch patch once from explicit connectivity tables, then weld the branch to each loft by shared vertex IDs. Keep source patch IDs and patch UVs through subdivision and LOD so anchors remain stable. Evaluate skin weights at shared vertices when creating the cage, then interpolate those weights for tessellation before culling and normalizing four influences.

### Smooth stylized and semi-realistic modes

Start with cubic longitudinal profiles and arc-length resampling around the section. Use monotone interpolation for positive radii and bounded tangent handles for offsets. For connected surfaces use a quad-dominant patch cage with tagged semisharp creases at stylized anatomical planes. Use Catmull–Clark evaluation with shared edge subdivision factors, keeping hard seam normals only where authored. Maintain landmarks with cage constraints to avoid shrinkage around wrist, jaw and ear. Iterate one bounded subdivision level before adding adaptive tessellation. Base semi-realistic presets on measurable landmarks, posture and profile coefficients and use localized envelope modifiers for bony landmarks and muscle fullness. Detail stays procedural and stylized; the camera budget controls geometric and analytic material detail separately. [OpenSubdiv surface evaluation and crease rules](https://opensubdiv.org/docs/subdivision_surfaces.html)

### Compiler pipeline

```text
parse/migrate -> validate -> resolve defaults -> solve rig/rest pose
 -> expand generators/modifiers -> build topology -> normals/UV/zones
 -> bind weights -> LODs -> render groups -> scene/export
```

1. Parse the document with Zod and migrate prior versions before validation; return structured path/code diagnostics.
2. Resolve named presets into explicit numbers and apply proportions once in canonical character space. Never stack root/socket scales with already-proportioned geometry.
3. Expand seeded generators into deterministic points. Sort by stable ID and use a hash-seeded PRNG per generator.
4. Build indexed authoring topology for welds and skinning; preserve corner normals/material boundaries as needed. Flatten only for render/export formats that need non-indexed corners. Keep seams welded in canonical topology.
5. Calculate crease normals and a welded `_outlineNormal`; generate stable UVs, zone/material IDs, and optional cavity AO. Validate winding, connected components, finite attributes, watertightness expectations, and positive signed volume per closed component.
6. Bind weighted geometry against the solved rest pose, calculate inverse bind matrices, and run deformation checks at elbow/knee/shoulder/hip pose samples.
7. Generate LODs by ring/side reduction while preserving landmarks, joint loops, cap closure, face features, and silhouette. Do not decimate across hard material seams.
8. For editor scenes, retain per-generator nodes and metadata. For runtime, merge opaque geometry by material/zone and skeleton, preserve face layers and sockets, and emit one outline pass per merged zone.
9. Export `.glb` for geometry/rig/material runtime and `.character.json` (canonical IR) for editing/rebuild. Include compiler version and content hash in GLB extras; never treat GLB as the editable source of truth.

## 5. Face geometry and animation contract

The face is a numeric child document, attached to the head frame. Preserve the current face-as-2D design principle: generate vector elements instead of painting a fixed low-resolution mask. Use projected/tessellated planar shapes over a configurable head surface, with depth ordering and a tiny controlled offset to avoid z fighting.

```ts
interface FaceDocument {
  version: 1;
  projection: { surface: 'cylindrical' | 'ellipsoidal' | 'planar'; width: number; height: number; depth: number };
  elements: Array<{
    id: string; kind: 'path' | 'ellipse' | 'polygon'; points: Vec2[];
    closed: boolean; fill: Vec3; emissive: Vec3; emissiveStrength: number;
    zOrder: number; mirrorGroup?: string;
    behavior?: { type: 'blink' | 'mouth_open' | 'emissive_pulse'; channel: string; params: number[] };
  }>;
}
```

Generation 1 supports eyes, brows, mouth, visor/sigil, and faceless styles as separate elements, including symmetry and per-element color/emission. Add blink and mouth opening as simple deterministic shape morphs (`open/closed` point correspondence) driven by a small face state, not new face bones. Preserve SVG import/export as an interchange convenience, but canonical storage is normalized numeric paths and behavior parameters. A later facial tier can increase curve sampling and add phoneme/expression channels while keeping the same element IDs and projection contract.

## 6. Editor and export surface

Provide one shared core package (`@wrench/character-core`) with no React or DOM dependency: schemas/migrations, rig definitions, generator registry, deterministic compiler, diagnostics, LOD and export metadata. UI packages call this core and cannot contain geometry algorithms.

Editor essentials:

- Numeric controls for proportions and generator values with explicit units/ranges, undo/redo command history, and seeded regeneration.
- Isometric camera preset plus front/side silhouette checks; show neutral rest pose, key bend poses, material zones, and selected joint weights.
- Per-generator selection, numeric transforms/parameters, duplicate/mirror, hide/lock, and focused diagnostics.
- Face editor with element selection, point editing, symmetry, projected head preview, blink/mouth test controls.
- Save/load canonical JSON with migration summary and deterministic hash; export preview GLB and runtime GLB.

Editor state may contain selection, viewport and undo history, but these are not serialized into the canonical asset except for explicitly saved camera/bookmark metadata. Preview and runtime must call the same compiler and material parameter builder. Export should offer LOD inclusion, skeleton/bind pose, sockets, and a validation report.

## 7. Migration from current CharacterDojo

`CharacterProjectV1` remains importable. Add a pure migration `characterProjectV1ToDocumentV1`:

- map `proportions` to named rig ratios and preserve their exact numeric values;
- map each `parts` slot selection to a legacy external-part entry in `extensions`, with its original manifest identifier;
- map `buildMode: silhouette` to a generated body recipe only if the silhouette operation can be represented; otherwise attach the generated mesh as an explicitly marked legacy external part and retain the original project payload;
- map `faceMask` into a face element preset or retain legacy SVG/config for round-trip;
- map palette, toon and outline controls into `appearance` values; preserve motion/behavior as namespaced gameplay metadata;
- assign a deterministic seed from stable project ID if no seed is present.

Migration is idempotent: migrated input, serialized, then migrated again yields the same canonical document and hash. Legacy project export remains available during transition. Build an inverse compatibility exporter for fields representable in CharacterProjectV1; produce warnings for unsupported continuous geometry, face behaviors or high-detail style settings. Never discard unknown legacy fields without diagnostics.

## 8. Budgets and quality gates

Generation 1 full character body target: **4k–7k triangles LOD0**, including head, body, hands and feet; face geometry 100–600 triangles; 3 material zones; 20 bones; 8 or fewer draw calls after runtime merge (face may add up to 2). LOD1 ≤65% triangles and LOD2 ≤35%. Keep editor meshes separate; runtime merges by zone. The current PartKit per-slot budgets are the baseline; detailed caps should be explicit compiler preset profiles.

Generation 2 is not licensed to grow unbounded: define project quality presets (game, close-up, cinematic), each with per-slot triangle/vertex limits, maximum influences, and maximum face points. For cinematic output, target 15k–30k body triangles before face/equipment, retaining the same silhouette and deterministic compiler. Measure actual frame/build time before raising defaults.

## 9. Acceptance and test plan

These are implementation gates, not a request to run tests while writing this blueprint.

- Schema accepts canonical documents and rejects NaN/infinite/out-of-range values, duplicate IDs, invalid bones, invalid quaternions, and oversized arrays.
- Migration fixture coverage for every current CharacterProjectV1 field; idempotence and stable canonical hash.
- Same document + compiler version yields byte-stable normalized geometry buffers, weights, diagnostics and content hash across runs.
- All 13 existing slots map to a stable canonical frame; all 20 rig nodes match expected parent/order/rest transform.
- Segmented and continuous generators produce finite, outward, positive-volume surfaces; connected seams in continuous mode have no cracks or mismatched boundary loops.
- Skin weights sum to 1 within 1e-5, use ≤4 bones, reference valid indices; hard attachments remain at weight 1. Test representative bend poses for volume collapse, cracks and outline continuity.
- Generation 1 preset triangle, material, draw-call and build-time budgets hold. Isometric screenshots show readable head, torso/gear silhouette and face at target 96–160 px character height.
- Face element projection has no z-fighting at min/max supported head curvature; blink and mouth morphs preserve topology and remain deterministic.
- Editor preview and exported GLB agree on rest pose, proportions, palette, outline and face placement within documented tolerance; GLB reload preserves skeleton, sockets, zone, normals, weights and compiler extras.

## 10. Ownership and staged implementation

| Stage | Owner | Deliverable | Gate |
| --- | --- | --- | --- |
| A | Character core | IR schema, validation, stable serialization, V1 migration, diagnostics | migration fixtures and canonical hash stable |
| B | Rig/compiler | versioned canonical rig, ratio solver, segmented profile compiler, weights | 10 archetypes compile, bend poses clean |
| C | Character runtime | scene builder, shared render params, merged GLB + sidecar metadata | ≤8 opaque calls, round-trip skeleton/attributes |
| D | Face system | numeric face document, projector, editor model, SVG import/export | feature checks in isometric views and morph tests |
| E | Editor | numeric body/face tools, undo, preview, migration UI | build a complete character from blank document |
| F | Continuous geometry | seam-matched connected loft compiler and fallback diagnostics | no seam cracks over preset and stress fixtures |
| G | Quality tiers | smooth stylized then semi-realistic density/weight presets | budgets, visual and deformation gates at each tier |

Implementation ownership is by package boundary: `LimbMeshGenerator` owns primitive mesh kernels and their numeric recipes; `CharacterDojo` owns the current application/editor integration; `@wrench/character-core` owns character document, rig solving, generator orchestration, and migration. Keep a single source of truth for the rig and material contract as modules are extracted.
