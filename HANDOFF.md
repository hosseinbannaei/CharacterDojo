# CharacterDojo laptop handoff · 18 December 2026

**Resume at [Round 9](docs/ROUND-9.md).** Midnight Duchess and the anatomy pass landed in 3280bf1. Read [agent rules](AGENTS.md) and [art direction with seven references](docs/ART-DIRECTION.md). RetroStudy is a separate local research folder and does not travel with the repository.

## Laptop setup

From an empty WrenchGameSuite folder with Node.js 22, pnpm 10 and a Filix SSH key available, run the following. For existing checkouts, check local edits first and pull the appropriate Filix branch with `--ff-only`. The desktop's CharacterDojo origin points to a different GitHub repo.

```sh
git clone -b master git@git.filix.ir:wrench/WrenchGUI.git
git clone -b master git@git.filix.ir:wrench/LimbMeshGenerator.git
git clone -o filix -b main git@git.filix.ir:wrench/CharacterDojo.git
cd WrenchGUI
pnpm install --frozen-lockfile
pnpm run build
cd ../CharacterDojo
pnpm install --frozen-lockfile
pnpm test
pnpm run dev
```

Keep the three folders side by side. CharacterDojo installs WrenchGUI from disk and its adapter test imports LimbMeshGenerator source. Verified sibling commits were WrenchGUI `99d870a` and LimbMeshGenerator `73d529e`. DynamicFaceEngine is empty. For suite-level agent instructions, copy [suite-AGENTS.md](docs/suite-AGENTS.md) to the parent folder as AGENTS.md if absent. The suite root has no Git repository.

## What works

- Regular Human and Elegant Human share the procedural rig. In Step 1 choose Elegant Human, then in Step 2 choose Illustrated and Gothic Crimson. The body preset alone can show the older symbolic eyes.
- Five illustrated presets support editable eye counts, asymmetry, brows, nose and lips. Playtest switches between isometric and third-person with orbit and obstruction handling.
- Desktop baseline after Round 6 was 91 tests passing across 24 files and TypeScript build mode passing. Run fresh editor and runtime builds after integration. Automated documents round-trip, but browser reimport of a freshly exported illustrated character still needs verification.

## Archive of the completed Round 7 assignment

> Read HANDOFF.md, AGENTS.md and docs/ART-DIRECTION.md in CharacterDojo. Inspect the linked portrait and Deception references. Check for existing Midnight Duchess work. Combine Elegant Human, Gothic Crimson, porcelain skin, a platinum bob, dark fitted top, structured skirt and restrained crimson accents in one selectable original showcase preset. Reuse existing recipes. Preserve the old presets and editable face settings. Verify the selected face survives body setup, UI export, reimport and Playtest. Check sleeve, skirt and joint clearance during idle, walk and run. Compare Noir and Painterly, capture a face close-up, front, profile, rear and both gameplay cameras. Run pnpm test, pnpm run build and pnpm run build:runtime. Fix demonstrated integration issues only. Return linked captures, results and gaps in five bullets. Leave changes uncommitted.

Review the assembled character before assigning more parallel work. Watch the pointed chin, neck length, chunky bangs, wrists, hip and knee seams, feet and rear neckline. Check the Step 2 toolbar at 1280×800. Pick the most visible issue in motion. For parallel work, give each chat exclusive files and separate Vite ports. Keep updates short.
