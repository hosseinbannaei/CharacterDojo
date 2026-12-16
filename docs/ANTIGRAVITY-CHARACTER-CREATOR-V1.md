# Antigravity handoff for CharacterDojo V1

Open `D:/Work/Projects/Wrench/WrenchGameSuite` in Antigravity and FiliX. Select **Orchestrator · Gemini 4 Neon Medium** in Antigravity and paste the block below.

```text
Implement CharacterDojo human-first V1 in the existing editor. Continue
through the acceptance flow. The deliverable is a saved, editable,
asset-free human and the working features below.

The product workspace is D:/Work/Projects/Wrench/WrenchGameSuite.
CharacterDojo/ is the main Git checkout. The owner's modeling library
is I:/BlenderNext. The FiliX app checkout is D:/Work/Projects/Wrench/AIWorkstation.

READ BEFORE EDITING
Check applicable AGENTS.md and the Git status of affected checkouts.
Read these files in order from the product root:
1. CharacterDojo/docs/CHARACTER-CREATOR-V1.md
2. CharacterDojo/docs/CHARACTER-CREATOR-REFERENCES.md
3. docs/blueprint/manifest.json
4. CharacterDojo/docs/WRENCH-SUITE-HANDOFF.md
5. CharacterDojo/docs/BODY-AUTHORING-BLUEPRINT.md
6. CharacterDojo/docs/BODY-REFERENCE-ATLAS.md
7. CharacterDojo/docs/HAIR-AUTHORING-BLUEPRINT.md

Read docs/blueprint/20-character-runtime.md for recipe and rig,
30-reference-and-transformation.md for fit, 40-hair-wardrobe-and-gear.md
for attachment and layers, 50-delivery.md for verification, and
73-shading-props-and-motion.md for rendering context. The new human-first
V1 contract controls conflicts with older milestones and prompts.
Record docs read, sources actually opened and shared runtime entry points
before delegating. Give each worker the active contract and explicit file
ownership. Preserve pre-existing changes and review worker output in Forge.

1. BUILD THE REGULAR HUMAN FROM THE OWNER'S GEOMETRY
Open Jumper_06.blend and the owner-authored part and neutral-base files
named in the register. Use Blender with auto-execution disabled. Keep
the library read-only and inspect base vertices and topology, neutral
shape, mirrors, axes and transforms. Record the source object and the
measured profile/landmark-to-recipe mapping for head/neck, torso/pelvis,
arms/hands and legs/feet. Where a source is unavailable, try another
documented owner reference and report the gap. Never invent measurements.

Fit the existing Plain/Regular Human starter and compiler to that evidence.
The owner's source meshes establish form and tutorials guide construction.
The Models Resource and Sketchfab may supply optional study references for
named questions. Use archived game models for transferable construction
observations only. Keep third-party meshes and distinctive designs out of
the product. Do not make outside references a blocker for the first human.
Add a reusable modeling operation only where measured shape shows existing
controls are insufficient. Keep the canonical rig, separate face controls,
one editable hair recipe, true low-poly construction and shared assembly.
The runtime generates from named controls and program code. Do not ship
source meshes or hide their raw vertex/face arrays inside a recipe.

Before styling, compare the whole human in clay with the owner reference
at matched pose, scale and cameras from front, profile and three-quarter,
plus a wireframe. Inspect neck length, shoulder and pelvis transitions,
limb taper, hand volume and heel/toe shape. Review the images yourself.
Correct failures in the recipe or compiler before expanding scope.
Record material deviations and their cause.

2. BUILD ONE OUTFIT AND OPTIONAL IMAGE FIT
In the normal editor, generate a fitted top and a separate-volume skirt on
the same underlying human. Use editable ordered layers with stable IDs,
anchors, visibility, style and fit controls. Support add, edit, reorder,
toggle/remove and proportion-driven refit. Prove that hiding the garments
reveals intact anatomy and that the layer state survives save/reopen.

Extend the existing Reference Fit proposal/selection flow for a front
image and optional side reference. Prefer MediaPipe detection if practical.
Only propose anatomy supported by visible cues. Keep hidden and ambiguous
dimensions at editable defaults. Apply selected values explicitly and
preserve the prior project on failure. Keep manual editing available if
the detector cannot run or has insufficient evidence. If automatic
detection is blocked, record it as pending and deliver the working fallback.
Saved characters do not require the image or a detector at runtime.

3. FINISH NOIR AND PAINTERLY ANIME
Read CharacterDojo/docs/references/painterly-anime-thumbnail.png as a visual
reference. Use broad matte shadow groups, warm palette-dependent shadows,
subtle surface-anchored variation, scarce outlines and selective accents.
Build the main sleeve, garment and hair volumes in geometry. Keep Noir as
a separately selectable look. Both looks use exactly the same model and
outfit. Persist the active look.

Preserve the existing Shattered Human/Broken Shadow and Doll workflows.
Shattered Human follows the regular body. Jointed Doll follows. Floating
Doll is a shorter elevated Doll with legs and configurable gaps at the
arms. New weapons, animation work and a wide outfit catalog are deferred.

4. USE FILIX AND VERIFY THE PRODUCT
Open the WrenchGameSuite root in FiliX and use its existing Blueprint
manifest and phase workflow. If docs/blueprint/manifest.json is absent
in a reconstructed suite, restore the tracked seed from
CharacterDojo/docs/FILIX-SUITE-MANIFEST.json. Use Consultants for focused questions when
access and the context to share are authorized. Keep owner meshes local.
If an actual FiliX app defect blocks the workflow, reproduce and fix only
that issue in AIWorkstation under its AGENTS.md. Continue from the files
if the app is unavailable. Report what was observed in FiliX.

Follow the evidence section in CHARACTER-CREATOR-V1.md. Deliver the
editable saved human, the measurement-to-recipe mapping, matched clay
and styled views, and verification results. Exercise the normal editor
and Playtest, try an older saved character, and show a fresh reload
without source or model assets. Run CharacterDojo tests and builds.
Mark FiliX items verified only for observed outcomes. Report specific
remaining visual or workflow gaps.
```
