# Soulcalibur VI · Creation study

[Face blueprint](BLUEPRINT.md) · [Roadmap](ROADMAP.md)

**Evidence.** Bandai Namco's Japanese Creation page illustrates regional body sizing, musculature, appearance layers and attachable accessories. The publisher's English overview confirms 16 races and use of created fighters in Libra of Soul and online. A creator walkthrough and independent guides establish face choice and regional body controls. The material reviewed does not disclose the shape/rig solver, and character availability can depend on the underlying race or mode. [Official Creation page](https://sc6.soularchive.jp/mode/creation.html) · [Bandai Namco English overview](https://en.bandainamcoent.eu/soulcalibur/news/become-the-hero-of-your-own-legend-soulcalibur-vis-second-story-mode-libra-of-soul) · [Creator walkthrough](https://www.youtube.com/watch?v=UNHFvi7B-Bo)

## Face inventory

- **Starting type.** A race/body choice provides the compatible set. Choose a pre-authored face style from that set where available. Published examples reproduce specific characters with a numbered face choice, followed by surface and costume edits.
- **Appearance.** Face paint with color, skin/eye/hair coloration, stickers and scars with transform controls. Community guides describe brow presentation choices. Extra parts can be positioned, scaled, rotated and colored, including attachments to the head.
- **Scope.** The reviewed workflow does not establish a continuous nose, orbital or mouth sculpt panel comparable to Elden Ring. Positioned accessories and face paint provide additional visual freedom. Those operations leave different evidence from deliberately moving skin vertices.

[Example recipe and numbered face](https://www.dualshockers.com/soulcalibur-vi-6-boosette-bowsette-guide-character-creation/) · [Custom creator guide](https://dashfight.com/news/soul-calibur-vi-custom-character-creation-guide-1556) · [Official decoration and attachable parts](https://sc6.soularchive.jp/mode/creation.html)

## Body inventory for future work

| Region | Sourced affordance |
| --- | --- |
| Whole figure | Race, height selection, build category and a separate muscle definition/amount setting. Exact categories can depend on the base. |
| Upper body | Regional thickness includes upper arms, pectorals/chest and stomach. Female bust adjustment is specifically documented. Waist is present in build recipes. |
| Lower body | Hips, thighs and calves have individual size adjustments in creation guides and recipes. |
| Extremities and accessories | Hands, feet, shoulder, back and neck appearance can be altered with gear/attachments. No independent finger, toe, wrist or ankle articulation slider was verified. Distinguish thickness, length and equipment placement in future audits. |

[Official regional body examples](https://sc6.soularchive.jp/mode/creation.html) · [Regional size and height guide](https://www.gamersdecide.com/articles/soul-calibur-vi-custom-characters) · [Example regional body recipe](https://www.youtube.com/watch?v=pUvDxiivANY)

## What CharacterDojo should adopt

Use **coherent original templates** as quick starting points. Organize appearance layers and attachments so a material change stays an appearance change. Keep geometry capability dependent on the actual topology and clearly show unavailable controls. Try several strong presets without changing shader, camera or hair to prove identity lives in the sculpt.

The observed modular authoring approach limits the number of independent face-shape choices. For CharacterDojo, presets are an accessible front door to continuous controls and an advanced vertex editor. Never transfer presets, textures or meshes from the game. The rig and compatibility strategy remain design choices for our own implementation.
