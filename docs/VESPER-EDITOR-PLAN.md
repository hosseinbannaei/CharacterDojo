# Vesper in CharacterDojo

Implementation handoff for Antigravity · Gemini Helium (High) · 26 December 2026

## Paste into Antigravity

Open the suite workspace, select Gemini Helium (High) and use the following as the first message in a fresh conversation.

```text
/goal Implement CharacterDojo/docs/VESPER-EDITOR-PLAN.md through the acceptance checks. Make Vesper look calm, alive and self-assured, with correctly mirrored eyes and lips that stay on the sculpted mouth. Make that same character editable, saveable and playable in the main editor.

Read the suite and CharacterDojo instructions and this entire plan first. Work in CharacterDojo. Inspect the current dirty tree and preserve concurrent work. Capture baselines before editing. Start with the neutral face, prove it visually, then integrate the shared runtime, persistence, Step 2 and Playtest. Finish the scoped polish and compatible WrenchGUI update. Use the actual editor and inspect your renders. Compare, correct and repeat when a check fails. Continue beyond planning and the first green build. Make routine reversible decisions yourself.

Keep old projects and Regular Human working. Leave sibling repositories read-only. No new dependencies, destructive Git operations, commits or publishing. If one item is blocked, finish independent work and report the exact blocker. Claim completion only for verified results. End with at most five bullets including linked matched images, a saved-project round trip, test/build outcomes and remaining issues.
```

## What the owner should be able to do

Open the normal editor, choose Vesper, frame her face, turn off hair, adjust her eyes and mouth, give her a restrained smirk, change her head shape and restore her hair. Save, close the session, reopen the file, enter Playtest, walk and turn, then return to editing. The same person should be recognizable throughout. Vesper Lab remains a development preview of that same character.

The first decision is visual. Vesper should look like she is watching someone with quiet confidence. Keep the red irises, dark winged lashes, wine lips, pale sculpted planes and dark bob. A neutral portrait should work with hair hidden, flat lighting and animation paused. Add small expressive movement after that portrait works.

## 0. Establish a trustworthy baseline

- Read the suite AGENTS.md, CharacterDojo/AGENTS.md, docs/NEXT.md and the relevant sections of docs/CHARACTER-CREATOR-V1.md. Check HEAD, status and diffs in CharacterDojo. Record pre-existing edits and watch for overlap before each write. Use the current checkout paths. Historical handoffs contain older drive letters and script names.
- Read docs/VESPER-ISSUE-LIST.md, docs/DYNAMIC-FACE-ENGINE-ARCHITECTURE.md, docs/VESPER-BLENDER-HEAD-HANDOFF.md and docs/HAIRMESH-SHADERS-STUDIO-HANDOFF.md. Recheck every claimed issue against current code. The December 26 Antigravity conversation “CharacterDojo Character Design Capability” has vesper_showcase.md and its PNGs in the conversation artifacts. Inspect 05 (happy), 06 (bob), 02 (three-quarter) and 11 (clay). Those are Lab references at 76a8834.
- Use a task-specific temporary evidence directory and a free local port. Record the package manager, toolchain, installed WrenchGUI build, current failures and asset-load errors. Use the existing environment with matching native binaries. Keep temporary capture tools outside tracked files. Avoid reinstalling a shared working tree over concurrent work.
- Capture actual Regular Human before any visual edit. Capture Vesper in the editor and Lab separately, including the original defaults and a matched recipe. Record pose, camera, scale, lighting, head, detail, hair, emotion, blink and elapsed time. Freeze idle and blink for comparisons. Include hair-off neutral, hair-on happy, full body and gameplay distance. Use identical settings for after shots. Label every alternate preset.
- Inspect the live editor from the Vesper button through assembly, Step 2, save/load and Playtest. Record which controls change the visible character. Establish baseline frame time, triangle count, draw calls and resource counts in a fixed scene. Repeat on the same machine and renderer.

## 1. Repair the face in Lab

Work first in src/engine/face/dynamicFaceCore.ts, dynamicFacePresets.ts, dynamicFaceRenderer.ts and the existing tests. Inspect dynamicFaceSchema.ts before changing the data model. Use src/vesper-preview/main.ts to inspect and exercise the result. Keep the other face presets usable.

### Eye construction

1. Draw a temporary diagnostic overlay with the face midline, inner and outer corners, upper and lower lid contours, iris centers, mask edges and brow roots. Use a straight-on camera with head roll removed. Inspect the corner heights in head-local space and the final pixels. Distinguish intentional outward lift from accidental shared roll.
2. Verify the transform order. The current almond runs from inner to outer along positive X. The preset signs rotation per side and mirrors the right eye after rotation. Start with one canonical eye, apply the designed tilt once and reflect the complete local result across the midline. Check asymmetric peak and lash data for a second reversal. Keep explicit per-side styling for winks and expression.
3. Use a common eyelid opening for the white, iris, pupil, glint, liner and lashes. The current aperture mask reads center and lid parameters while the visible white also rotates, scales and deforms. Evaluate clipping in the same local coordinates or derive it from the final contour. Make lashes follow the upper lid. Keep the gaze independent of lid tilt. Ensure a closed eye has no white, pupil or glint peeking through.
4. Tune the portrait after alignment. Test a slightly heavier upper lid crossing the top of the iris, a visible sliver of lower lid, a restrained highlight consistent across both eyes and brows that relax toward the center. Check gaze left, center, right, up and down, each wink and the midpoint of a blink. A neutral mirrored pair should match when reflected to within one pixel in a fixed 1280×800 front close-up, excluding deliberate lighting and asymmetric accents.

### Mouth construction

1. Inspect the actual deformed generic and planar heads in src/engine/head/blenderHeadRuntime.ts. Locate the lip mound, corners and center on each head. The current comic neutral places the mouth near local Y = −0.06864 m, close to the generic mound near −0.070 m. Measure the fit across width and depth before moving the entire mouth. Check the existing 32×32 surface sampler in profile for missed curvature.
2. Replace independent deformation of vesper_lips and vesper_lip_line with a shared corner-to-corner parting curve. Use the existing upper, parting and lower contours in src/engine/face/illustratedFace.ts as a design reference. Reuse compatible curve math. Build upper and lower lip surfaces from the same sampled seam, with a soft Cupid’s bow, tapered corners, a darker upper lip and a restrained lower-lip highlight. Keep the seam thin and inside the lip silhouette.
3. Drive width, fullness, left and right corner lift and opening from shared controls. A closed mouth has coincident inner edges. Opening separates those edges and reveals a bounded dark interior. Preserve existing expression and speech inputs. A smile moves the corners and carries the seam along. Keep the profile attached with the smallest stable surface offset. Refine local sampling only if matched images show a projection problem.
4. Recheck the fit after jaw, chin, lip fullness, head scale, preset and subdivision changes. Inspect the nose accent and under-nose shadow separately in clay and color. Reduce any duplicate dark contour that competes with the mouth. Verify front, both three-quarter angles and profile while turning.

### Expression direction and review

Keep neutral composed. Give the smirk one lifted corner, a slight lower-lid rise and minimal brow movement. Preserve the existing happy expression as a distinct option. Inspect neutral, smirk, happy, angry, sad and surprise, including transitions and speech. Check other existing emotions for regressions. Add subtle coordinated gaze shifts and blinks only after the static face reads well. Keep the head still for the first comparison.

Inspect matched images before moving on. Reject an expression if either pupil escapes the lids, the smile becomes a second line under the lips, the mouth floats in profile, or neutral looks startled. Compare at portrait and gameplay scale. Keep one matched failure and correction if a second pass is needed. Proceed autonomously once the checks pass.

## 2. Make Lab, editor and Playtest share the same character

| Follow the data through | Work to complete |
| --- | --- |
| src/engine/anatomy/vesperPreset.ts and src/vesper-preview/main.ts | Consolidate the approved new Vesper defaults. Compare Lab detail 0.92, Shibu hair, head scale 0.90 and leg elongation 1.11 with the editor recipe. Include the actual Lab head overrides and studio light. Keep camera, debug views and quality overrides separate from authored proportions. |
| src/engine/anatomy/anatomySchema.ts and src/engine/schema/characterSchema.ts | Add optional, validated dynamic face data using the existing FaceDocumentSchema and reference validation. Store the chosen preset, editable face data and intended default expression. Keep transient blink timers, current animation time, selection and GPU objects out of saves. Preserve older documents and intentional face-off choices. |
| src/engine/anatomy/anatomyRuntime.ts | Apply saved head parameters and mode, then explicit preview overrides in a documented order. Mount the face directly on the built head using a stable reference. Own update, lighting, rebuild and disposal in the shared handle. Make face visibility explicit for dynamic, sculpted and legacy modes. Avoid duplicate eyes, teeth, brows and lashes. |
| src/engine/procedural/assemble.ts and runtime.ts | Replace the anatomy branch’s empty face methods with the real controller. Follow the existing actor API and keep non-anatomy callers working. Step the face once per frame. Dispose the old view when the head changes. Reuse the head surface sampling work during ordinary gaze, expression and material edits. |
| src/components/Viewport3D.tsx and Playtest.tsx | Verify anatomy, LOD, Blender head and required hair assets load before assembly from a cold start. Handle delayed or missing assets with a visible, recoverable state. Guard against stale asynchronous loads. Preserve the selected expression when Playtest initializes. Check the existing illustrated-character expression controls separately. |
| src/vesper-preview/main.ts | Make Lab use the same recipe and controller. Retain the advanced inspector, expression pad and other showcase presets. Remove duplicate mounting and animation ownership once parity is proven. |

Use the existing project store, undo and serialization paths. Clone preset data per character. Test two projects in succession for leaked edits. Preserve authored values on older saves. Where a previous save lacks a field, check its historical appearance before choosing a fallback. Keep legacy procedural faces available. Check the existing anatomy asset requirements in the runtime and report any distribution limitations.

## 3. Make the everyday editor usable

- Trace src/components/BodyAuthoringPanel.tsx, AnatomyCustomizerPanel.tsx and steps/Step2FaceMask.tsx. Keep the existing Vesper entry. Make Step 2 show the controls that actually drive the selected head. Keep Regular Human’s current face workflow.
- Put a face close-up, reset camera, hair visibility, neutral/smirk preview and reset expression within easy reach. Restore the earlier camera on exit. Separate temporary preview actions from saved changes. Give the user a clear way to keep an expression as the character default.
- Start with eye spacing, size, outer tilt, lid opening, gaze preview, brow height and angle, mouth width, fullness and corner lift. Default to linked sides and allow intentional asymmetry. Group advanced part, mask and deformation controls behind a disclosure. Reuse the current Lab controls and document operations where practical. Verify each exposed slider visibly affects the model and survives save/reload when intended.
- Check the existing head, hair, lighting, material and outfit panels against Lab. Surface working missing settings that affect Vesper’s approved look. Validate the existing HairMesh side and twin source IDs through schema, selector, save and runtime before exposing them. Keep experimental tools in their existing previews.
- Exercise undo/redo, preset changes, project switching, cancel, reset and malformed input. Avoid a full body rebuild on every face slider tick. Preserve edits when changing tabs and cameras.

## 4. Fix the highest-impact rendering defects

Reproduce each issue first. Work in the existing anatomy, hair and outfit implementations. Capture the failing pose and the same pose after correction.

1. Toggle clay on and off repeatedly with distinct custom body, head and hair shaders. Restore the selected presets and colors, including changes made while viewing clay. Check light direction and exposure on the default head and body under two studio presets.
2. Check hidden facial parts in both face modes and while switching head presets. Avoid building unused groom and brow geometry where safe. Check hair-off, Shibu side part, temple, nape and eyelash clearance during a turn.
3. Inspect the raised right glove cuff in the casting pose and elbow bend. Correct the exposed skin notch, hip trim separation and stepped neckline. Control the bright suit streaks while preserving the lacquer finish. Keep material overrides explicit about which parts they affect.
4. Compare hero, medium and gameplay detail in idle, walk and cast. Check suit coverage, face attachment and hair seating in motion. Profile repeated head rebuilds and Playtest transitions for increasing resources. Defer broad mesh culling and new rendering infrastructure unless a measured defect requires them.

## 5. Refresh WrenchGUI after character parity

CharacterDojo uses file:../WrenchGUI. The installed package and sibling build reported the same beta version but had different exports during review. Inspect the current sibling status and built artifacts read-only. Compare actual JS, CSS and type exports with the installed package. Use a consistent available build, record its revision and local changes, and refresh the CharacterDojo dependency using its existing package manager. Inspect the resulting diff for unrelated lockfile changes. Keep the sibling checkout and its active edits intact.

First verify existing themes, focus, keyboard, controller, pointer, dialogs, player and Playtest. Then adopt CollapsiblePane for the face inspector and CommandPalette for Frame Face, Toggle Clay and Reset Expression if the installed APIs support them. Scope shortcuts to the active editor, protect text entry, restore viewport focus and avoid intercepting gameplay inputs. Check narrow panes, desktop resizing and any existing RTL theme. Keep accessibility labels and keyboard operation. If the sibling build is inconsistent, use the working dependency for the character work and document the exact incompatibility and attempted recovery.

## 6. Prove the result

Use focused Vitest runs during development. Follow the repository’s integration ownership rules for full builds. Check the current package scripts before executing. The following commands match the inspected checkout and assume pnpm.

```sh
pnpm exec vitest run src/engine/face/__tests__/dynamicFace.test.ts src/engine/anatomy/anatomy.test.ts
pnpm run typecheck
pnpm test
pnpm run build
pnpm run build:runtime
pnpm run build:player
pnpm run verify:player
```

Add targeted regression coverage for mirrored corner heights after transforms, lid clipping and closure, shared lip seam under expressions, head settings, project validation and clay restoration. Inspect actual WebGL output for shader behavior. Compare failures with the baseline and correct regressions within scope.

| Acceptance check | Evidence required |
| --- | --- |
| Vesper has a coherent face | Matched hair-off neutral and hair-on smirk close-ups, three-quarter and profile, plus a blink and gaze sequence. Inspect the actual output at full size. |
| Lab and editor agree | Same recipe, head, camera, lighting, pose, detail and expression side by side. Identify any intentional differences. |
| Authoring persists | Change head shape, eye tilt, lip fullness, expression and hair. Undo and redo. Save through the UI, reopen in a fresh session, compare the parsed values and matching portrait. Open a previous Vesper save and a Regular Human fixture. |
| Playtest works | Start from the reopened character, walk and turn in both camera modes, pause, return to editing and repeat. Verify face, hair, outfit and input. Record browser errors, asset failures and resource counts. |
| Existing characters and GUI work | Matched Regular Human before/after, an older illustrated face, another DynamicFace preset, shader restoration, keyboard and controller focus. State whether controller evidence is simulated or hardware. |

Finish with a concise evidence report linking the temporary captures and saved example, exact checks passed or failed, measured costs, and any remaining blockers. Keep the current worktree available for review. Defer new character families, an engine extraction, SVG import, wardrobe expansion and a whole-editor redesign.
