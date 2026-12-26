# Helium High • Execution and visual review

[Start here](README.md) · [Run ledger](TRACKER.md)

## Operating rules

Work within CharacterDojo on this integrated outcome. Use the existing editor, shared runtime, native recipes and current project format. Apply workspace and repository instructions. Check actual ownership where a file has concurrent edits. Preserve pre-existing changes and limit each diff to its intended behavior. Never reset, stash, clean, stage or commit. Keep WrenchGUI and all other sibling checkouts read-only. Use existing tooling. Keep all reference images as local authoring material.

The previous run was based on 76a8834 with extensive uncommitted changes, including editor and face implementation and the earlier brief. The current working tree is the source to inspect. A clean checkout of that commit alone would lose the work being improved. Run git status -sb and git log -1 in CharacterDojo, inspect affected diffs and identify new untracked source files. Record the current versions and any active overlap. Read instructions for affected directories and confirm available workspace paths. Never replace the owner's working state with an earlier revision.

As the single integration owner, run broad verification when safe under AGENTS.md. If another integration task owns shared outputs, run focused checks and prepare a conflict-free verification route or record the unavailable shared checks. Avoid replacing a working package installation on a shared Windows/WSL volume. Check the existing Node platform, pnpm scripts, native binaries and local WrenchGUI first. Keep captures, temporary capture harnesses, copied test projects and logs in one unique temporary run folder with absolute links in TRACKER.md. A fixture needed for a focused regression should follow the repo's fixture policy.

## Execution loop

| Checkpoint | Deliverable | Proceed after |
| --- | --- | --- |
| A · Observe | Actual Regular Human and Vesper baselines, clothing reproduction on two hosts, four references inspected, initial test results | A known input file and repeatable camera/view sequence exist. |
| B · Attach | Stable five-pin mouth on both heads, then paired eyes, brows and nose, plus editable Step 2 pins | Deformed head sweeps and profile show the live drawing follows meaningful features. |
| C · Draw and light | Two minimal face proposals, an early flat skin pass and the selected Vesper neutral and smirk | The same character reads as intentional in flat color, under hair and at small size. |
| D · Perform | Targeted gaze, blinks, expressions, bob and full-body gesture | The head turn and cast maintain an engaged gaze without clipping. |
| E · Style | Three R1 looks and two red looks, part lighting, switch/restore and persistence | The triptych uses one identical project, and the light sweep remains clean. |
| F · Refit | Reproduced wardrobe problem resolved in the normal editor, anatomy and procedural parity, Vesper outfit refined | A user can add, edit, reorder, refit, remove, save and reopen actual clothing. |
| G · Original character | R2 starter with distinct face, hair and editable outfit | A fresh project can be authored, saved, reopened and played, including a real cross-character refit. |
| H · Integrate | Regression checks, matched images, runtime parity, motion and recorded performance | Every row below has a result, evidence and any concrete blocker. |

Use the above order as a default. Run the initial clothing diagnosis in A. Move isolated work earlier when a defect blocks another view. If the light is hiding the facial work, implement a minimal first lighting study during B. Persist progress after each checkpoint. After any failed visual check, isolate the variable, make a measurable correction, rerender the same capture and compare. Carry forward the better variant. Avoid adding controls to conceal an unresolved default.

### Evidence conventions

- Create subfolders for baseline, binding, portraits, light, wardrobe, projects, motion and verification. Include a small human-readable index mapping each image or clip to its project, camera, pose, view size, hair state, look, light, expression, detail and elapsed time. Link the originals and selected contact sheets from the tracker.
- Freeze frame time, gaze target, automatic blink, exposure and camera when evaluating one change. Record camera position, projection, target, FOV or ortho bounds, pixel ratio and viewport dimensions. Use a fixed 1280×800 or larger viewport for principal comparisons. Take portraits, full body and the actual Playtest camera. Include one editor-window view with controls, plus unobstructed actual viewport output.
- Compare the current Vesper preset against the new Vesper at the same camera. Include a genuine unchanged Regular Human before any visual edit and matched after. Label a new character, new pose or changed lighting. A different zoom can be included as an additional portrait. Keep all results rendered directly by the app. Avoid baked imagery, retouching or a separate pretty demo.
- Inspect actual images with an image viewer. Record the strongest improvement and the worst remaining artifact. Capture failures before correction. Use the four references as the judge for shape and tone. Keep geometry diagnostics separate from the final art. If exact reference files are missing, record the missing names and complete all tests possible from the written brief.
- Prefer an in-engine clip for changes over time. If video capture is unavailable use a labeled time sequence from deterministic frames. Deliver a 4–6 s gaze and smirk, moving light and head turn, and the wardrobe in motion. Include a full-body casting pose without the effect and the same frame with the effect.
- After each significant pass, update TRACKER.md. Record the current project and settings, changed files, commands, actual failures, evidence paths, open items and next action. Recheck the file after context compression. Limit repeat attempts when the same environmental obstruction persists. Switch to independent work and revisit with a different supported method.

## Reproducible tests

**Before source edits.** Confirm the observed project and available scripts. Run the affected tests first. The prior review had 21 passing face and anatomy tests and two failures in the older procedural iris color and boot overlay diagnostics. Check them against the live baseline. Treat a failure's cause as open until reproduced. Preserve the expected artistic color or geometry invariant until the intended behavior is clear. Avoid loosening unrelated tests for a green report.

```sh
pnpm exec vitest run src/engine/face/__tests__/dynamicFace.test.ts src/engine/anatomy/anatomy.test.ts
pnpm exec vitest run src/engine/procedural/wardrobe.test.ts src/engine/procedural/wardrobeAuthoring.test.ts src/engine/procedural/wardrobeRings.test.ts
pnpm exec vitest run src/engine/procedural/vesper.test.ts src/engine/body/__tests__/footGeometry.test.ts
```

**During edits.** Run affected files and any new focused suites. Pin tests should have independent expected coordinates. Add tests for topology mismatch, mirrored seam and blink, wardrobe attachment/visibility, layer ordering, lighting restoration, character isolation and real serialization. Do not equate schema validity with a visible face or fitted dress. Verify runtime errors, warnings, shader compile output, texture availability and missing assets in the browser.

**Final integration.** Inspect package.json for changed scripts. Use the following in a compatible environment with exclusive access to shared build outputs. Record exit status and failure locations. Run the relevant checks again after fixes, including changes made after a screenshot.

```sh
pnpm run typecheck
pnpm test
pnpm run build
pnpm run build:runtime
pnpm run build:player
pnpm run verify:player
```

### Authoring round trip with real comparisons

1. Use the normal editor to create Vesper. Frame the face, hide hair, drag the right mouth corner and change tilt and lip fullness. Record the neutral recipe, then the edited values. Undo once and compare the actual field to the previous value. Redo and compare it to the edited value. Exercise a canceled drag as well.
2. Alter chin and jaw, switch head detail, restore hair, select smirk as saved expression and preview a different expression temporarily. Pick Crimson Ink, change the gloved arm or neckline and layer visibility. Export through the UI into an empty run-specific folder. Identify the freshly created download by path and timestamp. Parse it and record a compact summary.
3. Launch a new browser context with empty storage. Load that exact export through the UI. Assert the displayed character and values after import, then export again and compare normalized authored fields. Exclude only documented volatile metadata. Compare actual pin locations, eyelid values, saved expression, authored head, hair, outfit order, fit settings and look. Verify temporary selections and hidden hair were cleared. Do the same for Violet Harlequin with one adjusted garment and a different expression.
4. Open an existing older anatomy save, an older procedural face, a symbolic preset, Regular Human and an illustrated character. Compare old hair source, head settings, style, face-enabled choice and garment state. Test an invalid reference to a pin, an incompatible map and an invalid wardrobe edit. Confirm the current project can be recovered, with no silent corruption or arbitrary guessed indices.
5. Play the reopened characters. Check both cameras, walk and turn in each, pause and resume, return, edit and repeat. Observe the actual position or pose change during input. Verify the default expression when the face is visible. Check material restoration after clay and studio switches. Confirm viewport and gameplay controls regain focus after a command or pin drag. Label physical versus simulated controller checks.

### Performance and lifecycle

Record hardware or software renderer, resolution, quality, warm-up, sample duration and character. Measure frame time median and p95, draw calls, rendered triangles, textures and geometries at rest and during a consistent turn. Inspect face update cost and wardrobe refit latency separately. Capture a baseline before changing anything. Use the same settings for the final costs. Compare gameplay and hero detail. Keep the current detail control editable.

Repeat 20 times in a controlled loop where practical. Alternate head detail, face preset, wardrobe visibility, style and Playtest return. Let disposal settle before measuring again. Look for monotonic growth, repeated proxy builds on gaze inputs, a full rig rebuild on face edits, leaked event handlers or an increasing number of materials. Profile a genuine cause before optimizing it. Treat a repeatable frame-time increase above 10% at the same workload as a reason to investigate. Report the cost of the new outfit separately from like-for-like measurements. Hardware results remain pending when only software WebGL is available.

## Final review

| Evidence bundle | Pass condition |
| --- | --- |
| 01 · Baseline and comparison | Actual Regular Human matched before/after, prior Vesper editor vs current under identical settings, editor and Lab parity with the same recipe. |
| 02 · Landmark contact sheet | Generic and planar bindings under shape extremes, three effective detail settings where supported, pin edit, wireframe, seam and eye close-ups, both profiles, measured error and worst case. |
| 03 · Expression sheet and sequence | Two distinct studies, selected neutral and smirk, hair on/off, one blink, gaze, smile and speech, front and turning. Expression matches R4's intent at normal and small sizes. |
| 04 · Lighting proof | R1 triptych in one fixed pose, R3/R4 comparison, key sweep, clay restoration and moving turn. No distracting nose bar or bumpy cheek islands. |
| 05 · Clothing diagnosis | Repro steps and saved example, exact failure cause, ordinary editor controls visibly affect both hosts, fit after motion and proportions, one transferable piece. |
| 06 · Two characters | Reopened native files for Vesper and Violet Harlequin, full turnaround sheets, expressive portraits, moving outfits, close detail of the silhouette-defining pieces. |
| 07 · Persistence and play | Actual field comparisons across undo/redo and clean reload, older projects, malformed-data recovery, Playtest enter/exit twice, observed motion, preserved expression and style. |
| 08 · Quality record | Commands and results, fresh browser errors, measured performance and disposal behavior, unverified conditions and open art decisions. |

**Stopping rule.** Mark a row verified only when its required evidence exists and has been inspected. Mark failures and blocked rows with the failed view or command and a concrete recovery action. If the environment blocks a check, attempt a safe equivalent and state its limits. If no further authorized in-scope progress is possible, deliver the working pieces and truthful incomplete status. Do not claim owner approval. Leave the latest tracker current for the next /goal run.
