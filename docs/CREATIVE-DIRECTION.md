# CharacterDojo | Make a character, then play

**Current priority from the owner.** Create attractive, expressive adult characters and enjoy controlling them in short action experiments. A fight can be the whole experience. Wrench should also support storytelling when the creator wants it. Either use is worthwhile on its own.

This updates the creative priorities in the [12D handoff](12D-HANDOFF.md) and [roadmap](CREATOR-ROADMAP.md). The historical review is over. Start with the existing editor. No more reference gathering, personal interviews or narrative planning are needed to resume. The tasks below are proposals, not completed features.

## Next session | One visible improvement

Use [the V1 contract](CHARACTER-CREATOR-V1.md) and [art direction](ART-DIRECTION.md). Keep Regular Human as the baseline and Midnight Duchess as the first style study. The latter is a convenient existing actor, not the required look for every character.

1. Capture actual Regular Human and Midnight Duchess before editing. In Step 2 select the illustrated face and enable Enhanced preview. Show neutral and half expression from the front, three-quarter and profile, plus a full-body Playtest view. Match lighting, scale and pose across comparisons. Label presets. Prefer isolated headless captures and keep personal browser sessions untouched.
2. Start with the existing controls. Make a poised, self-assured variation using lid opening, brow angle, gaze, lip line and hair framing. Save the editable recipe and reopen it. Expression weight is temporary in 12D. Record it separately so the comparison can be reproduced.
3. Inspect the nose under front lighting, eye depth and cheek-to-jaw contour. If the nose still disappears, isolate lighting from shape by changing only the light first. Address the smallest demonstrated problem in the existing procedural path. Avoid hard-coding a specific face into the default human.
4. Show the result at conversation distance and in motion. Can the owner recognize the character after a turn? Do the face and silhouette communicate the same attitude? Check blink, gaze, neutral reset and older saves. Return a matched comparison and the editable result before expanding scope.

**12E and 12F.** Use a bounded [Humanoit comparison](RESEARCH-PLAN.md) for a specific limitation observed above, such as profile control or hair grouping. Compare equivalent views, editability, licensing and runtime cost before adopting anything. Keep local experimentation moving if the external tool is unavailable. Use what works for one original 12F benchmark character. No new dependency or default change is implied.

## What to aim for

| Owner preference | How to apply it |
| --- | --- |
| Presence, maturity and independence | Test an adult character's relaxed stance, gaze and response to another actor. Strength can coexist with warmth, humor, mistakes and vulnerability. Avoid using a permanent scowl as the only signal. |
| Attractive, deliberate styling | Compose hair, makeup, clothes and posture together. Try a fitted jacket, high collar, gloves and a single accent color. Covered clothing and a strong silhouette can carry the appeal. Leave room for different tastes. |
| Graphic clarity and dimensional faces | Preserve readable eyes and simple planes while giving the bridge, lips and cheeks enough form to survive rotation. Aim for fighting-game polish in an original semi-stylized design. |
| Contrast and individuality | Check a small monochrome silhouette, then restore color. Try everyday tailoring, dramatic noir and supernatural shapes as independent options. Keep expressive male characters and other builds in scope for the same controls. |

## Round 13 | A short, repeatable action test

The 12D checkpoint is `927f7de`. Its review reported 146 passing tests and both builds passing. Two movement problems remain. In-place sole travel cannot establish foot planting. Measure planted-foot displacement with actual actor translation and check movement speed against stride. Reproduce the third-person turn that cropped the head and feet. Fix and verify both before accepting the encounter. Neither prevents face work.

Proposed first loop in existing Playtest: load the edited character, approach one opponent, dodge a telegraphed attack, land a strike, see a hit reaction and reset. Preserve the recipe on return to the editor. Judge timing, reach, facing, foot contact and camera readability. Skip campaign, dialogue, inventory and world generation. Reuse the canonical rig and shared runtime. Research a specific missing technique before writing a new subsystem.

## Optional later use | A playable storybook

The owner imagines many casts and moods, including comedy, romance, suspense, dance and action. Dispatch illustrates the feeling of responding as yourself in an established role and enjoying the company of a cast. Othercide illustrates attachment through silhouette, contrast and atmosphere. These are separate artistic references.

A future scene could store actor recipes, position, rotation, pose, hand placement, gaze, expression, camera, lighting, dialogue and sound cues. Duplicate a beat, change a few poses, then cut to the next composition on input. Keep rain, lights, particles and ambience running. Allow limited camera orbit like a pop-up book. Reserve full animation for moments that benefit from it. Return control to gameplay when appropriate.

The same pose and gaze tools could serve a fighter's idle stance, a reaction shot or a comic pause. Build them first when they improve an actual character or interaction. A useful measure of progress is the time from an idea to a visible, playable result.
