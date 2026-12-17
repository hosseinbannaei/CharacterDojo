# CharacterDojo working rules

- Read docs/NEXT.md and the relevant section of docs/CHARACTER-CREATOR-V1.md. The current user request takes priority. Historical handoffs and evidence reports are context.
- Check git status and HEAD first. Work on one assigned outcome. Treat files outside your assignment as read-only. If another chat edits your files, preserve its work and flag the overlap. Never reset, stash, or stage another chat's changes.
- Improve the existing procedural recipe and shared runtime. Keep old saves working. No baked reference meshes, new dependencies, separate apps or unrelated refactors without an explicit request.
- For visual work, capture the actual Regular Human before editing. Compare after with identical pose, camera, scale and lighting. Check close-up and gameplay scale. Label any preview using a different preset. Keep captures in a task-specific temporary folder and link them.
- Test the changed behavior. Use targeted Vitest runs during parallel work. Leave shared builds, fixture updates and full integration to the integration chat. A passing test alone cannot establish visual quality.
- Report in at most five bullets covering changes, evidence, tests and remaining issues. State what you could not verify. Do not commit unless requested.
