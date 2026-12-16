# Standalone procedural hair

## First build

Build a textureless groom on a plain sphere. The sphere provides predictable scalp coordinates, root attachment and collision. The preview needs an orbit camera, a neutral background, and lighting that reveals both the silhouette and moving highlights. Keep controls limited to preset, quality, motion and reset. Character integration and image fitting resume after the groom holds up on its own.

Run `npm run dev` in CharacterDojo and open `/hair-preview.html` on the printed server address. The separate page is also included in the production build. In the preview, use the quality toggle to compare silhouette and highlight stability while keeping the camera fixed.

1. **Represent the groom as numbers.** Store a seeded recipe with spherical root coordinates, guide control points or procedural guide coefficients, width and depth envelopes, curl, clump spread, color range, and sheen. Use a swept side-part as the default study and a loose curl study to show that the same compiler supports another shape.
2. **Build it in layers.** Generate a scalp coverage layer. Build primary locks as smooth flattened sweeps with parallel-transport frames and a continuous taper. Add controlled narrower interference locks and a few flyaways at close range. Leave deliberate openings between locks and keep roots under the coverage layer. Use deterministic seeds so a parameter edit and reload produce the same groom.
3. **Shade along the guide.** Store longitudinal UVs. Use a diffuse body color and an anisotropic highlight whose direction follows each guide. Test with both a broad neutral key and a cool grazing rim. Keep color and reflectance editable. The first renderer uses opaque generated geometry to keep depth ordering simple.
4. **Batch by layer and material.** Keep the scalp, main locks, and fine layers distinct. Start with preview tiers that change tessellation and secondary lock count while keeping the major guides fixed. Bound the high tier to 45,000 triangles and six groom draw batches before shadows. Verify actual counts.
5. **Separate simulation.** The first static rest groom must look good from front, side, rear, and overhead before adding simulation. Secondary motion should pin scalp roots and alter the guide curves smoothly. Add XPBD guide collision later if the motion and collision fixtures require it.

## Acceptance

- Open the separate preview route and see a sphere and groom without loading a character document, image, texture, or imported mesh.
- Orbit around both grooms. Check coverage at the part, distinct lock groups, clean tapered ends and highlights that move with the lighting. Compare the low and high tiers from the same camera.
- Exercise repeated preset switches and resets. Ensure the preview replaces and disposes old geometry and materials.
- Verify deterministic topology and buffers, finite positions and normals, UV bounds, and bounded draw batches and triangles. Check the WebGL console for shader errors.

## Review sources

Three.js gives the first renderer a maintained anisotropic material. Production hair references distinguish authored guides, volumetric layer design and directional reflection. These inform the architecture without introducing a production renderer or imported assets. [Three.js MeshPhysicalMaterial](https://github.com/mrdoob/three.js/blob/dev/docs/pages/MeshPhysicalMaterial.html.md) · [Pixar hair style guides](https://graphics.pixar.com/library/HairEmoting/paper.pdf) · [Disney artist-friendly hair shading](https://studios.disneyresearch.com/wp-content/uploads/2019/04/An-Artist-Friendly-Hair-Shading-System-Paper.pdf)

Gemini's review favored opaque swept volumes for close inspection. The first pass adopts stable frames and checks that highlights remain continuous across a full turn. Its timing estimates need profiling on the target hardware. [Gemini consultation](../../docs/research/raw/gemini-1-2026-12-14T09-58-45-679Z-review-a-standalone-browser-hair-rendere.md)
