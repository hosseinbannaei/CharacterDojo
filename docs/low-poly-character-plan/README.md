# CharacterDojo low-poly character style

[Approved reference images](../../../ArtReferences/CharacterDojo-LowPoly/Approved/)

Make editable characters in CharacterDojo that closely match the five approved images in ArtReferences/CharacterDojo-LowPoly/Approved. Preserve their identity when the camera turns and the character moves.

[Engineering blueprint for Midnight Duchess and Gothic Gunwoman](engineering-blueprint.md) covers the proposed data model, mesh generation, editing controls, lighting, tests and handoff.

Prove one edit survives the full path first. Change a fringe tip, save it, reload and compare it in Playtest. Then build both silhouettes, test face and material choices, complete hair and garment tools, and validate movement and cost. The first milestone ends when both characters can be recreated with the exposed tools and keep their approved look in play.

## Visual style

The silhouettes do most of the work. The Duchess reads through the sweep of her platinum bob, the gap between hair and collar, and the crimson stripe across wide skirt folds. Helena uses a single tapered ponytail. The gunwoman’s fringe, bun and long side locks each have a distinct outline.

Use angular contours, broad planes of light and restrained skin shading. Keep the eyes, brows and lips crisp like painted shapes. Reserve geometry for details that change the outline. Roses on tights and gold trim can read as flat color.

## In scope

- **Near-identical fidelity throughout.** Keep the same visual quality in the creator and gameplay, including profile, rear views and action. Judge any performance optimization by its visible result.

- Define editable shapes for the head, body and clothes that keep their proportions through poses.

- **Presets with advanced direct editing.** Start with a hairstyle or garment, then adjust individual locks, curves and proportions in the 3D view.

- Plan how surface normals and shaders control the transition from smooth skin to distinct planes on hair and cloth.

## First milestone

**Midnight Duchess and Gothic Gunwoman** must both reach the approved style through the same creator. Match the camera and pose of each reference. Compare the silhouette first, including chin, shoulders, waist, hem and boots. Capture Regular Human as a baseline.

### Proposed approach for both characters

Shape the body with rings at anatomical landmarks. Fit garment panels around those rings. Use sharp folds on the Duchess’s skirt and wider sleeve rings at the Gunwoman’s elbows. Paint the rose motifs on the tights and check for stretching on bent knees.

Compare both under neutral light with the existing toon shader. Reduce rim light and highlights, keep skin gradients soft and give hair broad planes. Check the eyes and lips in profile and during a blink.

### Editing hair across head shapes

The existing hair recipe stores a scalp location and two to six points per lock. Those points are offsets from the root. Widening the head can move the root while leaving a tip in the eye.

**Automatic fitting with manual overrides.** Hair follows the skull and facial landmarks. Creators can override individual locks. Proposed storage keeps manual offsets separate from the calculated fit so repeated head changes preserve the styling. Resetting one lock would restore its automatic fit.

Test a manually raised fringe beside an untouched lock. Widen the head, restore its width, save and reopen in Playtest. Both should return without drift. Verify that resetting the fringe leaves the rest of the style intact.

### Existing pieces to verify

CharacterDojo already defines hair guides in `src/engine/hair/recipe.ts`. Check head fit when bringing those controls into `HairGroomPanel.tsx`. Test the body kernel, fitted wardrobe and `noirToonMaterial.ts` together in editor and player. Visual parity remains unverified.

### Garment shape controls

**Editable presets with expandable geometry.** Creators can add or remove rings, reshape points independently on either side, and adjust thickness and fit.

`src/engine/procedural/fittedWardrobe.ts` samples the body for rigid chest armor. Puff sleeves need space between the arm and cloth. A proposed sleeve starts with loops around the shoulder, widest point and cuff. Pulling the middle loop outward creates volume while the cuff stays fitted. The same tool could widen the Duchess’s hem without moving the waist.

Proposed test: insert a ring between the widest part of the sleeve and its cuff. Before editing, the sleeve should keep its shape. Pull the outside points up on one arm. Check the seam, printed pattern and elbow bend after saving and reloading. Undo should restore the original sleeve.

### Lighting in gameplay

**Stylized lighting with protected readability.** Scene light, color and shadows affect the character. Keep enough light on visible surfaces to read the expression and pose in dark rooms.

Proposed approach: trace how the player sends lighting to `noirToonMaterial.ts`. Keep its directional light and test a lower bound on indirect light before multiplying by the material color. This keeps dark fabric dark. Use different cloth and glove highlights where the shapes overlap. Keep sharp folds on the skirt and smooth shading across skin joints.

Walk both characters from the courtyard into the crypt. Pause with the Duchess’s glove across her bodice and the Gunwoman’s fringe over her brow. Check at gameplay size that the wrist and gaze remain readable, the light changes visibly and the characters do not glow.

## Proposed visual checks

Match the framing of each approved image. Overlay the outline, then compare the lit render. Check the eyes, hair part, shoulder line, waist, garment edges and footwear separately so a lighting change cannot hide a shape error.

Load the same saved character in the editor and player. Compare the same pose, camera and light first. Then test the actual chase camera in a dark room and under bright light. Review a turn, aim, dodge and jump at speed and in paused frames for clipping, flicker and lost facial detail.

Each approved image shows one angle. The reverse side and movement need art direction. A proposed first review uses a turntable of the Duchess with her bob clearing the collar, then a short movement clip. Keep accepted views as targets for later comparisons.
