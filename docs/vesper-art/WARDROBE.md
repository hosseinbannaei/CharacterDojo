# Wardrobe • Find the failure and dress both characters

[Brief](README.md) · [Visual references](ART.md) · [Checkpoints](TRACKER.md)

## 1. Reproduce in the editor before designing the fix

The owner suspects broken clothing. The specific defect still needs a live reproduction. There are several different paths with similar names.

| Path | Current evidence | First check |
| --- | --- | --- |
| Regular Human | WardrobePanel edits project.proceduralBody.wardrobe. procedural/wardrobe.ts evaluates fitted tops, structured skirts and authored ring garments. | Add a top and skirt, drag a ring, alter body size and reorder. Check both JSON and the visible actor. |
| Anatomy Vesper | The anatomy branch in src/engine/procedural/assemble.ts returns before the usual compileWardrobeLayers call. src/engine/anatomy/anatomyRuntime.ts builds a dedicated outfit via vesperOutfit.ts. The current anatomy outfit style enum contains vesper_lacquer and none. | Use the actual Vesper button. Add, disable and remove a standard layer. Check whether a saved layer creates any visible mesh. Toggle the lacquer outfit separately. |
| Older procedural characters | Existing fitted equipment, authored wardrobe, legacy Vesper and other presets have their own construction paths. | Identify the active project and body builder on load. Verify that changing one layer cannot silently switch the actor type. |

Run these tests with an empty stack, a single piece, two overlapping layers, hidden layers, and a ring garment. Record the first point of divergence. Possible failures include a hidden panel, a no-op store action, schema parsing, stale rebuild state, missing host, wrong bind space, an LOD mismatch, a hidden material or an overlay drawing on top. Reproduce visibly and keep a minimal saved example with the failing steps. Confirm the editor reloads the same character first.

Trace src/components/WardrobePanel.tsx, GarmentRingEditor.tsx, GarmentRingHandles.ts, steps/Step1Body.tsx, AnatomyCustomizerPanel.tsx, src/store/useCharacterStore.ts, src/engine/schema/characterSchema.ts, procedural/wardrobeAuthoring.ts, wardrobeRings.ts, wardrobe.ts, assemble.ts, anatomy/anatomyBuilder.ts, anatomyRuntime.ts, vesperOutfit.ts and vesperPose.ts. Check the actual motion skeleton, scale, heel offset and cached anatomy pack.

## 2. Establish one editable layer workflow with the right host

- Keep the existing ordered native wardrobe recipe and stable IDs. Reuse its visibility, fit, color, motif, ring edit, undo and save paths. Add optional construction or coverage metadata only where required. Keep older projects visually compatible. Validate strict schemas at import, undo, redo, preset switch and export. Preserve the current layer limit by grouping related construction pieces under one logical garment where necessary.
- Introduce the smallest common fit input needed by the existing generators. Resolve section position, local axes, perimeter, covered region, optional left/right side, outward clearance and skin influences from the active body. Retain the current Regular Human envelope path. For anatomy characters, sample the actual evaluated rest surface after morphs and elongation, before motion. Use relevant bone or region membership so a waist query cannot hit the nearby hand. Cache by host, shape and detail.
- Reuse the head binding principle for body-attached details. Define a region, longitudinal station and circumferential coordinate for a ring, then resolve against the active host. For fitted details use rest triangle weights and the host's bone weights where appropriate. Avoid storing final triangle IDs across unrelated LODs. For a skirt or ruff, preserve a designed free silhouette beyond the fitted attachment. Give a crest, buckle or button its own anchor so it moves with the piece.
- Verify that anatomy garments use the live anatomy skeleton and bind matrices. Interpolate weights from an appropriate body region, merge duplicate influences, normalize and bound them. Use a sensible blend from waist to thigh for the skirt and from chest to upper arm for puff sleeves. Check the actual deformed vertices after skinning against the same animated host. A separate static shell breaks the turn test.
- For each visible overlapping layer, account for the occupied envelope of layers below it. Use the existing clearance and thickness in calibrated units. Update subsequent pieces on reorder or hide. Keep unrelated sleeves, left/right legs and a raised collar independent. Hiding or removing restores the original body and layer coverage. Keep the existing Vesper lacquer recipe available as an explicit base with predictable coverage. Respect disabled outfit, boots, gloves, heel compensation and hand effects independently.
- Choose one source of truth for new anatomy garments. If an adapter exposes the legacy outfit in the stack, round-trip its original settings as well. Prevent accidentally drawing both a legacy suit and an identical new layer. Defer body hiding until fitted coverage is visually stable. Use reversible per-region coverage masks only for fully covered interiors. Preserve cutouts, openings and the original editable body.
- Refit on proportions, pose-relevant recipe changes, host change, outfit order, clearance and detail. Reuse the fit for color changes. Restore editor selections after refit. Dispose removed meshes and materials. Check editor, Playtest and any supported procedural export use the same path. Where a character cannot host an operation show a reason at the control and leave its saved data recoverable.

## 3. Prove the editor before ornament

1. On Regular Human, add the fitted top plus structured skirt in the ordinary editor. Change neckline, sleeve, clearance, waist, length, flare and pattern. Reorder, hide, show, delete, undo, redo. Repeat on the anatomy character using the same workflow. Inspect profile and back.
2. On each host change height, shoulder width, torso length, waist, hips and thigh size with the garments visible. Check which measurements exist on each path. Verify a hem follows its intended anchor, a sleeve follows the active arm, and the saved controls remain meaningful.
3. On a custom ring layer move a point, insert a point, add a ring, undo and reopen. Check pointer picking in the true local frame after turning the character. Verify invalid rings give useful feedback without damaging the last good fit. Verify a deleted layer no longer receives edits.
4. Save and reopen after disabling the default suit and fitting a replacement. Compare ordered IDs, visibility, anchors, fit, colors, pattern, ring edits and the assembled parts after parsing. Switch between the two new characters and Regular Human. Look for leaked material state, duplicate clothes, lost selection and leftover heels or red effects.

## 4. Vesper • Refine the original outfit

Follow R4 for shape and R3 for material. Preserve the existing editable outfit and hand effect.

- Check the top as a silhouette against flat gray. Smooth the sweetheart peaks and the low center. Keep the neckline in continuous contact in the casting pose and when the arm drops. Check raised elbow, back opening, glove cuff, palm and wrist at both detail extremes.
- Lay out the major ribbon as one uninterrupted diagonal from the outer hip into the torso. Seat ridges against the actual deformed cloth, give transitions a tapered end and tune visible clearance at the hip. Preserve the rich red read under the new banded light. Compare front, three-quarter, side and rear.
- Keep the long glove and boots a related material. Match the upper leg openings and clear cutout edges at gameplay detail. Check foot pitch, ankle, toe, heel and floor contact in rest and walk. Confirm the effect follows the hand while turning and switching presets. Check full-body shape with effects off first.
- Demonstrate a live edit to neckline or ridge, glove or boot and one color. Verify save/load and the ability to remove the outfit and restore it.

## 5. Violet Harlequin • Build the original character as an editable preset

Use R2 as a constructive test of the repaired path. Create an independent native project with its own name, ID, expression, hair, body settings, palette and outfit. Use the existing anatomy host if compatible so the new landmark and lighting work serves both characters. Preserve Vesper's identity and keep Vesper-specific props, heels and effects under explicit control. Give the character her own visible starter in the editor.

| Part | Construction and authoring intent | What to inspect |
| --- | --- | --- |
| Head and hair | Charcoal skin, pale brows, violet graphic eyes, star pupils, lash spikes and a broad toothy grin. Use the same lid masks and curved mouth anchors. Build twin tails, ties, a dark cap and white front locks. | Inspect both sides, hair hidden and grin during speech, blink and a turn. Keep highlights inside the mouth and eyes. |
| Collar and shoulders | A high gathered ruff with a projecting rhythm of dark wedges, short radial spikes, a distinct pale chest inset and puff sleeve caps. Reuse ring sections and region anchors. | Leave space for chin, neck turn and raised shoulders. Check folded peaks and the radial direction in profile. |
| Corset | Taper a shaped bodice from the bust through the waist. Bind black and ivory diamonds to stable panel coordinates. Add a dark central placket and simplified crossed lacing. | Pattern stays connected under waist changes. A turn reveals clean flank seams. Give the corset a readable edge against the chest panel. |
| Skirt | Give the waistband an independent hip fit, then flare into a pleated top tier over a longer dark under-tier with a readable hem. Offset the folds slightly. | Distinct depth at the overlapping hems. No intersecting thighs through the front, collapsed rear fan or floating waist during bent poses. |
| Gloves and stockings | Alternate black and ivory hand treatment and diamond tights versus a quieter opposite leg. Support intentional left/right assignment. Use the clearest full-body reference view as the default. | Verify anatomical side after mirroring and reopening. Avoid a flickering pattern at distance and a break at the knee. |
| Boots | Shape a heeled ankle boot, cuff, tongue and a few clear crossed laces. Reuse the current footwear and rig conventions. | Ground the heel and toe together at rest. Check ankle bend and walk. Suppress overly fine laces at distance if needed. |

Use the existing editor to recolor the diamonds, adjust ruff size, change sleeve puff, edit skirt flare and hide the overskirt independently. At least one garment must transfer to the other anatomy character and refit without replacing her proportions or face. Keep the original dark and white silhouette legible before adding purple accents. Provide a saved, reopened front, side, back and three-quarter sheet plus the face, glove and boot details.

## 6. Motion and fit review

| Host | Poses and edits | What qualifies |
| --- | --- | --- |
| Regular Human | Default and wider hips, top, skirt and ring edit, walk and bent test | Existing wardrobe, body, navigation, disabled states and old saves still work. |
| Vesper | Bare outfit toggle, layered replacement, casting hand, walk and turn, high and gameplay detail | No unintended skin notch, loose hip stripe, doubled shell, missing layer, stuck effect or heel jump. |
| Violet Harlequin | Front/side/back, contrapposto, arm raise, walk, bend and turn with wider waist and adjusted height | The silhouette remains legible. The skirt tiers separate, collar clears the chin, lacing follows the torso, stockings stay sided and footwear stays connected. |

For a failed pose, isolate body, garment and trim with flat identifying colors. Compare real depth and the rig weights. Inspect the same location again in the final material and at normal scale. Record the worst remaining intersection honestly. Add focused regression cases for the reproduced failure and the shared layer refit. Keep the work procedural and editable.
