# Art direction • Give Vesper a point of view

[Run brief](README.md) · [Tracker](TRACKER.md)

## Read the four images separately

**R4 gives the drawing.** The eyes make a long, narrow wedge under an emphatic upper lid. The dark brow turns inward and the near red iris looks through the fringe. The lower edge of the eye almost vanishes. The light side of the nose has a short angular mark. A narrow, curved mouth line ends in a tiny upward hook. The darkest part of the mouth is the meeting of the lips. The lower lip catches one small warm accent. A tipped chin, asymmetry and direct gaze make the smile feel aimed at someone.

**R3 gives the performance.** Across the platform the first read is a tilted dark bob, a face angled slightly down, a hand held loosely under red droplets, one leading hip and the long sweep into the boots. Her eyes come back toward the viewer. Keep that relationship between target, chin and posture when reducing detail. The cold light outlines the outside of the hair and shoulders. The face remains warm and legible. The rain, city and HUD are environment context.

**R1 gives the light.** In the left figure the pale facial plane stays remarkably quiet beside the dark hair. A few dark marks describe the lids, nose and small mouth. In the center the head nearly disappears into the hair, leaving bright eyes, lip accent and rim. On the right a handful of connected black shapes describe the cast shadow and hair against white. Sparse texture lives on the fabric. Reproduce all three treatments on one unchanged 3D character with the same pose and camera. Preserve the differences between the three treatments.

**R2 gives a contrasting personality.** The bright violet eye motifs and wide triangular grin are the center. A white forelock splits the dark hair and frames the face. The high twin tails, spiked ruff, puffed shoulders, narrow diamond corset, projecting layered skirt, mismatched legs and lace-up heels form a sequence of widening and narrowing shapes. The grin belongs to this character. Retain the quieter Vesper.

## What to change in the current portrait

Use the previous Lab neutral and the actual editor after reopening as baselines. Look at each at 100%, then shrink until the face is roughly 80 pixels tall. The current white eye wedges, round centered dots, repeated highlights, heavy black liner, parallel brow arches, dark nostril bar and outlined lipstick all compete at the same strength. Fix the hierarchy in the following studies.

### Study A — the drawing in flat color

- Hide hair and disable specular, rim, texture noise, bloom and idle movement. Flatten skin to one mid-light value. Check the drawing at front, slight down-tilt and three-quarter. Keep the neutral and smirk visible side by side.
- Set one focal point in front of her. Both eyes attend to it. Let the top of each iris disappear under the upper lid. Leave enough lower edge variation that her gaze feels directed. Use a dark wine iris with a small lighter inner plane and a narrow dark pupil. Try one tiny, consistently directed catchlight. Compare to a version with no glint.
- Put the main line weight in the outer third of the upper lid. Taper toward the tear duct. Break the lower contour, keep a small outer accent and tint the sclera slightly toward the local skin shadow. Preserve a clear inner corner. Tune the outer wing independently of eyeball rotation.
- Replace the even rainbow arch with a brow that has a deliberate start, a clear angle and a tapered tail. Preview the brow under the eventual fringe. Reduce any permanent angry furrow. Quiet confidence should survive removing one brow accent.
- At the mouth start with a single dark, tapered separation. Use a small upper color plane, a muted lower plane and a tiny off-center accent only where the light supports it. Try a flatter bow and thinner top lip. Fade the outside edges into skin. Keep openness expressive without exposing a black oval at rest. Inspect the actual mouth seam on the mesh with the artwork half transparent.
- Give the nose one small, directional wedge or a short value change. Let the silhouette do the work in profile. Look for an extra painted shadow plus a mesh shadow at the same spot. Remove the duplication. Preserve nose projection and readable jaw and chin in profile.
- Capture two genuinely different proposals. A uses nearly line-only lips and a quiet gaze. B uses a wine lower plane, a tighter upper lid and a slightly lifted corner. Use the same head, camera and light. Choose by comparison with R4 and keep the reasoning in the tracker. Use the chosen design in the normal preset.

### Study B — the expression

| Moment | Direction | Reject when |
| --- | --- | --- |
| Composed | Slight upper-lid overlap, focused pupils, easy brows, lips together | Both pupils stare below the target or uniform white circles dominate. |
| Notice | Eyes find the target first. Head follows with a slight dip and turn. | Iris travels onto the skin or both eyes visibly diverge. |
| Knowing smirk | One corner rises, the cheek and lower lid on that side lift a little, the brow responds less. | A steep hook, raised pair of brows or widened eyes reads as surprise. |
| Casting | Fix gaze just past the raised hand, angle the brows and tighten the mouth slightly. Keep the near eye visible under hair. | Looking at the floor, eye hidden by fringe, unrelated grin or stiff mannequin pose. |
| Release | Small blink, ease the jaw, return to composed. | Snapping through neutral, duplicated liner, severe mouth distortion or a loop that resets visibly. |

Aim for a 4–6 second evaluation clip with a short hold at each extreme. Allow a small head turn into profile and back in a second clip or frame strip. Use current pose and motion controls. Keep the default gaze stable when the camera orbits. Make automatic motion pausable and deterministic for captures. Check expressions manually with auto motion off. Separate saved expression, transient performance and camera framing.

### Study C — silhouette and material

- **Vesper hair.** Match R3/R4's short, full, side-swept wavy silhouette. Break the blunt straight fringe into a few tapered locks. Show one eyebrow and let the other peek through. Give the crown a lift, shape the S-curve by the cheek, turn the ends out near the jaw and keep the nape fitted. Use existing editable HairMesh or groom controls where they give the silhouette. Preserve Shibu as a selectable style. Remove hard cap borders, holes, floating strands and square tips in the chosen look. Use selective graphic shine on a few masses.
- **Vesper outfit.** The red diagonal should run from the high hip through the waist into the neckline. The top has a shaped sweetheart edge. Separate wine shadow, crimson mass and thin bright slashes. Preserve the exposed shoulder line, long gloves, hip openings, tall fitted boots, lifted wrist and hand-bound effect. Evaluate silhouette without VFX, then check the effect during the cast.
- **Violet Harlequin.** Keep the skin charcoal with enough value separation to see the jaw. Give the eyes luminous violet star shapes, tiny lower lash spikes and brows that frame a mischievous stare. Shape the grin with tapered corners and teeth clipped inside a curved opening. Reduce tooth detail at distance. Use a white face-framing pair of locks and high tied sweeping twin tails. Follow R2 for the wardrobe. Inspect front, side and back, especially the ruff against the chin and the sleeve-to-glove transition.

## Review with the owner's eyes

Use four questions on every comparison. Where do I look first? What is she looking at? What is she about to do? Can I still tell who she is at gameplay scale? Record the visible reason for each judgement and the next change it led to. A technically symmetrical dead stare fails. A deliberately asymmetric smirk can pass. Keep the strongest rejected portrait and the selected one side by side. Label generated runtime captures, reference images and any diagnostic overlays clearly. Keep all proof free of painted corrections.
