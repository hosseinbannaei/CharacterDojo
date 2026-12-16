# Delivery and verification

**Current release.** The active release gate is one source-derived regular human in the editor, with reviewed fitting, two outfit layers, two looks, and asset-free reload. The stages below are broader suite milestones. [Human-first V1](../../CHARACTER-CREATOR-V1.md)

## Baseline

| Area | Observed starting point | Implementation consequence |
| --- | --- | --- |
| WrenchGUI | React components and spatial navigation already exist. The Limb Studio bundle could not resolve the installed package's exported CSS. | Restore a clean WrenchGUI library build and verify package contents from both editors before UI migration. |
| LimbMeshGenerator | Committed library bundles and its 18 committed tests pass. Untracked weapon probes break the full typecheck and one test fails. All nine closed defaults and the tested recessed socket passed edge checks. The default pelvis has an authored open rim. | Preserve the bounded baseline. Resolve the known probe expectation and type errors deliberately. Add authoring controls for profiles, socket, crease, and detail, including coverage of the final allowed profile index. |
| CharacterDojo | Typecheck and seven tests passed. The editor combines procedural pieces with an existing GLB manifest and asset picker. Custom outline attributes are normalized and carried through skinning. | Keep a legacy reader and build procedural fixtures in parallel. Keep the existing GLB path available for older projects. |
| DynamicFaceEngine | Empty repository. Numeric face and SVG experiments live in CharacterDojo. | Keep implementation with the character core and editor until there is a working face contract and a second consumer. |

The suite root is an umbrella directory. Plan package changes in dependency order and record the versions or commits used for any cross-project verification. Package builds must work from freshly packed artifacts without relying on a sibling install's junctions or ignored build outputs.

## Shared contracts

| Producer | Consumer | Contract |
| --- | --- | --- |
| WrenchGUI | Limb Studio, CharacterDojo, runtime scene | React provider, logical actions, scoped tokens, optional 3D controls. No character dependency. |
| LimbMeshGenerator | Character core and Limb Studio | Numeric op inputs → indexed topology and corner attributes; compatibility wrapper retains the existing Three.js package surface. |
| Character core | CharacterDojo, runtime, fit worker | Versioned `CharacterDocumentV1`, canonical pose/landmarks, recipes and deterministic compiler. The fit descriptor is an authoring proposal; applying an accepted proposal produces a document patch. |
| Character core | Hair, wardrobe, 2D face and gear | Stable `BoneId`, named socket IDs and region-local coordinates. `JointId` in attachment recipes refers to `BoneId`. The core publishes posed anchor frames and collider transforms. Missing anchors yield diagnostics. |
| Renderer adapter | Both editors and live scene | Typed-array mesh batches, shared material parameters, skinning and simulation state. Local renderer-specific code never changes persisted parameters or topology IDs. |

Use `appearance` for face-independent palette, material settings, and attachment recipe collections. The dedicated `face` document owns 2D elements. `generation` is a preset selection expanded to an explicit body mode, style tier, compiler version, numeric recipes, and render settings. A generation switch is a document operation that preserves semantic landmarks, face and attachment IDs where supported, with a preview and undo. Style tier controls surface and rendering choices independently from segmented versus continuous topology.

The runtime takes native JSON and shader code and rebuilds geometry, palettes, and simulation. Store generated caches outside the editable source format. Runtime startup for procedural fixtures must succeed with all imported model, texture, and font downloads disabled for the character pipeline. UI fonts follow WrenchGUI's chosen distribution. GLB is an optional baked interchange format. Outline, bespoke face animation, hair simulation, and toon behavior use the native renderer unless an explicit compatible export representation exists. Report the features exported and the features requiring the native runtime.

## Order of work

| Stage | First shippable result | Required proof before moving on |
| --- | --- | --- |
| 0. Packaging and baselines | Build WrenchGUI library and studio from fresh dependencies. Restore both historical test suites and triage local weapon probes. Add an isometric viewport and fixed profile fixtures to the benchmark scene. | Package import smoke tests for all published entries and CSS. Document install/build commands, record device/browser, retain clips or screenshots of WrenchGUI and both editors. |
| 1. Game shell and numeric character | Member of the silhouette family built entirely from numbers in CharacterDojo. Face paths are editable. Packages end-to-end launch in one sample game scene with WrenchGUI pause/settings and loadout. | Controller, keyboard and pointer complete create → pose → save → reload → play. No manual asset import. Same seed and document produce stable geometry and render params. Inspect stance, walk, turn and crouch. |
| 2. Continuous style and authoring | Add connected skeleton-bound topology and thumbnail previews for the isometric segmented/continuous generation presets. Expose limb and face authoring features. | Same identity switches both ways, with grounded feet and stable gear, face and proportions. Seam and skin-weight tests hold at shoulder/hip branch patches. GLB reload matches geometry, rig weights and sockets through an independent reader. |
| 3. Silhouette wardrobe and hair | Equip fitted armor, a cape and three hair styles. A long style and cape simulate in scene. Share collision and pin contracts. | Attachment fit, simulation replay and image readability pass the gates in the wardrobe spec. Include one visual prop from the equipment recipe path. |
| 4. Reference authoring | Front/side image import and reviewed fit, including generated images. Add authorized mesh fitting, report, and first calibrated priors. | Holdout comparison against neutral prior, fit thresholds from the reference spec, and exports that regenerate without source images or models. |
| 5. Smooth and transformed characters | Higher body tiers, face close-ups, more expressive clothing and strand effects, and authored transformations between presets. | Validate silhouette preservation, skinning at extremes, surface continuity, transition semantics, and p95 close-up performance. Cross-topology transformations use the reviewed transition policy and restore camera and controls. |

Stages 1 and 2 depend on Stage 0. Equipment, surface fitting tools, and higher-quality prototypes can proceed independently once their respective stable IDs, schemas and versioned rigs are in place. Mark releases by passing the full gate for that stage.

## Fixtures and performance harness

- **Neutral procedural**, **broad armor wearer**, **narrow silhouette** and **asymmetric figure** are original, seeded numeric fixtures. Cover all body modes and strongest supported slider extremes. Add a legacy GLB-backed project, a two-view annotated fit, an underspecified single image, an authorized mesh with a disconnected accessory, a skirt and cape, and short and long hair.
- Standard captures use an orthographic 35° elevation and 45° yaw plus the eight facing directions. Evaluate 48 px crowd, 96 px tactical, 160 px hero and 384 px close-up character heights. Use the same neutral and hard-rim lighting setups. Review outline stability, silhouette separation, shape continuity and face readability with motion.
- Aim initially for 60 fps in the fixed 1080p scene on a documented integrated-GPU laptop. Use p95 frame time ≤16.7 ms after warmup, at least 30 seconds of data, with 12 active characters: one hero and 11 crowd-tier. Report CPU and GPU timings and compare a body-only scene with incremental hair, clothing and UI. Capture browser version, hardware, DPR, draw calls, triangles, memory, simulation and LOD transitions. Budgets in subsystem docs remain targets until measured.
- Automated checks cover pure numeric math and constraints, schema round-trips, deterministic fixtures, package consumers, native offline startup, GLB round-trip, and keyboard/pointer focus. Playwright smoke tests use synthetic keyboard and mouse, plus mocked input events. Use a real controller on at least one supported browser for the navigation release gate.
- Record command, package revision, fixture version, capture location, metric and result in a verification report. Unrun gates remain explicitly pending. File packaging failures, topology/schema failures and art-direction failures against their respective package owners.
