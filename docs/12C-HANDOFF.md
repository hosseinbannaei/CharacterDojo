# CharacterDojo after Round 12C

**Pause point.** Round 12C integration was reported complete. The manager approved 12A and 12B. Final acceptance of the integrated creator remains open. The earlier next step was Round **13**, the playable encounter. The owner wants to finish face authoring, evaluate Humanoit together and build an original benchmark character first. See the [roadmap](CREATOR-ROADMAP.md) and [research plan](RESEARCH-PLAN.md).

## Recover the working state

Read [working rules](../AGENTS.md), [NEXT](NEXT.md), the relevant [V1 contract](CHARACTER-CREATOR-V1.md) section and [art direction](ART-DIRECTION.md). The suite has independent repositories. Run these inside CharacterDojo before editing.

```powershell
git status --short --branch
git rev-parse HEAD
git log -3 --oneline
git diff --stat
```

At review, main pointed to `777aece`. **Round 12 lived in the working tree. A checkout of that commit alone omits it.** Check untracked files too, including footGeometry.ts, its tests, foot-preview.html, perf-benchmark.html and both harness source directories. If they are missing, reconcile the workspace with the owner before assuming a regression. Preserve concurrent edits. Only work on assigned files. Do not stage, reset, stash or commit others' work.

| Checkpoint | What changed |
| --- | --- |
| 3280bf1 | Midnight Duchess, hands and profile |
| fbc16d0, rounds 9–10 | Continuous knees and elbows, blink and gaze, sleeve welds and selective material changes |
| 777aece, round 11 | Layered tapered bob and directional hair highlights |
| 12A | Restrained smile and brow asymmetry with neutral restoration |
| 12B | Sculpted feet, ankle transitions and bare/boot geometry |
| 12C | Integrated preview, live smile, revised walk and multi-actor benchmark |

The Antigravity manager conversation was `3b052980-8f18-4dba-b502-1e4d85e811ca`. Its last approval preceded the separate 12C report. No chat access is required to resume. Evidence links below require the sibling RetroStudy checkout.

## What the controls actually do

- [Step 2](../src/components/steps/Step2FaceMask.tsx) edits the illustrated face recipe. [Face assembly](../src/engine/procedural/face.ts) applies expression changes to the projected features. [Expression controller](../src/engine/face/faceExpression.ts) supports a continuous weight alongside automatic blinking and gaze.
- **Duchess 12C** is an opt-in preview, off by default. It does not select Midnight Duchess. Select the preset separately. **Smile** sends 0 or 1. Switching preview off clears the [UI-only state](../src/store/useCharacterStore.ts). A saved recipe does not store the smile.
- [Viewport](../src/components/Viewport3D.tsx) and [Playtest](../src/components/Playtest.tsx) repeat the enhanced body options. The [runtime](../src/engine/procedural/runtime.ts) exports RECOMMENDED_BODY_OPTIONS and the [benchmark](../src/perf-benchmark/main.ts) uses it.
- [Walk motion](../src/engine/motion/proceduralMotion.ts) changes hip height and ankle pitch in the shared evaluator. Check ordinary actors with preview off too. The [foot test](../src/engine/body/__tests__/footGeometry.test.ts) checks triangle deformation and logs minimum height at three poses. It does not assert walking contact or establish freedom from sliding.

## Evidence and limits

The [12C report](../../RetroStudy/research/reviews/12C/results.md) records 145 passing tests in 34 files, plus successful editor and runtime builds. These are prior results. The subsequent review inspected code and captures without rerunning the suite.

| Evidence | Review finding |
| --- | --- |
| [Neutral](../../RetroStudy/research/reviews/12A/after_duchess_front_neutral.png), [smile](../../RetroStudy/research/reviews/12A/after_duchess_front_expr.png), [turn](../../RetroStudy/research/reviews/12A/after_duchess_three_quarter_expr.png), [profile](../../RetroStudy/research/reviews/12A/after_duchess_profile_expr.png) | Strong graphic identity. The nose nearly vanishes head-on, eyes and lips read flat, and the jaw and reflective hair look angular. These are art judgments from the 12A harness. |
| [Heel strike](../../RetroStudy/research/reviews/12C/after_duchess_bare_heel_strike_side.png), [passing](../../RetroStudy/research/reviews/12C/after_duchess_bare_passing_side.png), [toe-off](../../RetroStudy/research/reviews/12C/after_duchess_bare_toe_off_side.png) | Improved sampled contact. Boot base geometry still uses skin tint. Review a moving cycle before tuning materials or motion. |
| [Editor](../../RetroStudy/research/reviews/12C/editor_12c_on_smile.png), [third person](../../RetroStudy/research/reviews/12C/playtest_tp_12c_smile.png) | Both show Shadow Warden. They demonstrate control visibility but leave the illustrated face unverified in the actual editor and Playtest. |
| [Eight actors](../../RetroStudy/research/reviews/12C/bench_8x_iso.png), [raw results](../../RetroStudy/research/reviews/12C/perf_benchmark.json) | RTX 3070, 1280×720, eight walking Duchesses. High detail reported 106,724 triangles, 474 calls, 3.50 ms median and 4.58 ms p95. Low detail reported 2.90 ms median and 3.48 ms p95. |

The benchmark times actor updates and rendering with a WebGL finish call in a dedicated scene. It does not measure a complete game frame. Keep the hardware, actor count, camera, detail, resolution and timing method with future comparisons.
