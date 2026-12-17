# Regular Human roadmap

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

## Next decision

Review one walk cycle at gameplay size. Pick the most visible remaining issue among pelvis, hands and feet for the next isolated pass. Keep a playable build available for game work. Try a second hairstyle or body type once the first character holds up in motion.
