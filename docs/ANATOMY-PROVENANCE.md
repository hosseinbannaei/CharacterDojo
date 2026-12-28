# CharacterDojo Anatomy & Reference Provenance

This document records the licensing, origin, and reuse boundaries for all external reference data, mathematical algorithms, and assets used by the reference-driven character generation system (`src/engine/anatomy/`).

## Incorporated Assets (CC0 1.0 Universal)

### Native portraits and Cartoon01

The four New Human portraits use the MPFB2 body and its original HM08 head, eyes and facial targets. The [Cartoon01 pack](https://static.makehumancommunity.org/assets/assetpacks/cartoon01.html) lists both incorporated targets as CC0. SpamRakuen made the head-only variants of Anime Stylized Enhanced by DredNicolson and Toon Eyes and Slim Body by Alexander_Cidbal. The two gzipped target files in `scripts/portrait-targets/` are the only additional source assets. No Quaternius geometry is included.

Run `python3 scripts/extract_mpfb_anatomy.py` with NumPy and the existing sibling MPFB2 data checkout to regenerate the pack. The extractor restricts the three portrait channels to head-weighted vertices and facial helpers and fades their influence over the neck boundary. The Blender path remains available to old projects.

### Blender Studio Human Base Meshes v1.4.1 (Heads)
- **Source**: `human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend` (official Blender Studio demo bundle)
- **License**: **CC0 1.0 Universal**
- **What we extract**: `Head - Generic Topology` and `Head - Planar` (both 318 verts / 316 closed pure-quads) exported by `scripts/export_blender_heads.py` into `public/anatomy/blender_heads.json`, driven at runtime by `src/engine/head/blenderHeadRuntime.ts`.

### VRoid Beta CC0 Hair Sample (`Darkness_Shibu`)
- **Source**: `madjin/vrm-samples` — `vroid/beta/Darkness_Shibu.vrm` (`Hair001.baked`), explicitly declaring `"licenseName": "CC0"` in embedded VRM JSON metadata
- **License**: **CC0 1.0 Universal**
- **What we extract**: Hair mesh + alpha texture exported by `scripts/export_blender_heads.py` into `public/anatomy/darkness_shibu_hair.glb` (normalized to face height `1.0`, rotated `+Z` forward).
- **Boundary**: Non-CC0 VRoid *stable* models (`AvatarSample_A/B/C`, `fem_vroid`, `masc_vroid`), `Seed-san`, `cryptovoxels`, and `meebit_09842` are explicitly excluded.

### MPFB2 / MakeHuman Base Mesh, Targets, Rig & Weights
- **Source**: Local `DojoReferences/mpfb2/src/mpfb/data/` (MakeHuman / MPFB2 asset package)
- **License**: **CC0 1.0 Universal** (`DojoReferences/mpfb2/LICENSE.ASSETS.md`, section C of `LICENSE.md`)
- **Explicit waiver**: The MakeHuman team explicitly waives all copyright and related rights over the base mesh, proxies, targets/modifiers, rigs, weights, poses, expressions, textures, and mesh metadata JSON files, including commercial use and derivative works.
- **What we extract (data only — zero GPLv3 MPFB2 source code copied)**:
  - `3dobjs/base.obj`:
    - `body` group (13,380 vertices, 13,378 anatomical quads, UV layout).
    - `helper-l-eye` / `helper-r-eye` (eyeball socket reference bounds).
    - `helper-l-eyelashes-1/2`, `helper-r-eyelashes-1/2` (eyelid/lash anchor vertices).
    - `helper-upper-teeth`, `helper-lower-teeth`, `helper-tongue` (interior mouth anatomy).
  - `targets/`: Selected parametric morph targets across `macrodetails`, `breast`, `buttocks`, `torso`, `hip`, `pelvis`, `stomach`, `legs`, `arms`, `hands`, `feet`, `neck`, `head`, `forehead`, `cheek`, `chin`, `eyes`, `eyebrows`, `nose`, `mouth`, and `expression`. Encoded as quantized sparse deltas by our original script `scripts/extract_mpfb_anatomy.py`.
  - `rigs/standard/rig.game_engine.json` and `rigs/standard/weights.game_engine.json`: 53-bone game skeleton hierarchy, joint positions, and normalized vertex skin weights.
  - `mesh_metadata/basemesh_vertex_groups.json` and `hm08.mirror`: Vertex group ranges and bilateral symmetry mapping.
- **Code boundary**: MPFB2 Python source code is GPLv3 and is **never** imported, copied, or derived from. Our offline extractor (`scripts/extract_mpfb_anatomy.py`) and runtime loader/deformer (`src/engine/anatomy/`) are original code.

## Adapted Mathematical Algorithms (Apache 2.0)

### Hair Curl & Wave Math
- **Source**: Adapted from concepts and curl displacement formulation in:
  - **GroomLab** (`DojoReferences/groomlab/`, Copyright 2026 Nick Rutlinh, Apache License 2.0).
  - **Humanoit** `src/hair-studio/lock-curl.js` (`DojoReferences/humanoit/public/licenses/GroomLab-LICENSE.txt`, Apache License 2.0).
- **License**: **Apache License 2.0** (compatible with proprietary and open-source software with notice retention).
- **Modifications**: Reimplemented cleanly in TypeScript for CharacterDojo's editable bob/lock grooming runtime (`src/engine/anatomy/vesperHairGroom.ts`) using transported frames, length-preserving wave curls, tip flick/roll shaping, and layered card/ribbon cross-sections.

## Original CharacterDojo Work

- `scripts/extract_mpfb_anatomy.py`: Clean-room offline extractor, normalizer, coordinate converter, and sparse quantized binary packer.
- `src/engine/anatomy/anatomyData.ts`: Binary decoder, runtime decompression (`CompressionStream`), and data contracts.
- `src/engine/anatomy/anatomyBuilder.ts`: Morph evaluation, analytical elongation/proportion deformation, Catmull-Clark level-1 quad subdivision, smooth normal/tangent computation across UV seams, and 53-bone skeleton bridge to `CanonicalRig`.
- `src/engine/anatomy/vesperHairGroom.ts`: Editable layered strand/lock grooming system and anisotropic hair shader.
- `src/engine/anatomy/vesperOutfit.ts`: Topology-derived bodysuit with curve-masked thigh cutouts, barycentrically bound flowing organic crimson ridges, separated opera gloves, pointed high-heeled stiletto boots, and floating blood-energy casting VFX.
- `src/engine/anatomy/vesperMaterials.ts`: Procedural skin (SSS wrap, cool cyan rim, UV makeup/brows/lips), glowing amber iris/wet cornea eyes, glossy crimson clearcoat lacquer, and procedural studio environment reflections (`PMREM`).
- `src/engine/anatomy/vesperPreset.ts`: Vesper preset built strictly on top of the shared customizable anatomy recipe.

## Excluded / Non-Incorporated Third-Party References

- **Humanoit private/character packages** (`Petite`, `Sora 05`, `Lexi`, `Shadow Blonde`, `After Hours`, etc.): **Excluded** — separate publisher/content terms. Zero assets copied.
- **HairNet Blender addon** (`DojoReferences/HairNet/`): **Excluded** — GPL-licensed Blender addon. Studied conceptually only; zero code copied.
- **`riel-gab/hairmesh` Blender 5.1+ addon** (`https://github.com/riel-gab/hairmesh`): **External offline authoring tool only** — GPL-3.0-or-later port of *Stylized HairMesh Creator* by catarackta. Zero Python code copied; only user-authored baked `.glb` meshes may be exported into `public/anatomy/`.
- **MPFB2 skin JPG textures** (`textures/*.jpg`): **Excluded** — CharacterDojo generates procedural skin, lip, lash, brow, eye, and lacquer shading dynamically in GLSL for full customization and minimal bundle size.
