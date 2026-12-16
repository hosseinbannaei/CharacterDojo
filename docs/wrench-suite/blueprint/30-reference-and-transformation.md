# 30 — Reference Fitting and Character Transformation

**Current release.** V1 uses reviewed optional image-fit suggestions on the regular human. The advanced wrapping and capture sections below are broader architecture. [Human-first V1](../../CHARACTER-CREATOR-V1.md)

Status: **design specification**. This describes how reference images, generated imagery, authorized 3D models, and future character generations feed the existing CharacterDojo / PartKit pipeline. It adds no runtime dependency or product code.

## 1. Purpose and current boundary

CharacterDojo already has two useful foundations: `CharacterProjectV1` exposes 14 numeric proportions, and a Y-up, roughly 1.82 m canonical 19-bone rig assembles modular GLBs. The silhouette importer currently reduces one thresholded image to 24 horizontal slices and lofts a subset of body regions with fixed dimensions. It is a prototype: it does not infer depth, distinguish pose from anatomy, use a camera calibration, provide confidence, or solve all 13 slots. The current JSON export serializes the project descriptor; the GLB export serializes the assembled scene and standard materials. Neither export stores reference provenance or a reversible source-model mapping.

The target is a controlled authoring path: a reference (image, generated image, or licensed 3D model) proposes a *canonical numeric descriptor* and/or *canonical-space mesh*. The reference never becomes an untracked runtime dependency. Artists can inspect, edit, and accept the proposal; the existing numeric generator and rig remain the runtime truth.

## 2. Canonical descriptor and fitting contract

Keep the present `ProportionsConfig` as the compatibility surface for v1. Add a versioned internal fitting descriptor (proposed `CharacterShapeDescriptorV1`) that can be reduced to it. Its accepted result is a patch against [CharacterDocumentV1](20-character-runtime.md#2-canonical-character-ir), with confidence and provenance in an authoring sidecar:

```ts
interface CharacterShapeDescriptorV1 {
  version: 1;
  proportions: ProportionsConfig;
  landmarks: Record<CanonicalLandmark, [number, number, number]>;
  slotRadii: Partial<Record<PartSlot, [number, number]>>; // cross-section X/Z, meters
  style: { generation: string; faceting: number; exaggeration: number };
  fit: { confidence: number; warnings: string[]; sourceKind: 'image'|'generated-image'|'model'|'manual' };
}
```

Landmarks use normalized world meters, Y-up, front = +Z, character forward, and the canonical rest pose. Minimum landmarks: ground, hips, navel, chest center, shoulder tips, elbow, wrist, hip joints, knees, ankles, crown, chin, and left/right face plane. Landmarks have stable semantic IDs independent of mesh topology. They are the join keys between descriptor, fitted body, rig, garments, and generations. `fit.confidence` is per landmark/field in the persisted implementation; one scalar is shown here only to keep the example compact.

Fitting is a constrained optimization, not direct image-to-mesh generation:

1. Normalize coordinate system, scale, orientation and pose. Reject or flag views that cannot be normalized.
2. Extract measurements and candidate landmarks with confidence intervals; retain their source view and pixel location.
3. Solve the lowest-complexity descriptor whose projected silhouette and landmark locations fit the observations. Use weighted robust error, with weights from confidence; constrain all fields to schema limits and preserve joint ordering/clearance.
4. Rebuild using deterministic PartKit recipes, inspect a multi-view preview, and allow manual numeric corrections.
5. Save both the accepted descriptor and a fitting sidecar (references, calibration, residuals, tool/model identifiers, license/provenance). Never train or export from a rejected proposal.

Represent a field as `{ value, confidence, observedBy, residual }` rather than silently converting uncertainty into false precision. If views do not constrain depth, keep depth at the selected prior and label it inferred. Do not claim a unique 3D reconstruction from a single silhouette.

## 3. Image and AI-generated image fitting

### Capture and analysis

- Best input is a neutral A-pose/T-pose, full-body front and side pair, orthographic or near-orthographic, unclipped, with uniform background and a scale reference. A rear view improves back/seat shape. Pose, camera intrinsics, clothing and lens perspective are recorded when known.
- A generated image follows the same process and uncertainty rules. Its prompt, generator/model version, seed (if available), output hash, and any user edits are provenance. A generated image is not ground-truth anatomy and must not be treated as a calibrated measurement unless it includes an explicit scale/orthographic setup.
- Foreground matte and joint/landmark detections are proposals. The author confirms segmentation, left/right, pose and landmark overlays before fitting. Store the original source outside distributable builds unless its license/consent allows redistribution.
- Per view, convert pixel coordinates to normalized image coordinates using a detected body box and, if supplied, a calibration object. For known metric height `H`, scale is `H / (y_crown - y_ground)`; without it, set a chosen unit height and report proportions only. Do not infer actual height from an uncalibrated picture.
- Fit front silhouette to X/Y and side silhouette to Z/Y; jointly solve shared landmarks. A perspective view can be used only after camera estimation and should receive lower confidence. Occlusion, loose clothing, hair, armor, foreshortening, and ambiguous boundaries widen uncertainty or produce warnings.

### Numeric mapping

The current 14 sliders map to ratios over canonical reference dimensions: total height; shoulder width / canonical shoulder width; head scale / canonical head size; torso length, arm length, leg length over their canonical bone-chain lengths; hip width; torso/limb cross-sectional radii; hand and foot scales. Keep the canonical base lengths from the rig as the denominator. Clamp only after fit and record unclamped residuals so unsupported/extreme reference shapes are visible.

Use the image-derived spans as targets for descriptor fitting, not as direct 8-sided rings. Fit anatomical landmarks first, then ring center, X/Z radii, profile index and slot-specific offsets. Maintain bilateral symmetry as the default, with an explicit reviewed asymmetry option. For low-poly style, preserve the 6–14 side PartKit cross-section limits and use multi-profile rings; do not chase pixel noise with excessive rings.

### Image acceptance

- Round-trip: descriptor regenerated at the fitted camera reproduces the reviewed silhouette with mean contour error ≤ 1.5% of body-box diagonal on front and side, and landmark reprojection error ≤ 1% of body height for high-confidence points.
- No unsupported depth is presented as observed. Confidence and warnings are visible in the fitting report.
- A human can override each numeric field and accept/reject the result without losing original measurements or source provenance.
- Same source, configuration, seed and generator version yields identical descriptor and mesh hashes (excluding metadata timestamps).

## 4. Fitting a canonical mesh over an existing 3D model

“Wrap” has two distinct meanings and should be explicit in UI and data: **surface-fit** (fit our mesh to the source's shape) and **deformation-transfer** (use a source deformation to move an already corresponding mesh). These are not interchangeable.

### Ingest and fit workflow

1. **Check rights and source.** Record source URL/creator, license/version, acquisition date, permitted processing/training/export, and asset hash before ingest. Reject assets with unclear rights for any persistent dataset use.
2. **Normalize.** Import GLB/FBX/OBJ in a sandboxed offline worker/tool; apply transforms, units, axis conversion, and pose normalization. Keep source untouched. Validate finite vertices, manifold/open boundaries, normals, scale, and scene graph.
3. **Map semantic landmarks.** Use an explicit human-reviewed mapping from source joints/skeleton or marked mesh points to canonical landmarks. Retarget source pose to the canonical neutral rest pose before measuring. Do not assume same bone names imply same joint locations.
4. **Fit descriptor.** Minimize robust landmark + multi-view silhouette + optional surface distance loss, regularized toward current PartKit archetype priors. Fit global scale/pose first, then limb lengths and joint locations, then cross-section radii/profiles, then local shape residuals. Save fit residual by slot and a confidence/rank indicator.
5. **Build the runtime mesh.** Preferred route: use solved descriptor and PartKit loft recipes to rebuild each canonical slot, retaining deterministic low-poly topology and current triangle budgets. Optional artist-approved surface residuals are baked into numeric profile/control-point data; never require the source model at runtime.
6. **Optional topology projection.** If exact source-surface likeness is needed, project canonical vertices to a clean, registered source surface with a bounded closest-point/signed-distance displacement and smoothness/feature constraints. Preserve slot boundaries, joint clearance, winding, manifoldness and `_outlineNormal`; cap displacement by slot and reject folds/self-intersections. Store the result as a new explicitly authored geometry asset, not as an implicit descriptor.
7. **Bind and validate.** Place canonical sockets; run existing auto-skinning or reviewed weights; preview neutral and stress poses (shoulder/hip raise, elbow/knee bend, wrist/ankle rotation). Export ordinary GLB plus source/fit sidecar.

For repeated deformation of a same-topology source (e.g., source model changes proportions), use correspondence-based deltas or a deformation transfer tool. For unrelated topology, closest point alone is not correspondence: it can jump across limbs, average thin features away, invert triangles, and bind the wrong side of a joint. Blender Surface Deform is a useful offline artist tool for transferring a target's motion/deformation after binding, but it is not the suite's runtime contract and does not solve semantic registration by itself.

### Model-fit gates

- All canonical landmarks mapped or explicitly marked unavailable; report residuals per slot.
- Neutral silhouette contour error ≤ 1.5% body-box diagonal for accepted close fit, and high-confidence landmark RMS ≤ 1% character height.
- Mesh finite, normals finite/unit, no inverted or zero-area triangles, no unintended self-intersections, joint gaps covered through specified stress poses, and per-slot/full-character triangle budgets met.
- Fit remains stable under ±2% source scale and modest pose noise; no discontinuous parameter jumps.
- GLB reload retains rig, standard materials, geometry and sidecar identifiers; source path is not required to load/export the accepted character.

## 5. Learning priors from authorized models

“Learning” here means improving a small interpretable *procedural prior*, not training a generative image model by default. Build a governed dataset only from assets with documented authorization for derivation and this specific dataset/training purpose. Publicly reachable, purchasable, or technically importable does not mean training permission. Exclude assets with unclear or incompatible terms; isolate third-party assets from the code and from unapproved training.

Pipeline:

1. Maintain a provenance manifest per source and derivative: author, origin URL, exact license/terms, permission scope, consent where relevant, data version/hash, processing steps, attribution/notice obligations, retention/deletion condition, and reviewer.
2. Normalize each approved model to canonical neutral pose, unit scale, landmark convention and anatomical segmentation. Keep raw source access-controlled and separated from derived feature data.
3. Extract only approved numeric observations: canonical proportions, slot section radii/profiles at named stations, landmark offsets, and fit uncertainty. Avoid storing raw scans or textures if not needed.
4. Estimate robust bounds, covariance and a compact low-rank basis (e.g., PCA on aligned numeric feature vectors). Preserve interpretable components and clamp proposals to validated data support. Use a weighted prior/regularizer in descriptor solving; always show which prior influenced the result.
5. Review distribution shift, bias, outliers and anatomical plausibility with diverse authorized examples. No demographic label inference from image appearance; demographic categories are not shape controls. Users specify visual traits/numeric anatomy directly.
6. Version and evaluate a prior against a fixed, authorized holdout set. Compare to the neutral prior. Perturb each visible control and measure unintended landmark motion relative to the intended displacement. Report ill-conditioned shape controls before adding degrees of freedom. Publish data lineage and prior version in fit metadata. A deletion/revocation event must identify and remove affected source rows and retrain/version affected priors where terms require it.

Start with a transparent empirical prior over descriptor fields. Do not train on generated images recursively or treat model output as independent evidence. Any future ML model is separately versioned, explainable at the field level, access controlled, and gated by rights review; no runtime network call is required.

## 6. Transformations across shape and topology generations

Three transformations must remain separate:

1. **Parameter change, same generation:** interpolate canonical descriptor values. Evaluate meshes from the same stable slot recipe/landmark set, or use shape-key/morph deltas where vertex correspondence is guaranteed. Avoid linear vertex interpolation across different topology.
2. **Generation change, same canonical landmarks:** migrate descriptor with an explicit `fromGeneration -> toGeneration` adapter. Map landmarks, units, axis, slot meanings, profile stations, style controls and parameter ranges; report lossy fields and clamp warnings. Retain original descriptor and migration history so migration can be repeated from source.
3. **Topology change:** build both endpoint meshes in their own topology, then use a transition representation. Preferred stylized transition: hold semantic landmarks fixed and crossfade/dither between two opaque meshes over a short authored interval, keeping rig/socket transforms continuous. Alternative: use a correspondence map between registered meshes, resample to shared topology, or route both through a common intermediate PartKit proxy. Never vertex-lerp unrelated topology. Protect silhouette and avoid z-fighting; split the transition into validated phases if parts swap.

Canonical landmarks, bone IDs and socket IDs are the stable boundary. The existing 19-bone skeleton plus root becomes `wrench_humanoid_19_v1` in the character document. A future rig generation adds a named rig and retarget map with its own rest transforms. Keep glTF skinning in the exported GLB and keep app descriptors in versioned JSON sidecars. glTF morph targets encode same-primitive position, normal and tangent deltas when vertex order and topology match. Target names commonly reside in `mesh.extras.targetNames`. [Khronos glTF morph targets](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#morph-targets)

Suggested adapter shape:

```ts
interface ShapeMigration {
  from: { descriptorVersion: number; generation: string; rigId: string };
  to: { descriptorVersion: number; generation: string; rigId: string };
  landmarkMap: Record<string, string | null>;
  parameterMap: Record<string, { source: string; scale: number; offset: number } | null>;
  losses: string[];
}
```

Migration is deterministic and pure: same descriptor + adapter version gives the same result. Preserve unknown fields in an extension bag. Reject unsupported major versions with a clear message rather than silently defaulting to a different body.

### Transformation acceptance

- Every adjacent generation has fixture characters spanning defaults, bounds, asymmetry, and unusual silhouettes; adapters preserve landmark locations within 1% character height where mappings exist.
- No topology transition interpolates vertex positions unless explicit correspondence metadata validates vertex count/order and winding.
- Rig rest pose, sockets and attachment transforms remain stable or have explicit versioned remaps. Transition preview has no exposed joint holes or silhouette popping beyond an authored tolerance.
- Old `.character.json` imports and old GLBs remain readable through registered migration paths; re-export documents target descriptor, rig and geometry versions.

## 7. Error cases and fallback behavior

| Condition | Behavior |
| --- | --- |
| No scale / unknown camera | Normalize to unit height; report ratios only and mark metric values inferred. |
| Single front view | Fit X/Y; use selected depth prior; warn that Z is unobserved. |
| Clipped, multiple foregrounds, bad contrast | Ask for a corrected matte or manual points; do not produce a confident fit. |
| Non-neutral pose / perspective | Estimate camera and pose if possible; otherwise lower confidence and require review. |
| Clothing/armor hides anatomy | Fit visible outer shape as style geometry or request a body reference; do not claim body measurements. |
| Incompatible topology / failed registration | Fall back to descriptor-only fit or manual PartKit; do not auto-project. |
| License/provenance missing | Allow temporary local preview only if policy permits; exclude from persistent library, training, export bundle and shared cache until resolved. |
| Fit exceeds schema or deforms across joints | Clamp with explicit warning, request user adjustment, or reject; never silently generate folded geometry. |
| Unsupported generation / missing landmark mapping | Keep original intact; provide explicit partial migration report or block migration. |

## 8. Sequencing and ownership

1. **Now — contracts and provenance:** define `CharacterShapeDescriptorV1`, stable landmark IDs, source-fit report and asset provenance manifest. Keep existing `CharacterProjectV1` intact; add a forward-compatible optional reference/fitting extension.
2. **Next — image fit v1:** calibrated front/side silhouettes and manual landmark correction; optimize existing 14 proportions and PartKit ring profiles. No image model training.
3. **Then — licensed model fit:** offline importer, neutral-pose registration, canonical landmark mapping, descriptor-only reconstruction, and diagnostic preview.
4. **Then — prior learning:** only after a documented approved dataset exists; fit interpretable distributions and publish versioned evaluation fixtures.
5. **Later — generation transitions:** descriptor migration adapters first; same-topology morph only with correspondence; cross-topology crossfade or proxy transition after visual gates.

Keep fitting and dataset code in authoring/offline packages. `CharacterDojo` runtime consumes accepted numeric descriptors and authored GLBs. PartKit remains the mesh construction source for procedural outputs; the rig/export path remains the canonical skeleton plus GLB.

## 9. External methods and license boundary

- MPFB/MakeHuman demonstrate a useful pattern: named targets (blendshape-like vertex deltas) and stored target weights are a compact, reproducible parameterization. Transfer the *method*—semantic controls, parameter manifests, deterministic recipes—not their meshes or target data unless a specific asset's terms are approved.
- The MakeHuman Community documents core assets as CC0 while MPFB source is GPLv3 and MakeHuman source is AGPL. MPFB's license explicitly separates source code, bundled assets, and generated output. This is a promising source for authorized experiments, not blanket clearance for every community add-on or third-party asset pack; review the exact item and preserve its notices/terms.
- Blender Surface Deform is useful as an offline deformation-transfer authoring tool. The suite should preserve its own canonical landmarks, validation, numeric descriptor and runtime mesh rather than require Blender's modifier to evaluate at runtime.
- glTF morph targets are deltas for corresponding primitive attributes. They do not solve cross-topology fitting or provide semantic landmark maps. Use them only with checked correspondence.

This section is engineering guidance, not legal advice. The provenance gate is deliberately asset-specific. No MPFB/MakeHuman code, bundled meshes, targets, rigs, or third-party packs are copied into Wrench by this design.

## Sources

- [MPFB license: code, assets, and generated output](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md)
- [MakeHuman Community license overview](https://www.makehumancommunity.org/about/license.html)
- [MakeHuman Community: are MakeHuman files free?](https://static.makehumancommunity.org/makehuman/faq/are_makehuman_files_free.html)
- [MPFB targets and blend shapes](https://www.makehumancommunity.org/mpfb/docs/assets/concept_targets.html)
- [MPFB target service](https://github.com/makehumancommunity/mpfb2/blob/master/docs/services/targetservice.md)
- [Blender Surface Deform manual](https://docs.blender.org/manual/en/latest/modeling/modifiers/deform/surface_deform.html)
- [Khronos glTF 2.0 specification: morph targets](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#morph-targets)
