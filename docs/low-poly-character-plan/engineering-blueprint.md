# Engineering blueprint for Midnight Duchess and Gothic Gunwoman

[Visual direction and requirements](README.md)

Design proposal for CharacterDojo at 7b0bf6d. Paths below start at src/. The approved PNGs in ArtReferences/CharacterDojo-LowPoly/Approved are review material only. No renderer or performance claims have been tested yet.

## 1. Establish the comparison before changing the mesh

Capture Regular Human, the existing Duchess and the closest available second body in the editor and Playtest. Record camera transform, field of view, ground plane, actor height, pose, lighting, preview flags and build. Keep the original captures. A new Gunwoman preset will need its own first capture.

Match the two reference poses separately. The Gunwoman stands wide with bent arms, so fitting a longer torso to compensate for her stance would distort every animation. Align floor, pelvis and head first. Overlay each outline and mark chin, shoulder tips, waist, cuffs, hem, knees and heels. Compare the unlit shape, flat colors and final lighting in that order.

Proposed review aid: express silhouette distances as a fraction of character height. Flag a persistent gap above 1% for review. Inspect eyes, fingertips and overlapping hair separately. Treat the image as a single projection. Approve front, profile and back views in motion before freezing new baselines.

## 2. Preserve the editable source

The project owns authored parameters. The editor owns selection, preview and undo. The compiler owns derived geometry. The actor owns pose and secondary motion. Store neither a generated mesh nor a screenshot in the project.

In engine/schema/characterSchema.ts, retain the existing headRecipe, faceConfig, hairRecipe and wardrobe fields. Add optional, versioned editing data through the validated schemas. WardrobeLayerSchema is strict. Update the reader, writer and any export filters together. Absent fields must preserve the legacy path. Keep unknown future data from being silently discarded on save.

Proposed records use stable IDs. A garment ring holds an anchor, distance along the body or limb, local rotation, cross-section points and a seam origin. A point holds its local displacement and crease flag. A hair adjustment identifies a guide, control point, fitting landmark and manual offset. Store offsets in a local frame with explicit units. Avoid references to transient vertex numbers.

Resolve presets once when editing begins. In engine/procedural/assemble.ts check the optional layered bob substitution by preset ID. A saved custom fringe must survive that substitution. Test a changed tip with the option both on and off.

During a drag, preview only the changed part. Commit one validated undo entry on release. Cancel restores the previous recipe. Rebuild dependencies in order: rest skeleton, body and head surfaces, fitted parts, then binding. Changing a color updates material data only. Discard stale preview results and dispose replaced buffers.

## 3. Body, head and face

Use engine/body/kernel.ts and the canonical rig for a shared rest pose. Place cross-sections at shoulder, chest, waist, pelvis and limb landmarks. Define width, front depth and back depth independently. Keep a consistent order around each ring. Insert support rings near bends and preserve the mapping to existing bones.

Match the Duchess’s collar gap, tapered torso, long glove line and boot tops. For the Gunwoman, check the exposed shoulder and bent wrist with the sleeve hidden. Adjust the underlying body separately from clothing volume. Blend weights over the bend and test a raised arm, deep knee bend and a planted heel. Reject flipped faces, invalid weights and visible cracks.

Compare the existing head and the optional Humanoit study using the same pose, eyes and lighting. Select by cheek and chin outline, eye placement and profile through a turn. Preserve the current head fallback. Verify the local experimental changes before depending on them.

Use engine/face/illustratedFace.ts for eyelid strokes, iris clipping, brows and lips. Keep nose and jaw depth in the mesh. Fit graphic layers to the chosen facial surface with a small depth bias. Test a blink, sideways gaze, half smile and neutral restoration at close range. Check for floating strokes or a far eye visible through the nose.

## 4. Hair from an editable guide

Start with the existing cap and engine/hair/recipe.ts. It allows up to 32 guides with two to six points each. Prototype inside those limits. In HairGroomPanel.tsx allow selection in the viewport, root sliding on the scalp, bend and tip handles, mirror, detach symmetry, duplicate, reorder and reset. Provide front and side editing with a visible depth handle.

For the Duchess, build the bob mass with the cap. Sweep one wide wedge across the brow, then overlap temple wedges with a shorter rear layer. For the Gunwoman, split the fringe into tapered sections, add two narrow side locks and a broad sheet behind the shoulders. Wrap curved wedges around a small crown volume for the bun. Inspect gaps from above and behind.

Resolve the scalp root on the active head. Derive the local tangent frame and fit each guide to brow, temple or crown landmarks. Apply authored offsets after fitting. Never feed the fitted output back as source. Warn about collisions without erasing intentional overrides. Changing head width and restoring it must recover the original shape.

Extend compileHairRecipe and appendHairSweep where needed. Sample each guide along its length, carry the previous cross-section orientation through bends to avoid sudden flips, then apply twist, width, thickness and taper. Use wedges for hard ridges, lenses for rounded locks and ribbons for broad sheets. Keep tips finite and check the underside when visible.

Keep roots rigid. Let longer guide groups lag with damped motion in actor space. Clamp step size and reset on teleport. Use simple head, shoulder and chest collision volumes first. Compare idle, a fast turn, jump and dodge. Check the fringe against eyes and the rear sheet against raised arms. Measure before adding further collision work.

## 5. Editable clothes

Use existing skinned wardrobe assembly. The rigid chest sampler in fittedWardrobe.ts is a reference for finding the body surface. A sleeve needs a limb frame and room to move. Sample the rest surface, add clearance, then apply the artist’s shape and local overrides. Keep cuff and waist anchors independent of the volume between them.

Connect neighboring loops using consistent seam positions and perimeter samples. On ring insertion interpolate the existing surface, texture coordinates and weights before allowing edits. For different point counts, resample a shared perimeter for the generated mesh while retaining original control points. Pin sharp corners. Reject crossing loops, zero area faces and inward thickness that breaks the fit.

Split normals at the Duchess’s pleats. Build the red stripe at a constant distance from the hem. For the Gunwoman, shape the gathered sleeve with narrow end rings and a wide middle. Map roses and lacing using continuous surface coordinates. Keep small printed details flat. Give cuffs and exposed hems real thickness only where the edge is visible.

Bind garment vertices to the same skeleton as the body. Blend sleeve weights across the elbow. Test the skirt under a high knee and wide dodge before adding corrective shapes. Avoid hiding body regions until coverage is stable across poses. Verify removing a garment restores all visible skin.

## 6. Shared lighting and materials

Trace editor and player inputs into engine/shaders/noirToonMaterial.ts. Compare the same actor through createProceduralActor and the viewport under identical light. Check preview switches, color conversion, shadow inputs and exposure before adjusting the shader.

Separate silhouette, normals and lighting. Smooth skin across joints. Duplicate render vertices along selected creases while preserving matching weights. Use wide highlights on hair ridges, soft diffuse cloth, narrow glove and boot highlights and small metal accents. Keep painted eyes and lips crisp at distance. Test band transitions during a slow camera orbit for flicker.

Proposed light model: multiply base color by the sum of shadowed key light and a soft sky contribution with a minimum brightness. Preserve environmental tint. Add restrained material highlights afterward. Keep the minimum on incoming light so black fabric stays dark. Check shadows, washed-out skin and glowing edges in the courtyard and crypt.

## 7. Delivery order and proof

1. Capture baselines and prove that one edited lock survives save, reload, editor and player. Stop if the player substitutes another preset.

2. Build both unlit silhouettes and the face comparison. Approve the head choice with the same camera. Keep Regular Human unchanged.

3. Establish the material response on skin, hair and one pleat. Compare identical lighting before testing room transitions.

4. Complete both hair and garment editing workflows. Have a creator reproduce the two looks from presets using only exposed controls. Save both as editable projects and repeat after a restart.

5. Run the same turn, aim, strike, jump and dodge in both outfits. Record video and inspect paused frames. Review remaining differences against each approved PNG and document decisions for unseen angles.

6. Measure actor build time, drag latency, draw calls, triangles, frame times and memory after repeated swaps on the same device and scene. Compare with step 1. Optimize rebuilds and batching first. Require a visual comparison for any change in detail.

For each handoff include the revision, changed files, exact presets, reproducible camera and pose, targeted test outcomes, matched captures, measured costs and remaining defects. Keep integration changes in the assigned child repository. Run shared builds in the integration session.
