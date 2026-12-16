# Procedural graphic hair, fire and smoke

## Visual target

The references suggest three related looks: flowing colored masses with curved highlights, a bright flame silhouette, and an almost solid black shape interrupted by deliberate gaps and fine tapered edges. The harlequin's tails suggest a fourth look where recognizable hair dissolves into smoke. Judge the result by the shape in motion and its readability at the intended camera distance.

## Proposed representation

A groom contains a small number of semantic **guides**. Each guide is a rooted spline with width, twist and a taper profile. A group of guides defines a clump. A few clumps establish the outer shape and negative spaces. Shorter curves act as bangs, broken ends or flyaways. Stable IDs and deterministic seeds keep these features consistent when parameters or quality settings change.

Start with generated, opaque, curved surface patches. Their boundaries supply real silhouette and gaps. Give them depth and enough thickness where side views expose a flat surface. A shared scalp cap is a hidden coverage layer whose hairline is irregular and style-specific. Avoid a prominent uniform rim. Surface coordinates run from root to tip and across each patch.

Use a shader to draw sparse, shaped interior curves on those surfaces. Evaluate a small set of curves or a coherent procedural flow field in clump coordinates, with line width in screen pixels and derivative-based antialiasing. Give each strand a tapered length, root offset and restrained color. Avoid independent random noise each frame. A directional highlight can use the guide tangent and view/light directions, quantized into art-directed bands. Shadows and near-black silhouettes need manual palette controls because physical lighting alone can erase the graphic design.

## Material behaviors

**Shadow hair** uses opaque dark masses and visible gaps, with two or three restrained internal tones and occasional fine lines. Negative spaces should be designed into clump placement. Near-black edges need a controllable rim or background separation. A few true geometric flyaways can cross the silhouette.

**Fire hair** uses several tapering, curved flame tongues driven by the same guide graph. The core can stay opaque with emissive colors and flickering procedural bands. Add a small, bounded layer of additive particles or translucent tongues around the tips. Camera-facing elements need view-change testing. Bloom is a configurable renderer effect, with a bright non-bloom fallback. Noise moves upward in local guide space, while the base remains attached to the head.

**Hair to smoke** begins as an opaque anchored clump. Toward the tip, blend its color and shape toward wisps while separately increasing a sparse particle layer. Spawn particles along the moving guide near the transition, with velocity inherited from the guide and a stable seed. Move and expand particles, fade them over a finite lifetime, and stop emitting when the character is hidden or the effect is disabled. Opaque coverage and particle opacity are separately controlled to avoid a harsh cut. Explicitly test overlap with the head and other transparent effects.

## Tradeoffs

Opaque clump patches are predictable in depth and support clear cutout silhouettes. They have view-dependent shape, so front, side and back authoring must be checked. Procedural shader lines are cheap in vertex count but still cost fragment time and may shimmer at distance. Particle smoke is flexible but can be dominated by screen coverage, overlapping layers and sorting. Weighted blended order-independent transparency is an approximate option when sorted particles visibly fail and the extra buffers and bandwidth are affordable. [Weighted blended transparency paper](https://www.jcgt.org/published/0002/02/09/paper.pdf)

Volumetric raymarching can create richer smoke but its per-pixel sampling cost scales with projected area and step count. Investigate it as an optional close-up tier after measuring simpler layers. Published procedural fire work shows one possible volumetric direction. [Real-time procedural fire](https://graphics.cs.ucdavis.edu/~hamann/FullerKrishnanMahrousHamannJoy2006Final03102006.pdf)

## Authoring data

```ts
type HairRecipe = {
  version: 1; seed: number;
  clumps: Array<{
    id: string; root: [number, number]; points: [number, number, number][];
    widths: number[]; twist: number[]; profile: 'ribbon' | 'lens';
    material: 'shadow' | 'ink' | 'fire' | 'smoke';
    strandCount: number; lineWidthPx: number; gap: number;
    transition: { start: number; end: number; effect: 'none' | 'smoke' | 'fire' };
  }>;
  palette: string[]; highlight: number; wind: number;
};
```

Root UVs refer to a versioned scalp surface. Curve points and widths are expressed in scalp-local units. The compiler resolves roots and produces deterministic geometry, render attributes and simulation guides. Editing, saved JSON and runtime regeneration use the same recipe. Version migrations must retain visible shape or report lost controls.

## Experiments and gates

1. **Shadow silhouette.** On a neutral sphere, create a long dark sweep with five to ten broad clumps, three intentional gaps and a handful of fine curves. Inspect front, profile, rear and three-quarter views, plus black and light backgrounds. The gaps remain open while the camera turns. Capture at 96, 192 and 512 px subject height.
2. **Flow and highlights.** Animate two or three guide controls and compare the result with a still frame. Lock roots to the scalp. Check that line phase and highlights travel coherently, without popping or broad flashing bands. Use screen-space antialiasing and progressively fade fine lines below a pixel.
3. **Flame and smoke.** Build one flame clump and one smoke-tipped tail from the same guide data. Evaluate readable motion over a still silhouette, directional light changes, a moving character and overlapping geometry. Record particles, screen coverage and transparent layers.
4. **Benchmark.** Set targets only after a reference device is chosen. Record triangles, draw calls, CPU update, GPU frame time and overdraw at the three screen sizes and in a crowd. Test an integrated GPU and a mobile-class browser if supported. Compare opaque-only, effects-on and no-hair baselines.
5. **Validation.** Confirm deterministic rebuild and stable guide IDs, bounded particle memory, release on preset changes, no asset requests during native runtime, predictable save/reload, and screenshots or recordings at fixed camera and lighting. Include slow camera pans and LOD transitions to expose aliasing.

The existing sphere prototype offers a test bed. Its dense swept lock shapes need a new visual evaluation against these references. Its current sway moves the group and should not be described as simulated strands.

Gemini independently proposed an opaque silhouette, procedural surface accents and a bounded pool of wisps or sparks. It also suggested measuring camera-orbit stability, effect transitions and head-turn collisions. Its proposed millisecond and triangle figures are hypotheses that need device-specific profiling. [Gemini consultation](../../docs/research/raw/gemini-1-2026-12-14T10-10-45-684Z-research-question-design-stylized-game-h.md)
