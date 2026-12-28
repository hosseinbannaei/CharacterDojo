# Elden Ring · Detailed Appearance study

[Face blueprint](BLUEPRINT.md) · [Roadmap](ROADMAP.md)

**Evidence.** The community creator inventory documents the menus and numeric ranges. Multiple recorded recipes independently corroborate the major categories. The sources establish parameter behavior and repeatable recipes. The internal order of morphs, skin weights and validation rules is undocumented in the material reviewed. [Creator inventory](https://eldenring.wiki.gg/wiki/Character_Creator) · [Recorded slider walkthrough](https://www.youtube.com/watch?v=HKHEp98ut4o) · [Independent menu transcription](https://steamcommunity.com/sharedfiles/filedetails/?id=3275057381)

## Face inventory

Many detailed fields have 0–255 ranges. The following descriptions reorganize the observed menu into practical anatomy groups.

| Game area | What the player can vary |
| --- | --- |
| Templates and balance | Body-type-specific base appearances, bone structure, strength of facial features, apparent age and aspect. Individual balance controls affect forehead versus nose, overall facial projection/orientation and vertical versus horizontal proportions. |
| Forehead and orbital area | Forehead projection/orientation plus multiple brow-ridge heights. Eye position, size, slant and spacing are distinct. |
| Nose bridge and tip | Depth and length of the ridge, overall position/height, projection, tip elevation and inclination. |
| Nostrils | Aperture size, width and slant are separate fields. |
| Cheek | Cheekbone height, depth, width and projection, plus cheek fullness. |
| Lip and mouth | Lip shape, resting expression, size, fullness, thickness and projection. Mouth position, width, slant, occlusion and mouth-to-chin relationship are separate controls. |
| Chin and jaw | Chin tip position, projection, length, depth, overall size, height and width. Lower jaw position, contour, width and projection. |
| Surface appearance | Per-eye iris size/color, whites, clouding and position with matching options. Separate brows, lashes, cosmetics, skin features, tattoo/mark and eye-covering choices. |

The distinction between top-level facial balance and a local feature is particularly useful. Nose tip projection and nostril width belong in the same feature panel yet require independently measurable deformation. Similarly, a lip contour can change while the mouth remains at the same height. [Creator inventory](https://eldenring.wiki.gg/wiki/Character_Creator) · [Detailed recipe showing the separate nose, mouth and chin fields](https://www.youtube.com/watch?v=VAO-znpGyHQ)

## Body inventory for future work

The documented Alter Body menu exposes broad **head, chest, abdomen, arms and legs** size channels, plus musculature and body hair amount/color. Base body types and templates give starting context. The checked menu does not establish independent neck, shoulders, forearm, wrist, hand/finger, pelvis, thigh, calf, ankle or foot/toe sliders. Appearance of an individual segment in a screenshot is insufficient to infer a separate control. [Alter Body list](https://eldenring.wiki.gg/wiki/Character_Creation)

## What CharacterDojo should adopt

- Support a **numerical face recipe** with stable semantic field names, per-region reset and saved favorites. Preserve deliberate side differences. The observed similar-face workflow is useful inspiration for bounded local variants after the core edits are proven. [Similar faces and saved appearances](https://eldenring.wiki.gg/wiki/Character_Creator)
- Put global head balance before feature controls. Show front and profile together for depth, projection and slant. Give every slider one predictable visible job.
- Use localized control regions and corrective constraints as a proposed CharacterDojo design. Validate stacked extremes and motion. The ability to reproduce a recipe is evidence of repeatable authoring, while shape safety needs its own tests. Add a direct vertex mode beyond the observed numeric interface.
