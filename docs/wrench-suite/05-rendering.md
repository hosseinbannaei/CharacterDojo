# 05 — Rendering & Material Unification

Goal: the generator preview and the CharacterDojo runtime must show the same character. Geometry carries everything needed; materials share one contract.

## 1. Geometry contract

| Attribute | Type | Producer | Consumer |
| --- | --- | --- | --- |
| `position` | vec3 | PartKit | all |
| `normal` | vec3 | PartKit (crease-aware) | toon lighting |
| `_outlineNormal` | vec3 | PartKit (welded all-angle) | inverted hull |
| `uv` | vec2 | PartKit | procedural bands, gradients, trim |
| `zone` | float | PartKit | material palette lookup |
| `aRootDist` | float (optional) | hair/cloth | tip gradient / AO |
| `aPinWeight` | float (optional) | cloth | simulation |
| `aClump` | float (optional) | hair | colour jitter |

Do **not** rely on `flatShading` material flags: normals are already baked. Materials must use the normal attribute as-is.

## 2. Shared material contract

```ts
interface ToonRenderParams {
  palette: [THREE.Color, THREE.Color, THREE.Color]; // primary/secondary/accent
  rimColor: THREE.Color;
  rimIntensity: number;
  toonBands: number;         // 2–4
  ambientMin: number;        // 0.35–0.55
  snapResolution: [number, number] | null; // e.g. [320, 240]; null disables
  outlineWidth: number;      // metres, object space
  outlineColor: THREE.Color;
  dither: number;            // 0..1
  aoAttribute: boolean;
}
```

Both LimbMeshGenerator preview and CharacterDojo build the same uniforms from this object. Put it in a shared `render-core` module (future `@wrench/render`); until then duplicate the small struct and keep names identical.

## 3. PS1 vertex snapping

Snap in clip space after skinning, before outline extrusion offset? Order matters:

```
clip = projection * view * model * skinnedPosition
if (snapResolution) {
  clip.xyz /= clip.w;
  clip.xy = floor(clip.xy * snapRes) / snapRes;
  clip.xyz *= clip.w;
}
```

Apply the **identical** transform to the outline hull so the inflated mesh never separates from the base. Optionally snap the outline after extrusion; both passes must use the same grid.

## 4. Inverted-hull outline (no cracks)

Vertex shader (CharacterDojo, skinning included):

```glsl
#include <skinning_pars_vertex>
attribute vec3 _outlineNormal;
uniform float uOutlineWidth;

void main() {
  #include <skinbase_vertex>
  vec3 transformed = vec3(position);
  vec3 objectNormal = vec3(normal);
  if (dot(_outlineNormal, _outlineNormal) > 0.0001) {
    objectNormal = _outlineNormal;
  }
  #include <skinnormal_vertex>
  transformed += normalize(objectNormal) * uOutlineWidth;
  #include <skinning_vertex>

  vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
  // ... same PS1 snap as the base pass ...
  gl_Position = clipPos;
}
```

Rules:

- `side: BackSide`, `depthWrite: true`.
- Same geometry instance as the base mesh (do not clone/weld again).
- Disable outlines when `outlineWidth < 0.5 mm`.
- For GLB round-trips, normalize the exported attribute name on load (`__outlinenormal` → `_outlineNormal`).

## 5. Toon lighting

```
N = normalize(worldNormal) * (gl_FrontFacing ? 1 : -1)
ndotl = dot(N, L) * 0.5 + 0.5
stepped = floor(ndotl * bands) / (bands - 0.5)   // hard-ish bands
stepped = clamp(stepped, 0.12, 1.0)
hemi = mix(groundColor, skyColor, N.y * 0.5 + 0.5)
lit = base * (keyColor * stepped * keyIntensity + hemi * hemiIntensity)
rim = rimColor * smoothstep(0.3, 0.55, pow(1 - dot(N,V), 2.6)) * rimIntensity
color = lit + rim
```

Optional AO: `color *= mix(0.55, 1.0, ao)`.

## 6. Textureless detail

- **UV bands**: `v` along the limb → belts, gradient, tip shading; `u` around → vertical stripe accents.
- **Zone palette**: 3 colours per style; accent used for lips, claws, gems, blade edges.
- **Vertex colour** (future): bake cavity/AO into a float attribute rather than a texture.
- **Dithering**: 4×4 Bayer offset applied to the toon band threshold and rim smoothstep; keeps large flat areas from banding.
- **Triplanar-free panel lines**: use thin inset strips (geometry) or UV `fract` with a hard threshold; never sample textures.

## 7. Z-fighting and draw order

- Outline hull: `polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1`, or push clip Z by `0.0005 * w`.
- Cloth over skin: offset shell by 8–25 mm, not polygon offset alone.
- Decals/inlays: 1–2 mm outward offset plus a rim skirt.
- Transparent hair/cloth: prefer opaque; if alpha is unavoidable, sort back-to-front and disable depth writes for the transparent pass only.

## 8. Draw-call strategy

Current: per layer × per zone (1–3 meshes) + outline each → ~20–40 calls for a character.

Target:

- Studio: keep per-layer meshes for editing.
- Runtime/export: merge all opaque meshes sharing a material into **one geometry per zone** (3 calls) + one outline per zone (3 calls) + face + weapon + hair + cloth.
- Budget: ≤ 12 draw calls per character, excluding UI.

## 9. Unification checklist

- [x] Same normal contract (baked crease normals).
- [x] Same outline normal attribute and shader.
- [x] PS1 snap implemented in Dojo; add to preview.
- [ ] Shared palette/uniform object.
- [ ] Dithering in both.
- [ ] AO attribute in both.
- [ ] Runtime merge pass.
- [ ] GLB attribute-name normalization on load.
