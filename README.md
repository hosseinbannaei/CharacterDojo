# CharacterDojo

Current development starts with the [human-first V1 contract](docs/CHARACTER-CREATOR-V1.md) and [Antigravity handoff](docs/ANTIGRAVITY-CHARACTER-CREATOR-V1.md). Refer to the features below for the existing editor baseline.

A fast, focused 5-step 3D character creator for **PS1-sharp / Dota 2 / WoW-style** low-poly characters built around a **canonical 19-bone skeleton**, modular Blender-exported & silhouette-reconstructed parts, **2D SVG face masks**, custom **Noir / Toon / Rim / Outline** GLSL shaders, **procedural motion**, and **`.glb` + `.character.json` export**.

---

## Core Features

### 1. 5-Step Character Forge Wizard
1. **Body & Loadout (`Step1Body`)**
   - Equip modular `.glb` meshes across 13 slots (`head`, `neck`, `torso`, `pelvis`, `upperArm`, `lowerArm`, `hand`, `upperLeg`, `lowerLeg`, `foot`, `hair`, `accessory`, `weapon`) backed by **75 exported parts and thumbnails** in `public/assets/`.
   - **4 Archetype Presets**: *Shadow Assassin*, *Iron Juggernaut*, *Void Scholar*, and *Ash Marksman*.
   - **14 Proportion Sliders**: `height`, `bulk`, `shoulderWidth`, `headScale`, `weaponScale`, `torsoLength`, `armLength`, `legLength`, `hipWidth`, `torsoBulk`, `armThickness`, `legThickness`, `handScale`, and `footScale`.
   - **Procedural Weapons**: *Obsidian Greatsword*, *Shadow Dagger*, *Arcane Staff*, *Titan Maul*, and *Noir Carbine*.
   - **2D Silhouette-to-3D (`silhouetteTo3D.ts`)**: Upload a 2D character silhouette image, crop it, extract horizontal contour slices, and reconstruct rigged 3D lofted body parts (`head`, `torso`, `pelvis`, `upperArm`, `upperLeg`).
2. **Face Mask (`Step2FaceMask`)**
   - Curved 2D SVG face mask projector (`svgFaceMask.ts`) mapped onto the head socket.
   - **8 Built-in Symbolic Presets**: *Warden Eyes*, *Cyber Visor*, *Hooded Assassin*, *Oni / Demon*, *Arcane Sigil*, *Mono-Eye*, *Hollow Skull*, and *Faceless*, plus custom SVG markup input, color, emissive intensity, scale, vertical offset, and tilt.
3. **Shader & Style (`Step3ShaderStyle`)**
   - Custom GLSL stylized shader bundle (`noirToonMaterial.ts`) with **5 Material Presets**: *Noir PS1*, *Dota Grim*, *Arcane Rim*, *Cel Sharp*, and *Bronze Knight*.
   - Per-slot palette controls (`primaryColor`, `secondaryColor`, `accentColor`), Fresnel rim lighting, inverted-hull outlines, quantized toon bands (`2–5`), flat shading toggle, and PS1-style vertex snapping (`ps1Snap`).
   - **5 Viewport Lighting Modes**: *Dusk Arena*, *Sunlit Field*, *Dungeon Torch*, *Arcane Mist*, and *Silhouette* (flat readability check).
4. **Procedural Motion (`Step4Motion`)**
   - Zero-drift procedural animation solver (`proceduralMotion.ts`) supporting `idle`, `walk`, `run`, `melee`, `cast`, and `ranged` states with per-state tuning controls.
   - **Playback Quantization**: `Smooth` (`0`), `24 Hz`, `15 Hz`, and `12 Hz (PS1)` stepped keyframe feel.
5. **Behavior & Export (`Step5BehaviorExport`)**
   - Configure gameplay metadata validated via Zod (`CharacterProjectV1` in `characterSchema.ts`): archetype, camera profile (`isometric_moba` / `third_person_tab`), movement/turn rates, attack range/rate, hitbox radius, cast point, abilities, and custom tags.
   - **Export `.glb`**: Converts custom shader materials to `MeshStandardMaterial` so exported characters import cleanly into Godot, Unity, Unreal, and Blender (`glbExporter.ts`).
   - **Export `.character.json`**: Full serialized project configuration (`CharacterProjectV1`).

### 2. Asset Manager Mode (`AssetManagerView`)
- Browse, search, and filter all modular parts by slot and tags.
- Calibrate per-part `defaultTransform` (position, rotation, scale), `skinMode` (`auto` capsule skinning vs. `rigid`), `jointBlend`, `coversSlots`, and tags.
- Auto-align meshes to canonical slot bones (`autoAlign.ts`), duplicate/delete part instances, preview in `A-Pose` or `Idle`, and persist changes directly to `public/assets/parts/manifest.json` via Vite's `/api/manifest` dev endpoint.

### 3. Interactive 3D Viewport (`Viewport3D`)
- OrbitControls with 3 quick camera presets (`isometric`, `third_person`, `front`), live skeleton bone debug overlay, and automatic capsule skinning (`autoSkinner.ts`).

---

## Canonical 19-Bone Skeleton

Every character shares one unified hierarchy (no finger, toe, or face bones):

```text
root
└── hips
    ├── spine -> chest -> neck -> head
    ├── shoulder.L -> upperArm.L -> lowerArm.L -> hand.L
    ├── shoulder.R -> upperArm.R -> lowerArm.R -> hand.R
    ├── upperLeg.L -> lowerLeg.L -> foot.L
    └── upperLeg.R -> lowerLeg.R -> foot.R
```

---

## Companion Modules & Active Roadmap

CharacterDojo is actively being expanded with two standalone companion libraries designed to plug directly into the Forge and Asset Manager:

### 1. `DynamicFaceEngine` — Procedural Vector SVG Face System *(In Design)*
Replaces the current `256×256` `CanvasTexture` mask with **resolution-independent 3D curved vector geometry** and a **standalone 2D DOM/SVG runtime** (for Visual Novel dialogue portraits, character cards, and UIs), packaged across modular layers:
- **`@dynamic-face/core`**: `.face.json` Zod schema (`FaceDocumentV1`), SVG path parser & morph-target resampler, procedural animation solver (blink state machine, talk oscillators, expression blending, `quantizeHz` stepping), and legacy `FaceMaskConfig` migration.
- **`@dynamic-face/svg`**: Pure 2D DOM/SVG runtime (`DynamicFaceSvg`) driven by the exact same `.face.json` and frame state—no WebGL required.
- **`@dynamic-face/three`**: Tessellates SVG shapes once on edit and projects them onto configurable head curvature (`cylindrical`, `ellipsoidal`, `planar`) with precomputed morph targets and emissive uniforms for sharp edges at any zoom level and clean `.glb` export.
- **`@dynamic-face/editor` & `@dynamic-face/export`**: Embeddable 2D SVG Face Studio modal (for CharacterDojo Step 2) with undo/redo, symmetry mirroring, point editing, per-element behaviors (e.g., blinking eyes vs. static glowing robot visors; `open_close`, `stretch_smile`, and `emissive_pulse` mouths), live talk/blink test bar, and `.face.json` / `.svg` / PNG / sprite-sheet export.

### 2. `LimbMeshGenerator` — Procedural Limb Mesh Creator *(In Design)*
A focused parametric limb generator (`LimbMeshGenerator`) designed to embed into **Asset Manager** (*"Create New Part"*) and **Step 1 Part Picker** (*"Customize / Forge Part"*):
- **2D Polygon Pad + Vertical Profile Strip**: Define custom cross-section polygons and drag a 4-node vertical taper profile (`Top → Mid → Cuff → Bottom`) with directional step-outs and joint cap toggles.
- **Sharp-Faceted Low-Poly Topology**: Constrained to **12–74 vertices** (3–6 vertical rings, 4–8 sides per ring) to preserve crisp facets under CharacterDojo's Noir/Rim-light shader.
- **Canonical Rig Alignment & Blueprint Workflow**: Enforces canonical bone origins and midpoint socket alignment, exporting both editable `.part.json` blueprints and `.glb` meshes (with a planned `POST /api/parts/save` dev endpoint to register generated parts into `public/assets/parts/` and `manifest.json`).

---

## Tech Stack

- **UI & State**: React 18, TypeScript, Tailwind CSS v4, Zustand, Lucide React
- **3D & Shaders**: Three.js (`GLTFLoader`, `GLTFExporter`, `OrbitControls`, custom `ShaderMaterial`)
- **Validation & Build**: Zod, Vite 6, Vitest
- **Offline Asset Export**: Headless Blender 5.2 Python pipeline (`scripts/export_blender_parts.py`)

---

## Project Structure

```text
CharacterDojo/
├── public/assets/
│   ├── parts/                  # 75 modular .glb parts + manifest.json
│   └── thumbnails/             # 75 part preview thumbnails (.png)
├── scripts/
│   └── export_blender_parts.py # Headless Blender 5.2 .blend -> .glb + manifest exporter
├── src/
│   ├── App.tsx                 # Top bar, mode switcher (Forge / Asset Manager), 5-step wizard shell
│   ├── store/
│   │   └── useCharacterStore.ts
│   ├── components/
│   │   ├── Viewport3D.tsx
│   │   ├── AssetManagerView.tsx
│   │   ├── PartPickerModal.tsx
│   │   └── steps/              # Step1Body .. Step5BehaviorExport
│   └── engine/
│       ├── __tests__/          # Vitest engine tests
│       ├── export/             # glbExporter.ts
│       ├── face/               # svgFaceMask.ts
│       ├── motion/             # proceduralMotion.ts
│       ├── parts/              # autoAlign.ts, glbLoaderCache.ts, proceduralWeapons.ts
│       ├── rig/                # canonicalRig.ts, autoSkinner.ts
│       ├── schema/             # characterSchema.ts
│       ├── shaders/            # noirToonMaterial.ts
│       └── silhouette/         # silhouetteTo3D.ts
├── PLAN.md
├── package.json
└── vite.config.ts
```

---

## Getting Started

### Prerequisites
- **Node.js** (18+) and **pnpm**
- *(Optional)* **Blender 5.2** if you want to re-export `.blend` source libraries via `pnpm export-parts`

### Install & Run

```bash
pnpm install
pnpm dev
```

Open `http://localhost:5173` in your browser.

### Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Start Vite dev server (includes `/api/manifest` persistence middleware) |
| `pnpm build` | Typecheck (`tsc -b`) and build production bundle to `dist/` |
| `pnpm preview` | Preview the production build locally |
| `pnpm test` | Run Vitest unit tests (`vitest run`) |
| `pnpm export-parts` | Run headless Blender 5.2 script to export `.blend` part libraries |
