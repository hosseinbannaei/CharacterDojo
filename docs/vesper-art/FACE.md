# Surface landmarks and editable facial artwork

[Brief](README.md) · [Art target](ART.md) · [Verification](RUN.md)

## 1. Find the actual surface

Trace the live paths before selecting indices. Start at src/engine/head/blenderHeadRuntime.ts, src/engine/anatomy/anatomyRuntime.ts, src/engine/face/dynamicFace{Schema,Core,Presets,Renderer}.ts, src/components/steps/DynamicFaceEditor.tsx and src/components/Viewport3D.tsx. Inspect the active preset, the editor, Lab and Playtest. Preserve the existing shared mouth layering, lid controllers, mask clipping, alternate face documents and expression blending.

The current head pack in public/anatomy/blender_heads.json reports 318 vertices, 316 quads and exactTopoMatch=false. Generic and planar have separate quad arrays. The runtime changes the shape, selectively relaxes the face, subdivides and triangulates. A render path can duplicate vertices for flat normals. The dynamic renderer currently uses a 32×32 front-ray surface proxy. The comic mouth uses a constant Y in the preset. The body builder's mouth and eye estimates refer to the anatomy pipeline. Verify them against the replacement head before using them as seeds.

**Key separation**. The map tells us where the feature belongs. The drawing describes its shape around the landmarks. The expression moves the drawing relative to that rest configuration. The surface tells us where to place every visible sample. The lighting pass manages graphic values.

## 2. Establish the data contract

Use the smallest extension to the existing schemas that supports the following. Names are suggestions. Reuse matching project conventions.

| Data | Ownership | Stored information |
| --- | --- | --- |
| Head surface identity | Head builder | Head mode, version, indexed topology signature including vertex count and ordered quad indices, deformation and subdivision convention. Keep animated positions out of the signature. |
| Landmark defaults | Shipped recipe for each supported surface | Stable anatomical name, parent quad, oriented local coordinates, optional small signed normal clearance, side and region. Maintain an independent verified map for each head. |
| Character adjustments | Optional versioned project data for each head family | Sparse pin replacements or local deltas, explicit map version and any intentional per-side art adjustments. Choose one place to own each offset. |
| Feature artwork | Existing dynamic face document | Curves, normalized scales, color, stroke, expression deltas, pupil and masks, feature-to-landmark binding. Preserve generic visor and fantasy primitives. |
| Runtime cache | Assembled head instance | Evaluated pin positions, geometric normals, axes, child correspondence, patch samples, GPU buffers and diagnostics. Recompute when the relevant input changes. |

Choose a neutral local convention. Anatomical left and right belong to the character. Verify the current preset's viewer-side tag convention and provide an explicit mapping. Define lateral, vertical and outward in head-local space and the units of any offsets. Apply bone and head scale exactly once. Use a consistent orientation for mirrored drawings with a test for accidental double flips.

**Required rest landmarks**

- Mouth center on the sculpted parting line, two corners, upper vermilion center, lower vermilion center. Optional intermediate bow guides where five samples prove insufficient.
- For each eye, medial and lateral canthus plus upper and lower lid midpoints. Locate an eye center for aiming inside that frame. Give each brow a root, peak and tail.
- Nose tip, base and bridge or adjacent cheek guides for lighting and the illustrated nose accent. Keep those guides out of expression edits unless intentionally exposed.
- Derive a visible diagnostic from the actual mesh and save the authoring view. Pick the lip crease on the sculpt in wireframe or clay with the ink hidden. Inspect the map under grazing light and on both sides. Treat measured anatomical anchors and deliberate stylization offsets as separate data.

## 3. Bind to the actual deformed mesh

1. On a head ray hit, identify the render triangle and compute its barycentric weights. For a point P inside triangle ABC, P = wA A + wB B + wC C, with weights summing to one. Use the same weights to interpolate the triangle's parent parameter coordinates. Store the base quad ID and local (u,v) so a different subdivision can resolve the same address.
2. Propagate parent identity and oriented UV corners through the existing subdivision. The current child order rotates around each successive corner. Carry per-face coordinates across seams rather than assigning one shared UV to a vertex that touches several parent faces. Preserve mapping before any non-indexed normal split. Choose a deterministic diagonal and tie-break for exact edge or corner hits.
3. At evaluation, locate the descendant patch at the effective detail level and compute its triangle and weights. Interpolate the final positions after morph, smoothing, subdivision and any final sculpt operation. Use the geometric surface for placement. Keep the simplified shading normal separate. When the character changes detail, sample the same parameter on that detail's surface and measure any apparent jump.
4. Derive a stable local frame. Project the corner span onto the tangent plane, normalize it, derive the vertical from the outward normal and orient it toward head-up. Handle a collapsed span or an invalid triangle deterministically. Keep controls finite and avoid flipping at a seam. Respect the planar mode's effective subdivision cap.
5. Check every load for finite values, valid indices, legal coordinates, version and surface identity. On an incompatible topology preserve the user's stored map, show an actionable warning and use the known matching map or the legacy path. Retain separate edits when switching head type and back. Reject corrupted input before replacing the active project. Keep the old fixed-layout path for legacy projects until explicitly upgraded. New presets opt into the new path. Offer a reversible upgrade with preview for existing Vesper saves.
6. Establish CPU diagnostics before changing the shader. For each landmark compare the evaluated point back to its actual triangle, then visualize the anchor, surface normal and feature contour in the same frame. Check for an unintended second head transform. Use a known toy quad with hand-calculated expected positions to independently test the mapping.

## 4. Carry the drawing across the surface

A pin alone holds one point. Long lashes and lip edges still need to wrap. Use a small connected patch of the front surface around each feature. Reuse the current proxy where it meets the measured tolerance. Prefer exact local triangle sampling in difficult regions. Avoid a frame-by-frame search over the whole head.

- **Mouth.** Form one piecewise curve through the two corners and the center. Set the inner edges of both lips from that seam at identical sample parameters. Use the top and bottom pins to set available fullness. Fade to zero thickness at the tips. Make the inner dark shape follow only the open interval. Keep the lip pigment and highlight clipped to their respective planes. Keep the lip line legible under expression and speech. Correct the smirk by moving the shared endpoints. Reduce the current full-outline appearance per ART.md.
- **Eyes.** Build a single corner frame per side. Define both lid curves with the same endpoints. Keep liner, lashes, white, iris clipping and glint in that opening through tilt, gaze, blink, expression and scale. The iris should be able to move without turning the eyelids. Keep a linked pair's vertical response symmetric when the head is symmetric, while supporting one raised brow or one wink. Blend expressions as adjustments to the edited rest shape. Check that the artist's eye spacing survives a change to happy or angry.
- **Brows and nose.** Shape brows along the three guides. Adjust the tail and break independently. Seat the short nose plane on the visible side of the nose. Let the far features disappear with normal depth and occlusion as the head turns. Inspect both profiles for a duplicate eye, floating corner or a stripe through the nose.
- **Surface coverage.** Subdivide long drawn edges enough to follow curvature. Reuse intermediate contour data between layers. If an expression pushes a sample beyond the valid patch, resample on the adjacent facial region or constrain that control smoothly. Prevent a jump to the back of the skull, nostril interior or ear. Keep offsets small, depth-tested and consistent at gameplay distance. Check real depth at the near eyelid and far mouth corner. A billboard that follows the camera fails the profile test.

## 5. Turn Step 2 into an authoring tool

- Provide a compact **Landmarks** section beside the existing face controls. Show named groups for mouth, eyes, brows and optional nose. Include show pins, show curves, hide hair, mirror, pin lock, reset selected, reset group and restore view. Keep the everyday view uncluttered and the old mask editor functional.
- Pick the closest visible pin with a small screen-space hit radius. On drag, raycast only the visible supported head. Convert a hit to the stable parent address, clamp to a sensible editable region and update a preview. Suspend orbit during drag. Handle escape, lost pointer capture, empty hits and leaving Step 2. Commit one undo transaction per completed drag and restore the old state on cancel.
- Mirror by using the paired surface map with a verified counterpart or project a reflected point to the opposite allowed region. Preserve intended differences on an asymmetric sculpt. Provide fine keyboard nudging, reset and a visible linked/unlinked state. Keep preview state out of the project. Frame Face and Restore Camera should restore target, projection and distance.
- Distinguish moving an attachment, adjusting the rest design and previewing an expression. A mouth fullness slider must visibly change the lip planes while the seam stays bound. Make the expression panel show which adjustments affect neutral and which affect a pose. Save the selected default, reset temporary gaze and blink on project switch, and keep authoring offsets intact.
- Avoid rebuilding the body on every slider event. Inspect Viewport3D's face synchronization and anatomyRuntime.setDocument through dynamicFaceRenderer.buildFromDoc. Reuse instances on ordinary preview input. Rebuild only necessary changed geometry. Verify repeated gaze changes do not reallocate the material set or regenerate the surface. Dispose replaced geometry, materials and debug objects.

## 6. Prove attachment and expression

| Exercise | Evidence and provisional engineering thresholds |
| --- | --- |
| Geometry | Per supported head and effective subdivision 0/1/2, validate orientation, edge ties, triangle bounds, finite normalized weights and point reconstruction. Exercise both sides of the diagonal and every child orientation. Test invalid data and a topology change. |
| Shape sweep | Test minimum/default/maximum chin length, jaw width, cheekbone, lip fullness, head scale and face smoothing, plus two combined extremes. Capture seam and eyelid overlays front and three-quarter, plus bare profile. Check low/high detail and save/reopen. |
| Drift | Compare rendered guides to independently identified sculpt landmarks on the same deformed mesh, subtracting intentional lift. Target ≤1 mm at rest, ≤2 mm at extremes, expressed in world units after scale calibration. Record actual worst landmark, angle and settings. Measuring a pin against itself proves only arithmetic. |
| Motion | Both winks, blink at 0/50/100%, five gaze directions, full smirk, happy, speech opening and another face preset. Inspect a moving turn at ±30°, ±60° and near ±90°. At closure no visible leaked iris, eye white or glint. No doubled seam, hovering mouth or far eye through the nose. |
| Editor | Drag a corner, mirror, unlink and edit one side, undo/redo, change head, change detail, restore, export and reopen in a fresh context. Compare parsed fields and rendered positions. Test cancellation leaves history and saved data intact. |

If a tolerance is infeasible at coarse detail, report the measured difference, the visible outcome and which representation limits it. Preserve the images. Keep bindings useful even when aesthetic work requires another iteration.
