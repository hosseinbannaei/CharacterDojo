# New Human portraits

New Human uses the continuous MPFB body and head. The canonical visual baseline is **New Human → MPFB → Blend (20% Anime, 15% Toon)**. Classical, Porcelain and Doll share the same topology. Keep `anatomy.portrait` optional for older saves. Legacy Regular Human is retired from active testing, routine verification, visual reports, and acceptance comparisons; preserve legacy loading compatibility and historical documentation without deleting legacy functionality. See [asset sources](ANATOMY-PROVENANCE.md).

- Compare changes on MPFB Blend at Close, 35° and 90° with hair on and off, plus Clay geometry inspection. Check the actual editor and gameplay at the same camera and lighting. Use the legacy Blender option only for saved cage edits.
- Test the Illustrated Mask mode with the same recipe across Mask Tightness (0%–100%) and Surface Clearance (mm), including eyes closed, profile, undo/redo and save/reopen. DynamicFace handles illustrated expression playback. Native 3D gaze uses iris shading. Native blink and speech animation still need rig work.
- Prioritize eyelid fit, natural iris occlusion, eye socket shading, and mask conformity, then inspect the scalp and hairline across head scales and outfit poses. Preserve body, wardrobe and existing saves.

# CharacterDojo roadmap | Round 12D checkpoint

See [Creative direction and next playable goal](CREATIVE-DIRECTION.md) for current priorities: the owner wants character creation and quick action experiments first, with storytelling kept optional.

Start with the [12D handoff](12D-HANDOFF.md). The following plans are historical. Read the [12C handoff](12C-HANDOFF.md) for the working tree and evidence, the [creator roadmap](CREATOR-ROADMAP.md) for the proposed 12D–12F sequence, and the [research plan](RESEARCH-PLAN.md) for Humanoit and later animation research. Round 13 is deferred. These notes do not assign implementation work.

## Historical Round 9 starting point

[Round 9 research review, roadmap and Neon prompts](ROUND-9.md). Midnight Duchess, the hand pass and the profile changes landed in 3280bf1. Use [HANDOFF.md](../HANDOFF.md) for setup only. The earlier assignments below are historical.

## Historical plan from a64c110

Rounds 1–3 completed with 69 tests passing at the checkpoint. Read [art direction](ART-DIRECTION.md) before visual work. Open WrenchGameSuite so the local references are visible. Run commands inside CharacterDojo. Paths below are relative to that repository.

## Round 4 | Two parallel Neon Medium chats

Use distinct Vite ports and separate capture folders. Record HEAD and the files already changed. Each chat owns only its listed files. Do not revert concurrent edits, commit, regenerate fixtures or run shared builds. If a shared change is needed, describe it for integration.

### 4A | One illustrated human face

> Read AGENTS.md and docs/ART-DIRECTION.md. Open the portrait, ink and retro references. Implement one opt-in illustrated face on the actual Regular Human in Step 2. Own src/engine/procedural/face.ts, new illustrated face helpers and tests in src/engine/face/, the procedural face enum in src/engine/schema/characterSchema.ts and the procedural selector in src/components/steps/Step2FaceMask.tsx. Use port 5183.
>
> Reuse the projected face path. Aim for relaxed almond eyes, tapered dark upper lids, visible irises and pupils, separate brows, a subtle nose accent and shaped lips with a restrained expression. Keep the shapes individually editable in code. Leave the skull, hair, body, shader, default preset and legacy face modes unchanged. Defer the full editor. Check depth overlap, symmetry and profile at multiple angles. Test selection, document round-trip and old modes. Show matched before/after front, three-quarter, profile and isometric views, including one with hair. Flag any shape issues requiring head changes.

### 4B | Third-person preview

> Read AGENTS.md and docs/ART-DIRECTION.md. Study the Trapt and Deception silver views. Own only src/components/Playtest.tsx and optional new playtest camera helper and test files beside it. Use port 5184. Add a reversible Isometric / Third-person switch. Keep isometric as the default. Frame the full character from behind using perspective, with room above the hair and below the feet. Allow orbit and reset. Keep movement camera-relative without chasing the character's turning angle.
>
> Switch views mid-walk without resetting position, animation or pause state. Verify keyboard, gamepad logic, resize and cleanup. Keep character, lighting, input bindings and scenes otherwise unchanged. Test camera math where practical. Show the same character and location in both modes at rest and walking. Report any occlusion. Leave proportions alone.

## Round 5 | One integration chat after visual review

> Read AGENTS.md and docs/ART-DIRECTION.md. Review 4A and 4B together. Select the illustrated face on a fresh Regular Human, save and reload through the UI, verify an older fixture and compare both cameras in motion. Check Noir and Painterly, close-up and gameplay, plus a return to isometric. Fix demonstrated regressions only. Run npm test, npm run build and npm run build:runtime. Report matched captures, cost changes, failures and anything unverified. Leave commits to the owner.

## Following decisions

1. If the face fails in profile, correct head planes first. If it works, expose eye contours and optional feature layers. Prove a second symbolic look on the same head.
2. Compare current and taller adult proportions in the new camera. Then refine hands and wrists, knees and feet in separate passes. Assign one writer at a time to starters.ts.
3. Trial the three palettes in the art direction guide. Review the rear neckline and hair highlights in motion. Keep gameplay work moving with the last accepted character.

---

## Archive | Completed rounds 1–3

Start from checkpoint fda00fe or its successor. Use CharacterDojo as the workspace. Run two Neon Medium chats at a time. Paste one prompt per chat. Wait for both to finish before starting the next round. Paths are relative to CharacterDojo.

## Round 1 | Head and skirt

### A | Head

Read AGENTS.md. Edit only src/engine/head/ and src/head-preview/. Improve the bald Regular Human head against Jumper_06 using docs/CHARACTER-CREATOR-REFERENCES.md. Verify the preview uses the same head as createRegularHumanPreset. Focus on jaw, chin, cranium and profile. Keep face and scalp attachment contracts stable. Show matched front, side and three-quarter clay comparisons plus wireframe. Check the assembled neck and existing bob. Run head tests. Flag any required starter changes for integration.

### B | Skirt

Read AGENTS.md. Edit only src/engine/procedural/wardrobe.ts and wardrobe.test.ts. Inspect the Regular Human skirt in motion and at playtest scale. Diagnose the dark horizontal bands and stiff bell silhouette using wireframe and neutral lighting. Improve the profile and pleat readability where geometry is responsible. Preserve waist fit and check hip clearance. Leave shader issues for integration. Show matched before/after views and run wardrobe tests.

## Round 2 | Hair and body

Start after reviewing round 1 captures and settling the head shape.

### C | Hair

Read AGENTS.md. Edit only src/engine/hair/ and src/hair-preview/. Refine createRegularHumanHairRecipe on the updated head. Check that the preview uses this recipe. Establish a clean bob silhouette, readable bangs, cheek framing and rear coverage. Check scalp gaps and eye clearance through head turns. Keep the current guide format and physics. Show front, side, rear and gameplay comparisons. Run hair tests.

### D | Body

Read AGENTS.md. Edit only createRegularHumanPreset and its dedicated body helpers in src/engine/body/starters.ts plus a new src/engine/body/__tests__/regularHumanTransitions.test.ts. Trace the actual region definitions before editing. Improve shoulder and upper-arm continuity on the assembled bare clay body at rest and in a raised-arm pose. Preserve head, hair, pelvis, rig and shared defaults. Check sleeve fit and gameplay silhouette. Show matched comparisons and run body tests.

## Round 3 | One integration chat

Read AGENTS.md. Review the four changes together. Compare a fresh Regular Human with docs/fixtures/regular-human-v1.character.json before updating any fixture. Check idle, walk, turn, save/reload and playtest in both looks. Fix only demonstrated integration regressions, preserving older saves. Run npm test, npm run build and npm run build:runtime. Show the assembled character and list remaining visual issues in priority order.
