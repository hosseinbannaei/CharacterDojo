# Street Fighter 6 · Avatar Creator study

[Face blueprint](BLUEPRINT.md) · [Roadmap](ROADMAP.md)

**Evidence.** Capcom's production overview and manual establish the categories and gameplay use. A full creator walkthrough and older menu guide supply UI detail. Capcom names RE Engine and describes muscle tension in the game. The checked sources do not describe the avatar's facial deformation solver, mesh data or how its extremes are corrected. This study uses documented player-facing behavior. [Capcom World Tour overview](https://news.capcomusa.com/2022/09/15/details-on-street-fighter-6s-world-tour-battle-hub-four-world-warriors-and-a-closed-beta/) · [RE Engine announcement](https://news.capcomusa.com/2022/06/02/street-fighter-6-redefines-the-genre-in-2023) · [Creator walkthrough](https://www.youtube.com/watch?v=oWpDqQDaZp4)

## Face inventory

| Layer | Controls or choices supported by the sources |
| --- | --- |
| Starting point | Avatar and body presets, randomization and a face preset blend reported in the beta. Verify blend behavior in the installed game before using it as an exact implementation benchmark. |
| Head and face | Forehead, temples, cheeks, jaw and chin categories. Capcom explicitly calls out cheek depth and jaw length. The published sources do not establish numeric ranges for every axis. |
| Eye and brow | Eye shape, iris/sclera, lashes and brows are distinct authoring areas. |
| Nose, mouth and ear | Independent sections with geometry tuning. Exact labels should be transcribed from the menu if a 1:1 control comparison is needed. |
| Presentation | Skin, definition, facial hair, makeup/paint, color and voice. Expression appears in a filmed or reported creator workflow. Treat those as distinct from neutral geometry. |

Sources for menu detail. [Menu inventory](https://theloadout.com/street-fighter-6/character-creation-character-customisation) · [Beta workflow](https://www.talktimelive.com/post/street-fighter-6-beta-thoughts-ps5) · [Face and recipe walkthrough](https://www.youtube.com/watch?v=8nPggP2PbIo)

## Body inventory for future work

- **Overall**. Body template, stature and upper/lower balance. Sitting height is reported in the beta menu. Head scale and neck length belong to the body proportion workflow in the same report.
- **Upper**. Chest, traps, lats, arms, waist and abdomen are reported in the available walkthrough/menus. Treat individual forearm, wrist, hand and finger axes as an audit item where the sources fail to show the exact field.
- **Lower**. Pelvis, glutes, thighs and feet are reported. Capcom confirms length changes to arms and legs can affect reach in combat. Use the walkthrough to verify subdivision into calf, ankle, foot and toe controls before claiming parity.
- **Surface and motion**. Muscle definition, skin and body hair are authoring categories. The character is used in World Tour and can be taken to the Battle Hub. Check geometry, animation and gameplay proportions as separate outcomes when borrowing the pattern. [Official avatar manual](https://game.capcom.com/manual/SF6/es/steam/page/1/3) · [Official Battle Hub manual](https://game.capcom.com/manual/SF6/en/ps5/page/5/1) · [Menu observations](https://www.reddit.com/r/StreetFighter/comments/xwipk3/)

## What CharacterDojo should adopt

A useful pattern is **preset → region → local controls → recipe → gameplay**. A preset establishes a coherent identity. Regional editing lets a user target cheek depth, jaw length or eye shape directly. Appearance can then change independently of the shape. Adopt original layout and names suited to CharacterDojo.

For our implementation, blend compatible original presets in their common parameter space and test the midpoint as well as both endpoints. Support asymmetry explicitly. Keep the parameter range expressive, including strong stylization. Use an evaluated geometry pipeline and real animation tests to verify stability. Published extreme avatars show a wide range of possible outcomes. There is no basis to claim every extreme combination remains anatomical. [Beta examples](https://kotaku.com/street-fighter-6-beta-character-creator-funny-strange-1849632031)
