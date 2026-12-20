# From a usable creator to a playable encounter

[Current evidence](12C-HANDOFF.md) · [Research plan](RESEARCH-PLAN.md) · [V1 contract](CHARACTER-CREATOR-V1.md)

**Owner direction.** Finish the creator, especially faces. Try Humanoit, review both approaches together, then create one appealing original character. Only then explore movement and a small environment. Research existing tools before building a substantial new system.

**Planning status.** The labels 12D–12F and checks below are proposals for organizing that work. No implementation, dependency, migration, default change or commit is authorized by this document. Earlier prompts describe previous rounds.

## 12D — Finish and verify the existing creator

Start with the smallest unanswered question. Can someone create a distinctive face, save it, reload it and recognize the same person in motion?

1. Capture fresh Regular Human as the V1 baseline. Separately select Midnight Duchess. Record preset, pose, camera, lighting, scale and preview state. Use matched views for every visual change.
2. In Step 2, edit eyes, brows and mouth. Compare neutral, partial and full expression with blink and gaze. Check front, three-quarter and profile, with and without hair. Verify that returning to neutral restores the original features.
3. Save and reload the edited recipe and load the [older fixture](fixtures/regular-human-v1.character.json). Distinguish authored features from temporary expression state. Check legacy face modes. Verify Editor → Playtest → Editor with both cameras, walk, turn and pause. Repeat in Noir and Painterly.
4. Address demonstrated usability problems. Candidate changes include descriptive preview controls, a weight slider for compatible faces and one shared body configuration across editor, transitions, runtime and benchmark. Keep defaults and old saves compatible. Decide separately whether expression should ever be saved.
5. Measure stance-foot height and horizontal drift through a full stride, including ordinary and enhanced bodies, bare feet and boots. Establish tolerances from measurements, then add regression assertions. Leave a full locomotion redesign for later.

**Review output.** Provide matched captures, reproducible steps, remaining defects and the exact Git state. Run focused tests for changed behavior. The integration owner runs `pnpm test`, `pnpm run build` and `pnpm run build:runtime` when shared work is ready. Preserve a reproducible checkpoint with owner authorization. Avoid a new anatomy or hair implementation during this pass.

## 12E — Evaluate Humanoit together

Follow the [comparison protocol](RESEARCH-PLAN.md). Bring back the same visual tasks in both tools, export and runtime findings, asset restrictions and costs. Discuss the evidence with the owner before deciding what to keep, adapt, integrate or defer. An unsuccessful import is still useful evidence if the missing dependency is documented.

## 12F — Build one original benchmark character

Aim for the visual appeal and polish the owner admires in Dead or Alive, with an original semi-stylized, semi-realistic identity. Preserve the graphic option represented by Midnight Duchess. Keep Regular Human as the regression baseline. Decide together whether to evolve Duchess or design a new subject.

| Review question | Evidence |
| --- | --- |
| Does the face retain identity as it turns? | Matched front, three-quarter and profile portraits. Inspect eye depth, nose bridge, lip volume, cheek and jaw transitions. |
| Does the expression feel intentional? | Neutral, smile, glance and blink in motion. Watch for intersecting lids and shifting features. |
| Does the silhouette read at play distance? | Full body at rest, walking and turning in both cameras. Check hair grouping, highlights, clothing and foot contact. |
| Can another creator reproduce the result? | Editable recipe, clean reload, documented external inputs and a measured runtime comparison against 12C. |

Owner visual review determines whether the character meets the artistic goal. Passing tests alone cannot decide that.

## Round 13 — Small movement and encounter experiment

Return to the existing Playtest arena. A possible first experiment is to approach one other actor, enter a simple interaction and return to free movement without losing character state. Evaluate responsiveness, facing, camera framing and grounded motion. Decide the interaction after the character review.

## Longer-term vision

Wrench could become an experience maker where one character moves between exploration, fighting and RPG interactions with persistent consequences. A useful design test is whether changing a rule produces a different playable outcome while keeping the same character and scene.

For example, an original strike could have editable startup, active and recovery times, reach, stamina cost, valid counters and follow-ups. A clean hit, block or missed attack could change the next available actions. Animation would express those outcomes. Later, an injury or relationship change might survive the encounter.

A neighborhood with a dojo, shop and recurring residents is a future example. World generation, autonomous schedules, quests, economies, large combat systems and AI-assisted rule generation remain outside the next rounds. See the [suite blueprint](../../docs/blueprint/README.md) for broader design history.
