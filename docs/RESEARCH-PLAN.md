# Research before implementation

[Roadmap](CREATOR-ROADMAP.md) · [12C baseline](12C-HANDOFF.md) · [Existing reference register](CHARACTER-CREATOR-REFERENCES.md)

Before designing a major subsystem, survey relevant maintained projects, small reference implementations, libraries, papers and available datasets. Start with the suite's [research notes](../../docs/blueprint/60-research-and-tooling.md) and [reuse guidance](../../docs/blueprint/72-reference-mod-and-reuse.md). Evaluate candidates against the same task and record why each was selected or rejected. A project can teach a useful technique even when its dependencies or assets make integration unsuitable.

## Humanoit evaluation after 12D

The owner discovered Humanoit through the [demo](https://www.youtube.com/watch?v=9A4FRSf6X54) and [hosted editor](https://humanoit.dev/editor.html). Initial discussion used the [repository](https://github.com/azakhary/humanoit), [editor guide](https://github.com/azakhary/humanoit/blob/main/docs/editor.md) and [license inventory](https://github.com/azakhary/humanoit/blob/main/LICENSES.md). The demo, hosted workflow, local setup, export fidelity and runtime compatibility have not been independently verified here.

The attraction is a Three.js authoring tool combining body and face shaping, strand grooming, garment patterns and animation. Shared rendering technology makes comparison worthwhile. It does not guarantee a compatible rig, editable recipe or affordable gameplay model.

### Comparison protocol

1. Record the exact upstream revision, setup instructions, local Companion requirements, download sizes, required packs and what works without optional inputs. Evaluate separately from CharacterDojo. Keep production dependencies unchanged during the comparison.
2. Inventory licensing by component and input. Upstream describes original editor and Companion code as MIT. Models, artwork, data, third-party solvers and embedded export content can have separate terms. Check the pinned license files, required notices and permitted uses before copying or distributing anything. Mark unresolved items as unavailable for reuse.
3. Build a comparable original head and body in each editor. Match view angle, scale, lighting and pose as closely as possible. Document mismatches. Compare time to edit, undo, save, reopen and reproduce the result.
4. Where the inputs permit it, test a neutral rigged GLB and an animation export in isolation. Check units, axes, rest pose, bone mapping, skin weights, facial controls, materials, hair and clothing. Determine which controls survive export and which require the source project.
5. Measure authoring and playback separately. Compare one, four and eight actors under the [12C conditions](12C-HANDOFF.md) where possible. Record load time, memory, triangles, draw calls, update time and render time. Report missing measurements explicitly.
6. Show the owner matched images, one working or failed round trip and a recommendation per subsystem. Decide together before changing the numeric recipe, canonical rig or runtime.

| Subsystem | Question to answer |
| --- | --- |
| Head and body | Which shape controls improve profile and joint continuity while retaining editable proportions? |
| Face | Can we add depth to lids, nose and lips while preserving expressive graphic features and automatic gaze? |
| Hair | Could guide curves inform lightweight layered locks? What survives at gameplay detail? |
| Wardrobe | Can pattern fitting inform procedural garments without requiring live simulation? |
| Shading | Which improvements survive Noir and Painterly lighting at gameplay scale? |
| Automation | Can repeatable edits and exports be driven locally? What access and dependencies would that require? |

### Record for each candidate

Copy this block into the relevant research report. Include negative results so future agents can avoid repeating failed experiments.

```markdown
### Candidate and subsystem
- Source URL, revision, review date and reviewer
- Question, baseline and conditions
- Code license, asset provenance, export rights and unresolved restrictions
- Dependencies, maintenance, platform support and integration effort
- Reproduction steps and evidence links
- Visual result, performance and limitations
- Recommendation and rationale (retain / study / adapt / integrate / defer)
- Owner decision and next action
```

## Later research into movement and gameplay

The owner prefers direct, structured evidence over reconstructing behavior from videos. Dead or Alive Dimensions on 3DS and Dead or Alive 5 on PC were suggested as references for animation quality, timing and combat feel. No game data, ROM, extraction tool or permission to reuse assets is assumed. Age and availability alone do not establish permission. Start with documented formats, openly licensed motion datasets, public engines, permitted tooling and original experiments. Keep third-party code, rigs, clips and character assets out of the production recipe unless their use is separately cleared.

For motion, study joint trajectories, stride length, stance intervals, pelvis rotation, weight transfer, anticipation and recovery. Test an original procedural solution against measurable contact, balance and timing goals across different proportions. Compare analytical motion, inverse kinematics, foot locking and blending before selecting a technique.

For gameplay, separate observations from inferred rules. Record input conditions, timing units, state transitions and outcomes. Test hypotheses with controlled variations. AI can help label patterns, propose editable rules and generate tests. Require reproducible evidence for claims about hidden mechanics.

| Reference family | Design question |
| --- | --- |
| Dead or Alive, Tekken, Virtua Fighter | How do timing, spacing, defense and recovery interact? |
| Yakuza, Shenmue, GTA | How do exploration, encounters and world interactions connect? |
| The Sims, Mount & Blade, Skyrim | How can needs, relationships, factions and progression create consequences? |
| Deception, Trapt, wrestling games, Spore | How can environments, contextual actions and varied bodies change available actions? |

These are future study questions. The immediate deliverable remains a usable character creator.
