# CharacterDojo working rules

- Read docs/NEXT.md and the relevant section of docs/CHARACTER-CREATOR-V1.md. The current user request takes priority. Historical handoffs and evidence reports are context.
- Check git status and HEAD first. Work on one assigned outcome. Treat files outside your assignment as read-only. If another chat edits your files, preserve its work and flag the overlap. Never reset, stash, or stage another chat's changes.
- Improve the existing procedural recipe and shared runtime. Keep old saves working. No baked reference meshes, new dependencies, separate apps or unrelated refactors without an explicit request.
- For visual work, capture the canonical baseline (`New Human -> MPFB -> Blend (20% Anime, 15% Toon)`) before editing. Compare after with identical pose, camera, scale and lighting. Legacy Regular Human is retired from active testing, routine verification, visual reports and acceptance comparisons (preserve legacy loading compatibility without removing historical docs or legacy functionality). Check close-up and gameplay scale. Label any preview using a different preset. Keep captures in a task-specific temporary or persistent report folder and link them.
- Test the changed behavior. Use targeted Vitest runs during parallel work. Leave shared builds, fixture updates and full integration to the integration chat. A passing test alone cannot establish visual quality.
- Report in at most five bullets covering changes, evidence, tests and remaining issues. State what you could not verify. Do not commit unless requested.
