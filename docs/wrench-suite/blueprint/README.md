# Wrench Game Suite blueprint

Start with the [active CharacterDojo V1 contract](../../CHARACTER-CREATOR-V1.md) and its [Antigravity handoff](../../ANTIGRAVITY-CHARACTER-CREATOR-V1.md). The suite documents below describe broader architecture and earlier milestones.

The first product is a character workshop for an isometric game. Start with a readable silhouette, crisp toon shading, and editable 2D face elements. Create a character from a blank project, switch its body generation while keeping its identity, pose it, and use it in a small game scene. The workshop and scene share a game-native interface and a versioned numeric recipe. A later preset increases surface and deformation quality for close-up stylized or semi-realistic work.

| Specification | Decisions it owns |
| --- | --- |
| [Game-native UI](10-game-ui.md) | Original visual language, focus and actions, game layouts, component contracts, both editor integrations |
| [Character runtime](20-character-runtime.md) | Numeric document, procedural topology, rig, face, LOD, render/export, migration |
| [Reference and transformation](30-reference-and-transformation.md) | Image and mesh fitting, provenance and learned priors, topology-safe transformations |
| [Hair, wardrobe, and equipment](40-hair-wardrobe-and-gear.md) | Numeric attachment recipes, simulated apparel, analytic hair, prop authoring |
| [Delivery and verification](50-delivery.md) | Package interfaces, current baseline, milestones, ownership, reference fixtures, release gates |
| [Research and tool record](60-research-and-tooling.md) | Antigravity workflow, AIConsultant and AIWorkstation, evidence and consultation status |

Use this blueprint for implementation decisions. The earlier [audit and design notes](../README.md) record the PartKit work that already exists and its original research.
