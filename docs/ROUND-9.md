# Round 9 | Movement and expression

Keep the front-view identity of Midnight Duchess. Judge progress on a walk cycle and a close-up turn. Start A and B in separate Neon Medium chats, then run C alone. All paths below are relative to CharacterDojo. Open WrenchGameSuite to see the local research. Follow AGENTS.md and [art direction](ART-DIRECTION.md).

## What the research changes

- [Anatomy](../../RetroStudy/research/anatomy/REPORT.md) — Compare the bottom row of the [knee bends](../../RetroStudy/research/anatomy/renders/sheet_bend_knee.png) with the angular folds in the [elbow bends](../../RetroStudy/research/anatomy/renders/sheet_bend_elbow.png). A modest number of well-placed loops can carry a bend. The reported retention metric measures distance to a pivot, not true volume. Treat blend widths as experiments. In our code, authored parts get rigid weights in procedural/body.ts. Switching topology to continuous bypasses the authored guide. Preserve the guide.
- [Face](../../RetroStudy/research/face/REPORT.md) — [Chie's asymmetric lids](../../RetroStudy/research/face/renders/sheets/expr_p4d_chie_morphs.png) and the [blink and phoneme sheet](../../RetroStudy/research/face/renders/sheets/expr_low_poly_girl_blink_phonemes.png) show two ways to retain identity through expression. Start with motion on the existing projected artwork. The head already has faceNormalBlend. Defer new bones, shader consolidation and projection grids until measurements justify them. The proposed CPU timing is an estimate.
- [Rendering](../../RetroStudy/research/rendering/REPORT.md) — Compare [painted 2B](../../RetroStudy/research/rendering/renders/2b_crossover_closeup.png) with [palette 2B](../../RetroStudy/research/rendering/renders/2b_toland7_closeup.png). Both are near 4,000 triangles. The unlit views retain different levels of detail. The meshes differ and lighting was reconstructed, so isolate material changes on our own geometry. [Lucina's hair](../../RetroStudy/research/rendering/renders/lucina_hair_only_head.png) shows the value of tapered overlapping shapes. Verify actual low and high counts before adopting the report's hair budget. Assembly selects detail from the recipe.

## Shared review rules

Check HEAD and status. Preserve concurrent work. Use original code and procedural data only. Keep references and comparison tools outside runtime assets. Use separate temporary capture folders. Capture Regular Human baseline and label each other preset. Match pose, camera, lighting and scale. Report changed files, measured costs, linked evidence, tests and uncertainties in five bullets or fewer. No commits. A and B run targeted tests only. If another file is needed, describe the integration change for C.

## 9A | Knee continuity

> Implement an opt-in knee experiment for the authored human path. Read the anatomy report and inspect the knee sheet. Own src/engine/body/compiler.ts, src/engine/procedural/body.ts, new knee helpers and dedicated tests only. Use port 5184. Expose a narrow optional build parameter for a temporary comparison harness, default off. No saved schema changes. Demonstrate on Elegant Human with the Duchess outfit and on Regular Human. Preserve the other side as a control during development.
>
> Diagnose caps, mismatched rings, lighting normals and outline seams separately. Join thigh and shin at the knee with compatible boundary rings and no internal caps. Try a three-ring transition with normalized thigh/shin weights. Ensure body.ts preserves generated weights. Keep bind pose, bone order, materials, region selection and ankle/hip attachments intact. Leave the existing continuous mode, Doll, fractured and detached variants alone. No clothing or shader edits.
>
> Compare front and side at 0, 45, 90 and 120 degrees, with clay, wireframe and Noir outlines on/off. Show a walk contact and passing pose. Test for open seams, invalid weights, interior caps, collapsed triangles and rest-pose drift. Report triangle delta and any clothing intersections. A smooth still with a pinched bend fails review.

## 9B | Blink and gaze

> Implement a reversible blink and gaze experiment on the existing Illustrated face. Read the face report and inspect both expression sheets. Own src/engine/procedural/face.ts, the face creation/update/disposal lines in src/engine/procedural/assemble.ts, src/engine/face/illustratedFace.ts and new face helpers/tests only. Use port 5185. Provide a transient preview control in a temporary harness with deterministic time and a neutral reset. Keep existing saves and default behavior unchanged.
>
> Preserve the Duchess's eye shape and eyeliner. Move upper and lower lids toward a curved closed lash line. Clip iris, pupil and highlights to the aperture. Add restrained lateral gaze and a single-eye wink. Keep features seated through a head turn. Reuse buffers and cached surface information. Avoid per-frame raycasts, scene rebuilds and allocations. Keep the canonical rig, skull, shaders, store and editor UI unchanged. No speech system yet.
>
> Show open, half, closed, reopened and side-glance frames at front and three-quarter angles. Check the far eye in profile. Test zero, one, two and three eyes, asymmetry, pupil-less eyes, pause and neutral restoration. Leave symbolic presets static unless explicitly opted in. Measure steady-state update time, mesh count and draw calls before and after on the same device.

## 9C | Integration and decision

> Start only after A and B finish. Review their diffs and captures. Connect the accepted experiments to a single opt-in Duchess preview in the normal editor and Playtest paths. Keep prior projects visually stable. Preserve selection, symmetry, disposal, pause and save/reload. Test both knees and the face together under Noir and Painterly in idle, walk, run, turn and both cameras. Compare the same walk frames against the baseline at full size and 150 pixels tall. Check Regular Human, Elegant Human, Doll, Shattered and a legacy fixture. Run pnpm test, pnpm run build and pnpm run build:runtime. Report failures and costs honestly. Leave unaccepted features disabled. Do not start broader shader or joint work.

## After review

1. **Round 10** — If the knee passes in motion, adapt it to elbows. Test sleeves and grip. Study shoulders separately because the arm rotates on multiple axes. In parallel, compare one warmer skin shadow and softer internal outlines on unchanged geometry. Keep the outer silhouette.
2. **Round 11** — Compare the existing bob with tapered locks and darker roots under the same lighting. Measure both detail settings. Keep the option with better profile and rear readability and no exposed scalp.
3. **Round 12** — Try one restrained brow and mouth expression. Revisit feet and ankles in the walk cycle. Profile several characters together before investing in GPU hair dynamics, ambient occlusion baking or a unified face shader.
