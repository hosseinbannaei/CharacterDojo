# Character creator reference register

Use the owner's files as the primary modeling evidence. Open the geometry locally, pick the relevant part, and carry its shape decisions into the procedural recipe. Source files and screenshots belong to the authoring workflow. Keep them outside public assets, saved runtime documents, and bundled character code.

## Owner-authored 3D sources

All paths in this table are relative to `I:/BlenderNext/`. Retain that library as read-only. The listed counts are base mesh vertices observed in Blender 5.2.1 and exclude generated mirror geometry and modifier evaluation.

| Priority and source | What it establishes |
| --- | --- |
| `Library/Characters/Jumper/Jumper_06.blend` | Primary Regular Human construction reference. The body has named sections, including UpperBody, MidBody, Pelvis, UpperArm, Forearm, Hand, Thigh, LowerLeg, Neck, Head and Feet. Read rest lengths, attachment locations, thickness peaks and transitions. The forearm has 49 vertices, hand 52, head and feet 57 each before modifiers. Check the foot and hand profiles separately from the hero pose and accessories. |
| `Templates/Wrench_Female_Base_01.blend` and `Library/Parts/Bodies_Torsos.blend` | Secondary neutral body and torso evidence. Compare shoulder-to-chest, waist-to-hip and trunk depth. Use those landmarks to resolve where a segmented source exaggerates gaps. |
| `Library/Parts/Heads_Base.blend` | Head topology and face plane. Several head cages have 26 vertices. Compare face depth, jaw, ear placement, and neck handoff. Keep the face projection separate and fit a readable human shell before adding facial detail. |
| `Library/Parts/Limbs_Hands_Feet.blend` | Arm taper, calf placement, thumb web, palm planes, ankle, heel, instep, and toe box. The suite Footwear Lab measurements document how to turn a source foot into named sections. Inspect the actual source before choosing a wrist, palm or foot generator. |
| `Library/Parts/Hair_Styles.blend` and `Library/Characters/Maggy/Maggy_03.blend` | Large hair masses, broad planes, and back-view readability. The parts library has several roughly 65–118-vertex base hair examples. Fit attachment, silhouette, bend and taper to the existing scalp guides. |
| `Library/Characters/ElfInDress/` and `Library/Characters/Dolls/Doll_Base_06.blend` | Structured skirt behavior and garment silhouette. Inspect waist attachment and front/side/rear volume separately. The Doll is also later evidence for sockets and purposeful gaps. Its main mesh has 1,958 base vertices in 21 connected components and named arm sockets. The high-res sample shares its base positions and connectivity and adds Multires. |
| `Library/Characters/Others/FloatingLimbs.blend` and numbered studies beside it | Secondary evidence for intentional separation and readable silhouettes. Use for Shattered Human or Floating Doll after the regular body is established. |

For each source part, write down the file/object, normalizing frame, selected landmark or profile, measured value or polygon feature, destination recipe field, and verified view. Use rest pose and side/front/profile measurements where possible. A good extraction is a named shoulder break or elbow section with an origin and a destination field. A full mesh dump alone does not supply editable design controls.

Begin the neutral torso cross-check with `Torso.001` in the female base template and the named `Torso_06`, `Pelvis_06`, and `Neck_06` meshes in the torso library. These exact objects were verified in Blender. Resolve orientation, object scale, parent transform, and any Mirror modifier before treating raw local bounds as anatomical dimensions.

## Tutorials and the style image

- Read the [body reference atlas](BODY-REFERENCE-ATLAS.md) for the existing method library. Use [Grant Abbitt's PS1 modeling lesson](https://www.youtube.com/watch?v=uIHuqFLa_X0) for sparse mirrored body/head construction and [Sorry Stacy's modeling walkthrough](https://www.youtube.com/watch?v=qO3D7LuV3Ys&t=2040s) for the treatment of hands and feet and the surrounding modeling decisions. Cite the specific technique used. The owner's mesh determines the target proportions.
- Use [Blender's Curve to Mesh reference](https://docs.blender.org/manual/en/5.2/modeling/geometry_nodes/curve/operations/curve_to_mesh.html) for a path-plus-profile hair construction model. Keep the actual mass placement and parting informed by the owner's hair examples.
- [Painterly anime thumbnail](references/painterly-anime-thumbnail.png) was supplied by the owner for visual study. Creator and reuse terms are unverified. Keep it in documentation only and use it to reason about tone groups, fold shapes, edge treatment, and material response. Its pose, text and occlusions make it unsuitable for anatomy or fit measurements.

## Optional outside models

Additional models are optional for this pass. Add a small number only when a named gap remains after inspecting BlenderNext. Good targets are an editable low-poly human in a neutral pose with visible shoulder and hip topology, a hand/foot whose silhouettes remain clear in clay, or one fitted blouse or structured skirt with inspectable construction. Prefer a clean low-resolution cage with visible wireframe, multiple views, and actual geometry carrying its silhouette. A render with dense triangulation or detail baked into textures is a poor topology benchmark.

Put downloaded references in a local, out-of-runtime folder such as `I:/BlenderNext/References/External/`. Record the listing URL, creator, exact license, file name, and the question it answers. Prefer CC0 or a clearly suitable license. Respect attribution and redistribution terms. Use the [Sketchfab model inspector](https://sketchfab.com/features) for wireframe inspection and check the [listing's license](https://sketchfab.com/licenses) before downloading or deriving from a model. Do not upload owner-authored sources to a consultant as part of a reference search.

## Older game meshes as visual studies

[The Models Resource](https://models.spriters-resource.com/) is useful for studying how shipped games allocated polygons. Start with one gameplay-scale example per question and prefer listings with browser previews. Study [Kingdom Hearts: 358/2 Days on DS](https://models.spriters-resource.com/ds_dsi/kh358/) for silhouettes and large planes under a tight budget, [Kingdom Hearts: Birth by Sleep on PSP](https://models.spriters-resource.com/psp/kingdomheartsbirthbysleep/asset/283465/) for intermediate stylization, and [Kingdom Hearts on PS2](https://models.spriters-resource.com/playstation_2/KingdomHearts/) for facial planes, garment volume, and the range between gameplay and high-detail variants. These are study candidates. Their meshes and polygon counts have not been verified locally.

Compare neutral/clay, wireframe where available, and gameplay-scale views. Record the platform, model variant, what is carried by geometry versus texture, and one transferable construction rule. Prefer a gameplay or NPC mesh to a cutscene model when judging budget. Raw archive vertex totals can include duplicated points at UV and normal seams, so record the counting method before using any count as evidence.

Use the archived models for visual analysis and generalized construction lessons only. The site says it does not own the original assets or grant commercial use rights. Keep listing links and original study notes in the project. Keep third-party extracted meshes, topology, textures, rigs and distinctive designs out of the generator, repository, deliverables, and consultant uploads. The owner's BlenderNext geometry remains the base for this product. [The Models Resource usage FAQ](https://models.spriters-resource.com/page/help/)
