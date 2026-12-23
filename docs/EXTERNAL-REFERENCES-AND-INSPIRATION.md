# External References, Inspiration & Licensing Boundaries

Master index of every external asset pack, open-source repository, addon, and article referenced during the Vesper / Blender CC0 Head / LOD iteration.

> **Strict rule:** Third-party code under GPL or non-commercial/restricted licenses is **never** copied into `CharacterDojo/`. Reference downloads live outside the repository under `DojoReferences/`.

| Project / Asset | URL | License | Used For / What We Took | Status |
| --- | --- | --- | --- | --- |
| **Blender Human Base Meshes v1.4.1** | https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip | **CC0 1.0** | `Head - Generic Topology` & `Head - Planar` (318v / 316q pure-quad closed heads) exported to `public/anatomy/blender_heads.json` via `scripts/export_blender_heads.py` | **Incorporated** (data/mesh only) |
| **MPFB2 / MakeHuman Assets** | Local `DojoReferences/mpfb2/src/mpfb/data/` | **CC0 1.0** (assets) / GPL-3.0 (Python code) | Body mesh, 129 morph targets, 53-bone game rig & weights packed into `public/anatomy/mpfb_anatomy.cdmp` + region-weighted LOD pack `public/anatomy/mpfb_lods.cdld` | **Incorporated** (assets only; zero GPL Python copied) |
| **VRoid Beta Sample Models (`madjin/vrm-samples`)** | https://github.com/madjin/vrm-samples (`vroid/beta/*.vrm`) | **CC0 1.0** (verified per-file in embedded VRM JSON) | `Darkness_Shibu.vrm` bob hair (`Hair001.baked`) exported to `public/anatomy/darkness_shibu_hair.glb` via `scripts/export_blender_heads.py`. Other verified CC0 beta candidates: `Victoria_Rubin`, `Vita`, `Vivi`, `Sendagaya_Shino`, `Sendagaya_Shibu`, `Sakurada_Fumiriya`, `HairSample_Female`, `HairSample_Male`, `Avatar_Orion` | **Incorporated** (`Darkness_Shibu` hair only) |
| **`riel-gab/hairmesh`** (port of *Stylized HairMesh Creator* by catarackta) | https://github.com/riel-gab/hairmesh | **GPL-3.0-or-later** (icons: CC0-1.0) | **Planned offline authoring tool** in Blender 5.1+: draw curves over our Blender CC0 head, stretch walls into locks, toggle Live (curves) ↔ Baked (quad meshes), modifiers (`tube`, `mask`, `thickness`, `twist`, `noise`, `curls`, `fill`, `density`). Export only baked `.glb` meshes into CharacterDojo | **Recommended next tool** (zero code copied) |
| **`M3-org/CharacterStudio`** | https://github.com/M3-org/CharacterStudio | **MIT** | Architectural inspiration (Three.js + WebGL + React): `cull-mesh.js` (hide skin under clothes/hair), `OverlayTextureManager.js` (2D UV overlays for faces/makeup), `merge-geometry.js` + `create-texture-atlas.js`, `EmotionManager`/`blinkManager`/`lookatManager`/`lipsync`, `VRMExporter.js` | **Studied** (patterns to adapt) |
| **`ANonABento/lochara`** | https://github.com/ANonABento/lochara | **MIT** | Core design rule from `docs/research.md` (echoing Charakuru): never generate a full character as one mesh; keep face/body on a proven rigged template and attach modular rigid parts separately; transfer skin weights from a known-good rig. Also notes **HairDeck** (Apache-2.0) | **Studied** (architecture principle) |
| **Mint.gg CC0 Humanoid Assets** | Mint.gg (downloaded to `DojoReferences/meshes/mint_cc0/`) | **CC0 1.0** | Rendered clay contact sheets for comparison (`mint_female-head-base-mesh`, `mint_anime-head-base-mesh`, `mint_mannequin-head`, bodies & bobs). Strong backup head candidates if needed later | **Reference only** (not yet imported) |
| **GroomLab / Humanoit Hair Curl Math** | `DojoReferences/groomlab/` & `DojoReferences/humanoit/` | **Apache 2.0** | Length-preserving wave/curl math reimplemented in TypeScript inside `src/engine/anatomy/vesperHairGroom.ts` | **Adapted math** (no private packages) |
| **`awesome-genmedia/skills`** | https://github.com/awesome-genmedia/skills/blob/main/categories/3d-ar/ai-3d-model-generator/SKILL.md | Reference skill | Reviewed during discussion on improving AI 3D modeling quality via structured workflows & visual verification loops | **Read / discussed** |
| **Stair Truck Agent Trials** | https://z-10.github.io/stair-truck-agent-trials/ | Web article | Discussed why spatial 3D reasoning fails without visual feedback loops and artist-authored base topology | **Read / discussed** |

## Explicitly Excluded (Do NOT Incorporate)

- **VRoid Studio *stable* models** (`vroid/stable/AvatarSample_A/B/C.vrm`, `fem_vroid.vrm`, `masc_vroid.vrm`): embedded license is `Other` (Pixiv terms restrict competing character creators).
- **`Seed-san.vrm`**, **`cryptovoxels.vrm`**, **`meebits/meebit_09842.vrm`**: restricted / `Redistribution_Prohibited`.
- **Humanoit private/character packages** (`Petite`, `Sora 05`, `Lexi`, etc.): excluded.
- **HairNet Blender addon** (`DojoReferences/HairNet/`): GPL, studied conceptually only.
- **MPFB2 / VRoid GPL or Python source code**: never copied or imported.
