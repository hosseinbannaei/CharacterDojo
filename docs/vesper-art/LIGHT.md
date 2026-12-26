# Lighting • Broad planes, precise edges

[Art direction](ART.md) · [Run brief](README.md) · [Tracker](TRACKER.md)

## Diagnose the competing shadows

The user wants sharp, art-directed lighting and less attention on every bump of the mesh. Control the **shape being lit** separately from the **sharpness of the boundary**. Start with the head's light response. Preserve the original editable geometry, profile, pin contacts, clay inspection and existing styles.

1. Follow src/engine/anatomy/anatomyRuntime.ts through the default head in vesperMaterials.ts, the custom override in shaderLibrary.ts, the face overlay in ../face/dynamicFaceRenderer.ts and the outfit in vesperOutfit.ts. Trace the editor lighting selector, the Lab, Playtest and any exported runtime. Check which path actually reaches the screen for the saved preset.
2. Capture actual geometric normals, unlit base color, key-only, shadow mask, face art only, specular only and final composite. Do this at the same camera and light. Isolate the underside of the nose, brow ridge, under-eye hollow, cheek, lip mound, chin, temple and neck seam. Identify which pass creates each dark mark. Inspect the jaw and nose in profile before deciding on a shape adjustment.
3. Verify direction spaces, inverse-transpose handling under scale, handoff from animated neck to rigid head, skinning, tone mapping and output color conversion. Inspect key direction reaching the separate face material. Audit clay and custom presets through a lighting change. Record which uniforms are actually refreshed.

## Face shading design

- Add a distinct illustrated response for the existing head. Start with a low-frequency field from a simple face oval or smoothed head normals, blended by a stable facial region weight. Preserve more of the true normals around the silhouette, jaw, ear, side of the nose, under the chin and hair boundary. Keep geometric normals for placement and depth. Compare flat, existing and art-directed normals.
- Use a head-local light direction to shape a broad cheek and forehead shadow. Start with a controllable two-tone transition using a compact face-local boundary curve or a small authored distance field. Choose the simplest path that yields a clean shape at both three-quarter angles. Use head forward and right to decide which side falls into shadow. Blend across center so a small turn cannot flip the entire face. Maintain one stable lit plane across the bridge, forehead and upper cheeks.
- Add a deliberate, short under-nose accent and a restrained under-chin plane. Reduce ambient occlusion, skin specular and noisy socket shading over the face. Keep the narrow nose accent legible at three-quarter. Check the nose with all painted features disabled to catch doubled marks. Avoid a dark horizontal bar. Evaluate cast shadow from bangs separately. A short graphic band following the fringe is preferable to a repetitive series of scalp stripes.
- Establish lit, shadow and optional deep accent colors in linear space. Start with a narrow antialiased edge around a controllable threshold. Use derivative-based smoothing where supported. Reserve high contrast for a few designed edges. Avoid unstable threshold speckles during head turns. Clamp highlights on the skin independently of lacquer. Blend head and neck at their junction.
- Coordinate lids, brow, sclera, iris glint and lips with the same large light shapes. Pass the intended light/shadow state into the face renderer. Preserve the contrast of the drawing in shadow. Keep emission selective. The center monochrome look may deliberately hide the iris. Restore full gaze when switching back. Separate face visibility in clay from the saved enabled state.

## Five saved looks

Use the same assembled Vesper project for the complete strip. Retain styling separately from outfit, expression and body. Expose a simple look picker in the current Style or Studio controls. Proposed names can follow existing project naming.

| Look | Construction | Visual check |
| --- | --- | --- |
| Ink Portrait · R1 left | Warm paper face, near-black hair and jacket masses, one middle gray, delicate hard-edged shadow, tight hair glints. | Eyes read first. Small nose and lip marks survive a grayscale thumbnail. |
| Eclipse · R1 center | Dark skin and clothes grouped into a near silhouette, restrained separation along jaw and hair, white almond openings following the actual lids, tiny mouth accent. | Turn off emissive bloom. Eyes still close and turn with the head. No white rectangle or full-body gray wash. |
| Cut Ink · R1 right | Solid black and paper-white clusters, broken edge light, limited halftone or ink strokes in midtones on fabric and hair. | Connected shadow masses survive rotation. Keep dot noise away from the face. Check for crawling at game scale. |
| Crimson Ink · R4 | Default new Vesper. Quiet warm face, deep black-violet hair, angular warm shadow, restrained red irises, dark wine suit and selected crimson-white highlights. | The eye, mouth corner and hip sweep read in that order. Distinct dark and light sides remain on a black background. |
| Neon Rain · R3 | Same expression and dress, dark wet crimson planes, a cool edge from behind, amber-red eyes and a few bright streaks. Keep the face warm in the cool scene. | Vesper remains recognizable when the backdrop is plain, in motion and under a different camera. |

**Suggested palette study.** Try near-black plum #110D19, wine #400C21, crimson #A91538, sharp cherry #F74961 and ivory #FFE3DE. For the lit face try warm peach #F6C9B0 and a dusty warm shadow #C47C72. These are starting swatches. Tune them on the actual output after color management. Preserve authored skin tones, especially R2's charcoal skin. A style change can remap values with reversible controls.

## Extend the existing render paths

- Use the existing anatomy schema, shader library, studio lights and material settings. A shared response should reach head, neck/body, hair, outfit, face parts and added wardrobe pieces in the editor and Playtest. Document precedence between the selected look, explicit part overrides, lighting environment and temporary diagnostics. Check the override path when switching lights while the character remains mounted.
- Hair should have two or three grouped values and one broken graphic highlight following the locks. Avoid a full white Fresnel tube. Suppress cap shine and check the fill from the back. A selective graphic rim may pop on the crown, wrist, shoulder and outer boot.
- Keep cloth, lacquer, skin, hair and metal distinct. Cloth gets large folds and matte shadow shapes. Lacquer gets long controlled highlights that follow the diagonal seams. Keep a stable white slash on the ridge and a small thin heel glint. Ink patterns should attach to the surface or stable garment UVs. Inspect perspective movement and high-frequency aliasing.
- Preserve the existing Noir and Painterly Anime looks, original custom part recipes and clay round trip. Put defaults on new presets where changing shared defaults could alter old characters. Persist the chosen look, palette edits, relevant material settings and lighting choice through the real schema and project store. Keep photometric/debug flags temporary.
- Give the artist a small useful set of controls for face plane simplification, band threshold, shadow tone, edge sharpness, rim amount and ink density. Include reset for the current look. Group advanced parameters. Make light direction and ink treatment visibly distinct controls. Keep the existing WrenchGUI integration and keyboard behavior.

## Light review

1. Produce the R1 triptych with the head, body, outfit, camera, scale, pose, light direction and time fixed. Change only the look. Include hair-on portrait and full figure. Repeat the two red looks under the corresponding art direction, plus one neutral background comparison. Confirm the same serialized geometry and expression values.
2. Turn the head through ±90° with a fixed key, then keep the head fixed and sweep the key from left through front to right. Orbit the camera with both fixed. Look for sudden saddle shadows, eye flooding, disconnected triangles, threshold flips, swimming pattern, overactive rim or an unrelated neck color.
3. Compare default versus custom head/body/hair lighting under at least two studio rigs. Toggle clay, change one setting, exit and verify the actual uniforms and appearance. Repeat after export/import and in Playtest. Check R2's dark face against white hair in both normal and inked light.
4. Collect crop pairs with identical pose and exposure for the original bump-heavy look, the simplified plane and the final ink. Compare the salience of the cheek and nose to the eyes and mouth at full resolution and at game scale. If the skin grabs attention first, simplify one shadow shape and render again. Keep the successful iteration and document the visual reason.
