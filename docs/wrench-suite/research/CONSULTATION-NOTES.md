# Consultation Notes

Local bridge: AIConsultant at `http://127.0.0.1:19876`, pinned tabs `gemini-1` and `chatgpt-1`. The MCP `consult_cloud` tool aborts around 120 s and cancels long generations, so this workspace uses `tools/bridge-ask.mjs`, which talks to the bridge HTTP API directly with a 900 s timeout and writes every answer to `docs/research/raw/`.

## Transcripts captured

| When (UTC) | Target | File | Notes |
| --- | --- | --- | --- |
| 2026-12-12T21:12 | gemini-1 | `raw/gemini-kernel-anatomy-*.md` | Kernel algorithms + PS1 anatomy cheat-sheet + render unification (full text) |
| 2026-12-12T21:12 | gemini-1 | `raw/ping-*.md` | `BRIDGE_OK` connectivity check |

## Earlier consults (summarised; raw transcripts predate the docs folder)

### Gemini — architecture critique + kernel/topology

- Keep final geometry **non-indexed** for GLB/skinning compatibility, but build internally welded for normals/outline.
- Replace fan caps with pole-free inset constructions.
- Add multi-profile morphing and 3D spine sweeping.
- Separate `_outlineNormal` from shading `normal`.
- Blueprint v2: `styleGen` + `generators[]` + `modifiers[]`, with v1 migration.
- Top improvements: outline normals, caps, multi-profile, UVs, crease smoothing, RMF, sockets, LOD.
- Two-week milestone shape: kernel → presets → weapons → cloth → hair.

### Gemini — weapons + clothing

- Weapons: shared core ops (RMF sweep, extrude2D, revolve, 1-segment bevel, face inlay without booleans), descriptor with assembly components, sockets (`grip.R`, `grip.L`, `muzzle`), analytic colliders, LODs, merge per zone.
- Budgets: 200–350 tris for daggers/pistols; 350–650 for swords/axes/maces/bows/shields; 500–900 for spears/halberds/staffs/rifles/crossbows.
- Clothing: offset shells for fitted pieces; single-sided quad panels for flowing pieces; CPU XPBD fixed 1/60, distance + bending, pin weights, capsules vs 19-bone rig, seeded wind, deterministic sidecar; 180–240 particles ≈ 0.25–0.45 ms/frame.
- Hair recommendation was deferred to a later prompt.

### ChatGPT — triangle budgets

The only complete ChatGPT visual response captured was a bar chart of nominal triangles:

| Slot | Tris |
| --- | --- |
| Upper arm | 230 |
| Forearm | 230 |
| Hand | 450 |
| Upper leg | 275 |
| Lower leg | 250 |
| Foot | 300 |
| Torso | 700 |
| Pelvis | 450 |
| Neck | 120 |
| Head | 675 |
| **Total** | **3680** (body only) |

These are *nominal* targets, lower than the current default presets because the chart excludes caps/overlays. They are useful as LOD1 targets.

## Gemini kernel answer — key numbers adopted

- Crease range 35°–42° for 6–12-gon lofts; 6-gon radial facets are 60°, 8-gon are 45°.
- Pole-free cap: one inset ring + zigzag closure, `3N-2` triangles, max valence 4.
- Outline normal: all-angle welded sum, independent of crease/hard groups.
- Multi-profile: arc-length resample to common even N, landmark align at front centerline.
- RMF frames with up-vector fallback when `|T·up| > 0.9`.
- UV: u around arc length, v root→tip; caps clamped.
- Suggested attributes: `_outlineNormal`, `_zone`, `_ao`.
- Skinning mitigations: bend clusters, socket skirts, `_boneHint`, `_rigidBone`.

## Reliability log

| Attempt | Result | Cause / action |
| --- | --- | --- |
| Two concurrent long prompts (ChatGPT architecture, Gemini kernel) | `fetch failed` | Bridge dropped long connections; partial answers lost. Script now saves only on completion. |
| Short Gemini ping | `BRIDGE_OK` in 11 s | Bridge healthy |
| Gemini kernel retry (solo, 900 s) | Success in 43 s | Text captured |
| ChatGPT weapons/cloth/hair | Pending | Slow tab; 900 s timeout |

Rule of thumb: one long consult at a time; keep prompts under ~1200 words; save immediately; prefer Gemini for long structured answers, ChatGPT for critique/second opinion.

## Sources for further reading (to verify before implementation)

- three.js `SkinnedMesh` + `skinning_pars_vertex` chunk semantics (r170).
- glTF 2.0 custom vertex attribute naming (`_ATTRIBUTE`).
- XPBD (Müller et al., 2020) compliance formulation.
- Verlet guide-chain hair (Provot 1995; Ward et al. 2007 for clumps).
- Anisotropic hair highlights (Kajiya–Kay; Scheuermann).
