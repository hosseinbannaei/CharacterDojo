# CharacterDojo hair authoring blueprint

The [human-first V1 contract](CHARACTER-CREATOR-V1.md) calls for one editable reference-derived hairstyle after primary anatomy. The hair architecture and later experiments below remain reference material.

## Product target

Build a hairstyle editor for CharacterDojo’s sharp, silhouette-led V1 characters. Start with a blank, stylized low-poly head. The artist places a part, builds masses around the head, shapes their outlines, and edits individual locks where they matter. The file saves the design as editable data. The arena renders and animates that same design.

**Asset-free runtime is a release requirement.** A hairstyle recipe may contain numbers, colors, enums, IDs, and a deterministic seed. The compiler generates all surfaces and vertex attributes, and the shader evaluates bands and strand detail directly. A fresh install must open, render, and animate a saved recipe with zero hair-specific mesh, texture, curve, or image requests. Art references support the authoring process. They have no runtime role.

The first convincing demonstration is a **geometric bob, a swept long curtain, and gathered twin tails**, authored and saved through the same tools. These cover a close-fitting shape, a long continuous shape, and a split shape with motion. V1 needs only one polished hairstyle equipped on a saved character in the arena. The three designs are editor acceptance fixtures. Keep face features for the planned 2D face layer. [Action-figure V1 scope](../../docs/blueprint/75-action-figure-v1.md)

## Drawing and modelling rules

| Reference | Rule for CharacterDojo |
| --- | --- |
| The supplied geometric illustration and deep side-part examples | Draw the part as a line with a direction change across it. Give the hairstyle one dominant sweep and a quieter opposite side. Let selected ridges and breaks define the angular style. |
| The supplied PS1 bob and low-poly wireframes | Build a continuous crown and rear mass with a designed hem. Give the front enough depth to hold its profile. Let broad faces share normals and keep hard edges at the hem, a bevel, or an intentional panel overlap. |
| The supplied curtain, twin-tail, and painted examples | Show where locks grow and where they gather. Give the rear a clear flow into the nape or ties. Place dark masses and negative spaces first. Add a few directional highlights and accents after those shapes work. |

**Head construction.** Establish the cranium, temple planes, cheek width, jaw hinge, and chin before sculpting the coiffure. In front view the cheek and jaw widths determine the taper. In profile the same jaw hinge and chin points determine the mandibular angle and chin projection. Use a centerline and shared horizontal guides for the forehead, brow plane, cheek, and chin across front, profile, and three-quarter drawings. Make the back of the skull visible in the profile study before fitting hair. Keep the face surface broad enough for projected artwork. Treat these landmarks as adjustable stylization controls. [Proko’s front-view construction](https://www.proko.com/course-lesson/how-to-draw-the-head-front-view/) · [Michael Hampton on head planes](https://www.proko.com/course-lesson/planes-and-forms-of-the-head/)

**Hair construction.** Establish the hairline, part, and growth or gathering direction. Block out the back mass and outline before the bangs. Use a few uneven groups with different weights and silhouettes. Sketch the outline from front, profile, rear, and top, then check a three-quarter view for how the masses overlap. Hair follows the skull near its roots and gains volume as it leaves the scalp. Highlights and fine strokes describe that volume and follow clump flow. [Drawing hair across views](https://www.clipstudio.net/how-to-draw/archives/159719) · [Laovaan’s silhouette and flow workflow](https://www.clipstudio.net/how-to-draw/archives/171638)

**Tutorials informing the workflow.** The supplied videos are modelling references. The blueprint uses the visible chapter structure where available and treats the remaining videos as visual references for review. Sorrystacy’s sequence goes from sketch to modelling, rigging, UVs, and texture. The modelling-and-texture tutorial includes shape types, remixing, and a separate texturing pass. Thomas Potter’s linked 15:05 falls in asymmetrical detailing, after establishing the hair base. Use that sequence for our fixtures. Hold the sketch, blockout, and shaded result up to the same cameras. [Sorrystacy’s low-poly hair tutorial](https://www.youtube.com/watch?v=kGSChMmW6x4) · [Low-poly modelling and texturing tutorial](https://www.youtube.com/watch?v=SFdLEc2G_Jk&vl=en) · [Thomas Potter’s game-hair tutorial at 15:05](https://www.youtube.com/watch?v=2bntOVgcRdM&t=905) · [The Ultimate Low Poly Hair Guide](https://www.youtube.com/watch?v=xbz1ZUC3ywc)

## What the artist can do

1. **Start empty or load an editable example.** The design can start with an exposed scalp. The examples exercise the same recipe format and tool actions as a custom design.
2. **Place the part and sections.** Show the scalp guide surface on demand. Draw or edit the hairline and part with control points. Create a region for the crown or nape, place guides for its flow, and adjust its hem and volume from side and back.
3. **Shape a lock.** Place a root on a region, draw a rough stroke along its guide surface, and refine it with movable 3D points. A front-view stroke alone cannot specify depth. The selected cage supplies initial depth, and the artist refines it in profile or with a 3D handle. The first slice supports root placement and point editing before the freehand tool.
4. **Reuse work.** Select guides in the viewport or by group. Mirror, duplicate, hide, delete, and undo. A mirrored copy can be edited independently. Adjust cross-section, width, thickness, taper, twist, and geometric sharpness at the group level, with overrides where needed. A gathered group lets several roots converge at a tie and move together beyond it.
5. **Inspect, move, and save.** Use orthographic Front, Profile, Rear, and Top alongside an orbit and game-scale preview. A silhouette view hides surface detail. A turn-and-stop test previews the motion. Save and reload an editable recipe, then apply it to the character and verify it in the arena.

VRoid’s useful idea is its authoring model. It combines freehand guides on a cage, control-point editing, group parameters, and hair bounce. CharacterDojo will use its own controls, graphics, and file format. [VRoid hair editor](https://vroid.pixiv.help/hc/en-us/articles/360012339194-Hair-Editor) · [VRoid custom hairstyles](https://vroid.pixiv.help/hc/en-us/articles/900005678786-How-do-I-customize-hairstyles) · [VRoid hair bounce](https://vroid.pixiv.help/hc/en-us/articles/900006910023-I-want-to-edit-hair-bounce)

## Data and geometry

```text
Head profile → scalp surface and landmarks → saved hairstyle recipe
  → coverage surfaces and moving locks → Noir hair material → Lab and arena
```

| Recipe data | Semantics |
| --- | --- |
| Version, stable IDs, seed, scalp profile ID | A saved design can be migrated and recompiled deterministically. Scalp coordinates outlive changes to render tessellation. |
| Part and hairline curves | Surface-local paths with explicit breaks. The part determines where flow diverges. The border marks the intended skin-to-hair transition. |
| Coverage regions | Scalp boundaries, guide direction, stand-off volume, and optional free hems. Bind a region to the head or give a long free edge secondary motion. |
| Groups and guides | Group role, surface-anchored root, head-local 3D control points, interpolation, sampled width and depth ramps, twist, color and motion settings. Express offsets in normalized head units. Resolve each root on a versioned scalp surface with a local tangent frame. |
| Material and motion | Palette, gradient, highlight width and strength, strand density, pin extent, stiffness, damping, and collision margin. Stable group IDs associate motion state with the intended shape. |

**Two surface primitives.** First, a coverage panel builds a continuous crown, nape, or curtain. Start with row-and-column strips between guide boundaries so the flow runs from part or roots to the hem. The underside tucks inward at exposed hems. Second, a shaped lock sweeps a low-sided wedge, lens, or ribbon profile along a guide. Use it for bangs, cheek locks, and movable tails. Reserve narrow primitives for a few silhouette-changing flyaways. Fine visual strands come from the shader. Artists choose which groups overlap and which leave an open gap. This gives one toolset both a solid bob and naturally separated tails.

**Clearance.** Sample the actual generated head surface for roots and crown offsets. Check coverage triangle interiors against the head, since safe vertices can still produce faces that cut through the forehead. Test free locks at the tip and along their path. Where a guide intentionally starts inside a tie or under a neighbouring panel, allow the intended overlap between hair surfaces. Flag penetration of the head and unexpected exposed skin within an artist-marked coverage region. Keep visible scalp in a part or intentional opening. The Lab’s earlier rear gaps and crown intersections become regression fixtures.

**Shape and shading are separate controls.** Angular changes the interpolation, section shape, and locations of deliberate breaks. Soft rounds those transitions. Smooth normals across broad continuous surfaces in either mode. Split or crease normals at selected ridges and structural seams. Join normals across UV seams where the surface should read as one mass. Use geometry for a cut that changes the outer contour, an overlap seam for stacked locks, and a restrained shader crease for a shallow interior divide.

**Compiler contract.** A pure build step takes a validated recipe, resolved scalp surface, and detail tier. It returns indexed geometry, UV or flow attributes, stable root/guide bindings, bounds, and diagnostics. Keep buffers for motion updates and rebuild topology only when editing changes it. Separate the serializable data from renderer objects. Reject invalid arrays, nonfinite values, missing IDs, and over-budget recipes with a clear message and the last valid preview. Preserve saved custom work across reload and schema upgrades.

Place the recipe schema, scalp queries, panel compiler, and guide sweep in `src/engine/hair/`. Keep interaction state and drawing tools in `src/hair-preview/` while the Lab is the first authoring surface. Treat selection, tool mode, camera, and the undo stack as editor state. Store the hairstyle recipe in the character schema when the runtime adapter lands. Export and import the same versioned recipe from the Lab so designs can move between projects and become checked-in fixtures. One undo entry should cover a whole drag or stroke. Persist the last valid recipe after each committed edit.

The first demo should exercise two geometry operations in order. Sketch a closed coverage region with a part at the crown and a nape hem, then add a cheek lock with a scalp root and editable bend and tip. This proves that a large shape and a local correction can coexist. Extend that exact editor with more points, repeated groups, and motion after this demo works.

## Rendering and motion

- **Noir toon material.** Keep the proven directional bands and sparse procedural strand accents. Provide UV flow along the lock and a continuous flow field across large crown panels. Shape highlights with direction, a position ramp, and soft end masks. Fade high-frequency strokes at distance. Blend or suppress repeating detail where guide coordinates converge at the crown. Retain a matte and near-black treatment where silhouette dominates. Render outputs in the target color space and preserve existing Noir material users.
- **Motion.** Pin roots and tied sections to the evaluated head pose. Simulate a few control points or a damped hinge per free group. Start with head acceleration driving lag and return, then add collision and richer guide motion where needed. Preserve each group’s character during a turn or stop. Recompute the deformed frame and keep thickness/width stable. Short fixed hair can stay rigid. Reset on teleports and recipe changes. The same test motion should produce the same general result in the Lab and arena.
- **Detail tiers.** At game distance retain full mass, angular breaks, and tip silhouettes with a coarse mesh. Increase subdivisions or enable a few shader accents for close inspection. Keep part, root, main silhouette, and motion identity stable between tiers. Track triangle count, draw calls, CPU update time, and GPU time on the same fixture. Measure before choosing budgets.
- **Further range.** Add a twist-and-repeat guide type for curls and coils, a path-and-interleave primitive for braids, and tightly gathered short regions for cropped hair. Existing guide motion can also drive separate fire or smoke tips as a later effect. Each addition should solve a missing structural capability demonstrated by a design, with its recipe remaining editable. [Hair effects research](HAIR-RESEARCH.md)

## Drawing reference library

A small searchable library can improve the decisions made during implementation. Index original or permitted examples by **view, construction problem, and layer**. Start with annotated turnarounds and short notes on why the shapes work. This gives the next session concrete examples to retrieve and compare. It also gives humans and tools shared acceptance criteria.

Each entry should include a source link, attribution and usage status, available views, relevant landmarks, a dominant mass or flow trace, a short rule, and a validation cue. Example entries include a front/profile jaw construction, a rear bob hem with an inward bevel, a top view with directional flow on either side of a part, and a gathered crown flowing into two roots. Store original diagrams and references we are allowed to retain. For books and courses, keep the citation, page or lesson pointer, and an original summary. Begin with a Markdown index and tags. Add search infrastructure once the collection grows large enough to justify it.

Translate the useful lessons into project fixtures. A front jaw reference becomes a front and profile landmark overlay. A hair chapter becomes a sketch beside the grey blockout and shaded turntable. Preserve the failures and their fixes as well, including the previous visible rim, scalp crescents, and edge-on strips. Retrieval improves the work we can do in context. Visual checks and repeatable geometry rules turn those lessons into durable project knowledge.

## Implementation order and acceptance

| Stage | Deliverable | Acceptance |
| --- | --- | --- |
| 1. Head and scalp | Reusable faceted head profile, smooth shading with deliberate creases, versioned scalp surface, few editable head landmarks, matched cameras | A blank original head reads in front, profile, rear, top, and three-quarter views. Forehead, temples, and jaw align with the construction overlay. The same scalp profile provides render data and root queries. |
| 2. First editable design | Versioned recipe, add/select/delete guides, editable 3D points, cross-section controls, coverage panel, silhouette view, save/reload | Author a bob from an empty design in the Lab. Edit the fringe without disturbing rear coverage. Move a control point from profile and verify it in front and top. Save and reopen with the same geometry. |
| 3. Range and usable tools | Group edits, mirror/duplicate, undo, part/hairline editing, freehand placement on the cage, geometry form options | Author a long swept curtain and twin tails with the same editor and schema. The compiler uses the same primitives for all three. A new part, hem, and lock arrangement can be built without adding a preset or writing code. |
| 4. Shading and motion | Flow-driven Noir shader, short/long motion behaviour, collision diagnostics, quality tiers | A black silhouette reads at the arena camera. Close-up bands follow the design without a crown pinwheel or seam flash. Roots stay planted during turn and hard stop. Tail groups lag and settle independently. |
| 5. Runtime handoff | Character recipe field and an adapter for existing hair presets, shared compiler, editor-to-arena run | Equip, save, reload, and play at least one custom design. Existing saved characters still resolve their hairstyles. Lab and arena match on root position, palette, silhouette and response to the same motion. |

For every fixture, capture a grey blockout, black silhouette, and shaded sheet at matched cameras. Inspect both profiles for asymmetric designs. Include a short turn-and-stop clip at game distance and a check at minimum and maximum hairline settings. Test repeatable builds, finite positions/normals, edge consistency where panels should close, unintended head intersection, saved recipe round trips, and usable performance while dragging guide points. A convincing head-on render alone cannot pass a stage.

For the asset-free check, import a recipe into a fresh browser context, allow the application bundle, and inspect network requests through a turn-and-stop playback. Hair should require only the recipe and already-loaded program code. For seeded tools, compare two seeds and confirm that each reproduces the same result after reload.

**Starting point in the repo.** Keep the existing Lab and camera controls as the test harness. Use its bob and current grooms as visual comparisons while making editable recipes. Reuse the Noir study shader and the existing project motion infrastructure where it meets the editor/runtime contract. The Lab geometry and arena hair currently take different paths. Share the compiler at the runtime handoff and preserve the legacy path for existing saves until the adapter is verified. [Hair Lab](../src/hair-preview/main.ts) · [Bob study](../src/hair-preview/bob.ts) · [Noir material](../src/engine/shaders/noirToonMaterial.ts) · [Arena hair assembly](../src/engine/procedural/assemble.ts)
