# Neon Medium | Copy-ready assignments

Open **WrenchGameSuite** in Antigravity. Use a fresh chat for each assignment. Paste the starter below, replacing **9A** with the task ID you want. The chat reads the details from this file.

```text
Work in CharacterDojo. Read AGENTS.md, docs/NEXT.md, docs/ROADMAP.md and
docs/NEON-PROMPTS.md. Execute task 9A from NEON-PROMPTS.md, including
the shared rules. Check for existing work before editing. Implement and
verify the task, then return the evidence in five short bullets.
```

## Shared rules for every chat

Read docs/ART-DIRECTION.md. Check Git status and HEAD. Keep other chats' edits. Work only on your assignment. Use original procedural assets and the shared editor/runtime path. Preserve existing saves, presets and the 19-bone rig. Leave commits and pushes to the owner.

For rounds 9, 10 and 12 run A and B concurrently on ports 5184 and 5185. Run C alone after both finish. Round 11 runs A then B then C, all sequentially. Round 13 runs alone. Run commands from CharacterDojo. Save matched captures and a short results.md under ../RetroStudy/research/reviews/<task-ID>/ so the next chat can find them. Label preset, camera, lighting and pose. Use targeted tests during A/B. Flag shared edits for C.

**Every C task and Round 13** must review the round's results, resolve integration issues, verify old saves and a fresh UI export/reimport, and run pnpm test, pnpm run build and pnpm run build:runtime. Compare Noir and Painterly in both cameras. Report failures and missing checks honestly. Never silently enable an unsuccessful experiment.

## Round 9 · Parallel

**9A — Knee.** Execute 9A in docs/ROUND-9.md, including its scope and evidence requirements. Preserve the authored body guide. Compare one blended knee against the untouched side at 0°, 45°, 90° and 120°. Check the silhouette, internal caps, skin weights and outlines.

**9B — Face.** Execute 9B in docs/ROUND-9.md. Demonstrate blink, wink and gaze on the existing illustrated face, including asymmetric and pupil-less eyes. Show open, half-closed, closed and restored frames. Preserve the neutral face.

**9C — Integration.** Execute 9C in docs/ROUND-9.md. Check both knees and the face together on Midnight Duchess. State whether the knee is ready to extend to elbows. If it fails, identify the smallest correction and repeat 9A before 10A.

## Round 10 · Parallel

**10A — Elbows.** Read ../RetroStudy/research/anatomy/REPORT.md and inspect sheet_bend_elbow.png. Own body compiler, joint helpers, procedural/body.ts and related tests. Apply the accepted knee approach to the elbow with elbow-specific weights. Preserve wrist rotation, open hand and grip. Compare bare and sleeved bends, including a held prop if available. Flag garment issues for C. Leave shoulders alone.

**10B — Materials.** Read ../RetroStudy/research/rendering/REPORT.md and compare the two 2B close-ups. Own engine shader files and tests under src/engine/shaders/ only. On unchanged geometry compare the baseline, warmer skin shadows, and softer internal outlines separately. Retain the outer silhouette and dark fabric detail. Test pale and dark skin, daylight, dusk and Clay. If material identification needs upstream changes, document the exact wiring for C. Avoid a full shader rewrite.

**10C — Integration.** Connect the approved material controls and elbow work. Resolve demonstrated sleeve clipping and check idle, walk and attack. Verify intentional Doll seams, Clay reset and outfit readability at 150 pixels. Record draw-call and triangle changes.

## Round 11 · Sequential

**11A — Bob geometry.** Inspect the Lucina hair sheet in the rendering report. Own src/engine/hair/ and src/hair-preview/. Measure current low and high geometry first. Prototype the Duchess bob with overlapping tapered locks, fewer blunt tips and a less regular hairline. Preserve scalp coverage, bangs and existing hair recipes. Compare front, side, rear and head turns with identical lighting and motion disabled.

**11B — Hair shading.** Use the selected 11A geometry. Own hair materials, hair compiler attributes and their tests. Inspect how hair is actually shaded before editing. Try darker roots and one directional highlight following each lock. Compare each treatment separately on platinum and dark hair, then check moving highlights. Avoid changing skin, clothing or physics.

**11C — Integration.** Load the selected bob in editor and Playtest. Check scalp gaps, eye visibility, back-of-neck clearance and motion during turns at both detail levels. Confirm other hairstyles still load. Keep the simpler option if the extra cost buys no visible improvement.

## Round 12 · Parallel

**12A — Expression.** Own src/engine/face/, src/engine/procedural/face.ts and dedicated tests. Add one temporary, reversible expression using subtle brow movement and a slight asymmetric smile. Provide deterministic preview controls in a test harness. Blend with blink and gaze. Verify missing brows, hidden lips, extra eyes and exact neutral restoration. Leave assembly to C.

**12B — Feet.** Own foot-specific body helpers, body compiler and dedicated tests. Inspect heel, arch, toe volume and ankle continuity from the side and rear. Compare bare and boot modes through heel strike, passing and toe-off. Preserve rig and floor height. Separate mesh problems from animation sliding. Report animation fixes for C.

**12C — Integration and performance.** Connect expression controls to the preview and check feet in motion. Compare 1, 4 and 8 moving characters on the same machine at fixed resolution and camera. Record median and 95th-percentile frame time, draw calls and triangles after warm-up. Use 16.7 ms as a provisional 60 fps target. Identify the biggest measured cost before proposing optimization.

## Round 13 · One chat

**13 — Playable encounter.** Use the existing Playtest arena. Add an opt-in encounter with Midnight Duchess and a contrasting original NPC assembled from existing recipes. Approach, trigger one interaction, show a readable reaction, then reset. Preserve free movement and both cameras. Keep the scene small. No new world editor, inventory or combat framework. Record a short playthrough or matched sequence of frames. Recommend one next gameplay improvement.
