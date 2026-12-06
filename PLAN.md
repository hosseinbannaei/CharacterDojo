# CharacterDojo — Architecture & Roadmap

## Goal
A focused, fast, 5-step wizard character creator for **PS1-sharp / Dota 2 / WoW-style** low-poly characters sharing **one canonical 19-bone skeleton** (no finger/toe/face bones), using **2D SVG face masks**, **custom Noir/Toon/Rim/Outline shaders**, **streamlined procedural animations** (derived from `ProceduralFactory`), **2D Silhouette-to-3D** generation, and **JSON behavior/config + GLB export**.

## Canonical 19-Bone Skeleton
- `root` -> `hips` -> `spine` -> `chest` -> `neck` -> `head`
- `shoulder.L` -> `upperArm.L` -> `lowerArm.L` -> `hand.L`
- `shoulder.R` -> `upperArm.R` -> `lowerArm.R` -> `hand.R`
- `upperLeg.L` -> `lowerLeg.L` -> `foot.L`
- `upperLeg.R` -> `lowerLeg.R` -> `foot.R`

## Tech Stack
- **Frontend / 3D**: React 18 + TypeScript + Vite + Three.js + Zustand + Zod
- **Asset Pipeline**: Headless Blender 5.2 Python script exporting `I:\BlenderNext\Library\Parts\*.blend` into `public/assets/parts/` + `parts_manifest.json`
- **Procedural Motion**: Streamlined `@procchar` math (`smoothNoise`, `twoBoneIK`, `idle`, `walk`, `run`, `attack/cast`, `PoseQuantizer`)

## Roadmap
1. **Scaffold & Asset Export**: Initialize Vite+React+TS project, create `.geminiignore`, run headless Blender script to export modular `.glb` parts + manifest.
2. **Core Engine, Rig & Shaders**: Canonical 19-bone Three.js skeleton, modular part attacher + proportion scaler, Noir/Toon/Rim/Outline shader system + Silhouette Check mode.
3. **Procedural Motion Engine**: Port & simplify `ProceduralFactory` motion pipeline (`Idle`, `Walk`, `Run`, `MeleeSlash`, `SpellCast`, `RangedAim`) with zero-drift bone application and PS1 Hz quantization.
4. **2D SVG Face Mask & Silhouette-to-3D**: Dynamic SVG-to-CanvasTexture curved face mask projector + 2D silhouette contour extractor & 3D lofted/rigged mesh generator.
5. **5-Step Wizard UI & Export**: Focused wizard (`Body & Silhouette` -> `Face Mask` -> `Shader & Style` -> `Procedural Motion` -> `Behavior JSON & Export`) + MOBA/WoW camera presets + `.glb` & `.json` export.
6. **Verification**: Typecheck, unit tests (motion/math/schema/silhouette), production build, and live browser verification.
