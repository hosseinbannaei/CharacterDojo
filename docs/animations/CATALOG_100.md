# Procedural Animation Catalog (136 Data-Verified Recipes)

> **Total analyzed & synthesized:** **136 procedural animations** distilled offline from open-source **CMU Graphics Lab Motion Capture Database** BVH files (`una-dinosauria/cmu-mocap`).
> **Zero BVH keyframes or premade clips are shipped** — every animation is stored as a compact **DCT-II cosine harmonic recipe** (`dc + Σ c_k cos(π k (u))`) and evaluated procedurally at runtime on any `CanonicalRig`.

## Quantitative Parity Summary (Data-Only Comparison vs Raw BVH)

| Metric | Value |
| --- | --- |
| Total procedural recipes | **136** |
| Mean Joint RMSE | **2.062°** (median 1.966°, p95 3.849°) |
| Mean Joint MAE | **1.154°** |
| Mean Pearson Correlation (`r`) | **0.9673** (84.6% ≥ 0.95, 27.9% ≥ 0.98, min 0.8342) |
| Mean Hips Vertical Bounce RMSE | **1.446 cm** |
| Mean Peak Angular Velocity Ratio | **0.385×** |

## Full Recipe Catalog

| # | ID | Category | Description | Dur (s) | FPS | K | Bones | RMSE (°) | MAE (°) | r | Hip RMSE (cm) | Peak Vel Ratio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `cmu_105_16_limp` | `locomotion_walk` | Limp | 3.60 | 120 | 22 | 14 | 1.25 | 0.92 | 0.9784 | 0.49 | 0.67 |
| 2 | `cmu_111_34_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 1.44 | 0.65 | 0.9509 | 0.22 | 0.30 |
| 3 | `cmu_111_35_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 1.71 | 0.75 | 0.9496 | 0.24 | 0.25 |
| 4 | `cmu_113_25_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 1.77 | 0.80 | 0.9376 | 0.22 | 0.28 |
| 5 | `cmu_114_13_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 2.17 | 0.96 | 0.9246 | 0.31 | 0.23 |
| 6 | `cmu_114_14_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 18 | 14 | 1.23 | 0.82 | 0.9800 | 0.29 | 0.41 |
| 7 | `cmu_114_15_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 18 | 14 | 1.20 | 0.84 | 0.9833 | 0.29 | 0.56 |
| 8 | `cmu_120_20_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 0.92 | 0.36 | 0.9402 | 0.11 | 0.27 |
| 9 | `cmu_133_21_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 1.49 | 0.67 | 0.9396 | 0.44 | 0.34 |
| 10 | `cmu_133_22_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 1.75 | 0.92 | 0.9630 | 0.62 | 0.36 |
| 11 | `cmu_133_23_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 1.87 | 0.98 | 0.9534 | 0.64 | 0.30 |
| 12 | `cmu_141_19_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 3.02 | 1.85 | 0.9515 | 0.62 | 0.37 |
| 13 | `cmu_141_25_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 3.18 | 2.12 | 0.9408 | 0.99 | 0.32 |
| 14 | `cmu_143_32_walk` | `locomotion_walk` | Walk | 3.60 | 120 | 28 | 14 | 2.26 | 1.34 | 0.9469 | 0.41 | 0.40 |
| 15 | `cmu_16_15_walk` | `locomotion_walk` | walk | 3.60 | 120 | 28 | 13 | 1.08 | 0.57 | 0.9627 | 0.30 | 0.34 |
| 16 | `cmu_16_16_walk` | `locomotion_walk` | walk | 3.60 | 120 | 28 | 14 | 1.09 | 0.58 | 0.9648 | 0.25 | 0.31 |
| 17 | `cmu_16_21_walk` | `locomotion_walk` | walk | 2.61 | 120 | 28 | 14 | 1.12 | 0.57 | 0.9730 | 0.21 | 0.32 |
| 18 | `cmu_16_22_walk` | `locomotion_walk` | walk | 2.57 | 120 | 28 | 14 | 1.16 | 0.59 | 0.9708 | 0.22 | 0.32 |
| 19 | `cmu_16_31_walk` | `locomotion_walk` | walk | 3.54 | 120 | 28 | 14 | 1.02 | 0.54 | 0.9670 | 0.24 | 0.34 |
| 20 | `cmu_16_32_walk` | `locomotion_walk` | walk | 3.60 | 120 | 28 | 14 | 1.06 | 0.54 | 0.9678 | 0.32 | 0.30 |
| 21 | `cmu_16_47_walk` | `locomotion_walk` | walk | 3.48 | 120 | 28 | 14 | 1.16 | 0.64 | 0.9700 | 0.30 | 0.34 |
| 22 | `cmu_16_58_walk` | `locomotion_walk` | walk | 2.86 | 120 | 28 | 14 | 1.10 | 0.54 | 0.9699 | 0.28 | 0.30 |
| 23 | `cmu_111_23_run` | `locomotion_run` | Run | 3.60 | 120 | 28 | 14 | 1.61 | 0.79 | 0.9727 | 0.69 | 0.36 |
| 24 | `cmu_111_24_run` | `locomotion_run` | Run | 3.60 | 120 | 28 | 14 | 1.85 | 0.92 | 0.9592 | 0.61 | 0.33 |
| 25 | `cmu_113_07_run` | `locomotion_run` | Run | 3.60 | 120 | 28 | 14 | 1.41 | 0.82 | 0.9707 | 1.54 | 0.42 |
| 26 | `cmu_127_03_run` | `locomotion_run` | Run | 2.77 | 120 | 28 | 14 | 1.90 | 0.95 | 0.9638 | 0.52 | 0.41 |
| 27 | `cmu_127_06_run` | `locomotion_run` | Run | 1.45 | 120 | 28 | 14 | 2.39 | 0.96 | 0.9556 | 0.19 | 0.25 |
| 28 | `cmu_127_07_run` | `locomotion_run` | Run | 1.22 | 120 | 28 | 14 | 2.46 | 0.98 | 0.9560 | 0.16 | 0.23 |
| 29 | `cmu_127_08_run` | `locomotion_run` | Run | 1.17 | 120 | 28 | 14 | 2.58 | 1.02 | 0.9605 | 0.16 | 0.23 |
| 30 | `cmu_139_10_run` | `locomotion_run` | Run | 3.60 | 120 | 28 | 14 | 3.04 | 2.13 | 0.9407 | 1.94 | 0.55 |
| 31 | `cmu_141_01_run` | `locomotion_run` | Run | 0.62 | 120 | 28 | 14 | 2.26 | 1.15 | 0.9658 | 0.42 | 0.39 |
| 32 | `cmu_141_02_run` | `locomotion_run` | Run | 0.94 | 120 | 28 | 14 | 2.38 | 1.16 | 0.9623 | 0.41 | 0.28 |
| 33 | `cmu_141_03_run` | `locomotion_run` | Run | 1.93 | 120 | 28 | 14 | 2.68 | 1.66 | 0.9666 | 1.45 | 0.40 |
| 34 | `cmu_141_34_run` | `locomotion_run` | Run | 2.62 | 120 | 28 | 14 | 3.11 | 2.06 | 0.9698 | 1.38 | 0.39 |
| 35 | `cmu_143_01_run` | `locomotion_run` | Run | 0.84 | 120 | 28 | 14 | 2.57 | 1.18 | 0.9615 | 0.35 | 0.26 |
| 36 | `cmu_143_42_run` | `locomotion_run` | Run | 3.60 | 120 | 28 | 14 | 3.54 | 2.34 | 0.9467 | 1.66 | 0.41 |
| 37 | `cmu_118_01_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 0.86 | 0.40 | 0.9786 | 1.37 | 0.53 |
| 38 | `cmu_118_02_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 1.47 | 0.78 | 0.9713 | 1.54 | 0.41 |
| 39 | `cmu_118_03_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 1.05 | 0.48 | 0.9748 | 1.40 | 0.35 |
| 40 | `cmu_118_04_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 1.02 | 0.46 | 0.9746 | 1.26 | 0.36 |
| 41 | `cmu_118_05_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 1.16 | 0.63 | 0.9771 | 1.25 | 0.49 |
| 42 | `cmu_118_06_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 0.94 | 0.43 | 0.9661 | 1.66 | 0.34 |
| 43 | `cmu_118_07_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 0.97 | 0.46 | 0.9525 | 0.98 | 0.35 |
| 44 | `cmu_118_08_jump` | `parkour_jump` | Jump | 3.60 | 120 | 28 | 14 | 1.01 | 0.50 | 0.9603 | 1.94 | 0.37 |
| 45 | `cmu_13_39_jump` | `parkour_jump` | jump | 2.93 | 120 | 28 | 14 | 1.23 | 0.64 | 0.9807 | 0.94 | 0.41 |
| 46 | `cmu_13_40_jump` | `parkour_jump` | jump | 2.67 | 120 | 28 | 14 | 1.02 | 0.53 | 0.9802 | 1.03 | 0.43 |
| 47 | `cmu_13_41_jump` | `parkour_jump` | jump | 3.08 | 120 | 18 | 14 | 1.92 | 1.20 | 0.9752 | 1.19 | 0.38 |
| 48 | `cmu_13_42_jump` | `parkour_jump` | jump | 3.34 | 120 | 28 | 14 | 1.23 | 0.67 | 0.9823 | 1.28 | 0.50 |
| 49 | `cmu_75_10_2_jump` | `parkour_jump` | 2 jump | 2.30 | 120 | 28 | 14 | 2.16 | 1.40 | 0.9631 | 5.29 | 0.43 |
| 50 | `cmu_75_11_2_jump` | `parkour_jump` | 2 jump | 1.48 | 120 | 22 | 14 | 1.80 | 1.18 | 0.9779 | 1.66 | 0.42 |
| 51 | `cmu_75_01_run_jump` | `parkour_jump` | run jump | 3.16 | 120 | 28 | 14 | 2.73 | 1.43 | 0.9418 | 3.73 | 0.40 |
| 52 | `cmu_75_02_run_jump` | `parkour_jump` | run jump | 2.00 | 120 | 28 | 14 | 1.82 | 1.08 | 0.9742 | 2.50 | 0.49 |
| 53 | `cmu_75_03_run_jump` | `parkour_jump` | run jump | 1.73 | 120 | 28 | 14 | 1.62 | 1.00 | 0.9827 | 1.76 | 0.47 |
| 54 | `cmu_75_06_180_jump` | `parkour_jump` | 180 jump | 3.60 | 120 | 28 | 14 | 1.94 | 1.08 | 0.9654 | 4.78 | 0.39 |
| 55 | `cmu_85_06_kickflip` | `acrobatics` | KickFlip | 3.60 | 120 | 28 | 14 | 2.01 | 1.01 | 0.9681 | 2.09 | 0.31 |
| 56 | `cmu_87_03_backflip` | `acrobatics` | Backflip | 2.07 | 120 | 28 | 14 | 5.23 | 2.91 | 0.9530 | 4.17 | 0.36 |
| 57 | `cmu_87_04_backflip` | `acrobatics` | backflip | 1.81 | 120 | 28 | 14 | 4.23 | 2.39 | 0.9633 | 4.90 | 0.41 |
| 58 | `cmu_88_01_backflip` | `acrobatics` | backflip | 1.69 | 120 | 28 | 14 | 3.26 | 1.69 | 0.9760 | 4.87 | 0.36 |
| 59 | `cmu_111_21_roll_over` | `acrobatics` | Roll over | 3.60 | 120 | 18 | 14 | 1.86 | 0.93 | 0.9768 | 1.50 | 0.29 |
| 60 | `cmu_49_06_cartwheel` | `acrobatics` | cartwheel | 3.60 | 120 | 28 | 14 | 2.06 | 1.06 | 0.9838 | 0.65 | 0.31 |
| 61 | `cmu_49_07_cartwheel` | `acrobatics` | cartwheel | 3.60 | 120 | 28 | 14 | 2.26 | 1.26 | 0.9779 | 1.19 | 0.34 |
| 62 | `cmu_85_01_jumptwist` | `acrobatics` | JumpTwist | 3.60 | 120 | 28 | 14 | 2.82 | 1.86 | 0.9846 | 2.59 | 0.58 |
| 63 | `cmu_85_02_jumptwist` | `acrobatics` | JumpTwist | 3.60 | 120 | 28 | 14 | 2.56 | 1.77 | 0.9866 | 2.33 | 0.70 |
| 64 | `cmu_88_07_cartwheel` | `acrobatics` | cartwheel | 1.31 | 120 | 28 | 14 | 2.29 | 1.11 | 0.9854 | 0.56 | 0.30 |
| 65 | `cmu_90_02_cartwheel` | `acrobatics` | cartwheel | 3.60 | 120 | 22 | 14 | 2.19 | 1.21 | 0.9823 | 0.81 | 0.37 |
| 66 | `cmu_90_03_cartwheel` | `acrobatics` | cartwheel | 3.60 | 120 | 28 | 14 | 2.25 | 1.18 | 0.9863 | 0.83 | 0.37 |
| 67 | `cmu_90_04_cartwheel` | `acrobatics` | cartwheel | 3.60 | 120 | 28 | 14 | 3.36 | 1.59 | 0.9684 | 1.02 | 0.34 |
| 68 | `cmu_90_08_side_flip` | `acrobatics` | side flip | 2.82 | 120 | 28 | 14 | 4.65 | 2.53 | 0.9231 | 5.34 | 0.38 |
| 69 | `cmu_141_06_jump_twist` | `acrobatics` | Jump Twist | 3.60 | 120 | 28 | 14 | 4.22 | 2.38 | 0.9228 | 4.80 | 0.31 |
| 70 | `cmu_144_01_cartwheels` | `acrobatics` | Cartwheels | 3.60 | 120 | 28 | 14 | 4.62 | 2.29 | 0.9593 | 1.13 | 0.37 |
| 71 | `cmu_63_01_swing` | `climb_crawl` | Swing | 3.60 | 120 | 14 | 14 | 1.71 | 1.15 | 0.9950 | 0.13 | 0.46 |
| 72 | `cmu_64_01_swing` | `climb_crawl` | Swing | 3.60 | 120 | 14 | 14 | 1.71 | 1.15 | 0.9950 | 0.13 | 0.46 |
| 73 | `cmu_64_02_swing` | `climb_crawl` | Swing | 3.60 | 120 | 14 | 14 | 1.83 | 1.23 | 0.9932 | 0.07 | 0.45 |
| 74 | `cmu_64_03_swing` | `climb_crawl` | Swing | 3.60 | 120 | 14 | 14 | 2.11 | 1.41 | 0.9906 | 0.08 | 0.38 |
| 75 | `cmu_64_04_swing` | `climb_crawl` | Swing | 3.44 | 120 | 22 | 14 | 2.18 | 1.05 | 0.9852 | 0.14 | 0.29 |
| 76 | `cmu_64_05_swing` | `climb_crawl` | Swing | 3.23 | 120 | 22 | 14 | 2.04 | 0.98 | 0.9888 | 0.08 | 0.29 |
| 77 | `cmu_64_06_swing` | `climb_crawl` | Swing | 3.60 | 120 | 14 | 14 | 1.84 | 1.30 | 0.9915 | 0.13 | 0.52 |
| 78 | `cmu_64_07_swing` | `climb_crawl` | Swing | 3.14 | 120 | 22 | 14 | 1.99 | 0.99 | 0.9898 | 0.11 | 0.30 |
| 79 | `cmu_64_08_swing` | `climb_crawl` | Swing | 3.04 | 120 | 22 | 14 | 1.99 | 0.96 | 0.9905 | 0.16 | 0.31 |
| 80 | `cmu_111_03_crawling` | `climb_crawl` | Crawling | 3.60 | 120 | 28 | 14 | 2.16 | 1.04 | 0.9792 | 3.85 | 0.33 |
| 81 | `cmu_133_01_walk_crawl` | `climb_crawl` | Walk Crawl | 3.60 | 120 | 18 | 14 | 1.60 | 1.21 | 0.9894 | 0.31 | 0.56 |
| 82 | `cmu_133_02_walk_crawl` | `climb_crawl` | Walk Crawl | 3.60 | 120 | 18 | 14 | 1.92 | 1.48 | 0.9808 | 6.35 | 0.49 |
| 83 | `cmu_13_33_climb_ladder` | `climb_crawl` | climb ladder | 3.60 | 120 | 28 | 14 | 1.66 | 0.69 | 0.9717 | 0.30 | 0.26 |
| 84 | `cmu_13_34_climb_ladder` | `climb_crawl` | climb ladder | 3.60 | 120 | 14 | 14 | 1.30 | 0.91 | 0.9814 | 3.07 | 0.35 |
| 85 | `cmu_74_03_kick` | `combat_melee` | kick | 3.31 | 120 | 28 | 14 | 2.34 | 1.12 | 0.9517 | 0.86 | 0.34 |
| 86 | `cmu_74_04_kick` | `combat_melee` | kick | 2.63 | 120 | 28 | 14 | 2.49 | 1.24 | 0.9556 | 1.78 | 0.37 |
| 87 | `cmu_74_05_kick` | `combat_melee` | kick | 2.70 | 120 | 28 | 14 | 2.53 | 1.18 | 0.9482 | 0.85 | 0.32 |
| 88 | `cmu_74_06_kick` | `combat_melee` | kick | 2.72 | 120 | 28 | 14 | 2.47 | 1.18 | 0.9402 | 1.09 | 0.32 |
| 89 | `cmu_15_13_boxing` | `combat_melee` | boxing | 3.60 | 120 | 22 | 14 | 1.18 | 0.86 | 0.9845 | 1.30 | 0.63 |
| 90 | `cmu_17_10_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 2.21 | 1.52 | 0.9668 | 2.84 | 0.53 |
| 91 | `cmu_79_08_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 2.83 | 1.72 | 0.9645 | 0.68 | 0.32 |
| 92 | `cmu_80_10_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 5.46 | 4.39 | 0.9059 | 0.41 | 0.41 |
| 93 | `cmu_13_17_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 2.63 | 1.77 | 0.9728 | 2.40 | 0.46 |
| 94 | `cmu_13_18_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 2.58 | 1.49 | 0.9690 | 1.88 | 0.30 |
| 95 | `cmu_14_01_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 2.06 | 1.29 | 0.9767 | 1.73 | 0.49 |
| 96 | `cmu_14_02_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 1.84 | 1.33 | 0.9889 | 3.15 | 0.58 |
| 97 | `cmu_14_03_boxing` | `combat_melee` | boxing | 3.60 | 120 | 28 | 14 | 2.42 | 1.61 | 0.9736 | 2.52 | 0.52 |
| 98 | `cmu_143_24_kicking` | `combat_melee` | Kicking | 3.60 | 120 | 28 | 14 | 2.46 | 1.41 | 0.9677 | 0.88 | 0.37 |
| 99 | `cmu_143_23_punching` | `combat_melee` | Punching | 3.60 | 120 | 28 | 14 | 3.79 | 2.44 | 0.9496 | 0.82 | 0.34 |
| 100 | `cmu_75_12_box_jump` | `combat_melee` | box jump | 3.60 | 120 | 28 | 14 | 4.02 | 2.60 | 0.9393 | 10.30 | 0.40 |
| 101 | `cmu_75_16_jump_kick` | `combat_melee` | jump kick | 2.87 | 120 | 28 | 14 | 3.26 | 1.91 | 0.9547 | 2.92 | 0.43 |
| 102 | `cmu_90_05_jump_kick` | `combat_melee` | jump kick | 3.60 | 120 | 28 | 14 | 2.29 | 1.47 | 0.9868 | 1.50 | 0.49 |
| 103 | `cmu_90_06_jump_kick` | `combat_melee` | jump kick | 3.60 | 120 | 28 | 14 | 2.15 | 1.21 | 0.9850 | 1.33 | 0.44 |
| 104 | `cmu_90_07_jump_kick` | `combat_melee` | jump kick | 3.60 | 120 | 28 | 14 | 2.10 | 1.35 | 0.9907 | 1.95 | 0.55 |
| 105 | `cmu_02_07_swordplay` | `combat_melee` | swordplay | 3.60 | 120 | 10 | 14 | 1.30 | 1.05 | 0.9920 | 0.09 | 0.67 |
| 106 | `cmu_02_08_swordplay` | `combat_melee` | swordplay | 3.60 | 120 | 10 | 14 | 1.82 | 1.38 | 0.9898 | 0.25 | 0.55 |
| 107 | `cmu_139_09_ducking` | `dodge_react` | Ducking | 3.60 | 120 | 28 | 14 | 2.15 | 1.05 | 0.9789 | 1.15 | 0.32 |
| 108 | `cmu_134_01_duck_under` | `dodge_react` | Duck Under | 2.98 | 120 | 18 | 14 | 1.70 | 0.83 | 0.9763 | 0.41 | 0.19 |
| 109 | `cmu_144_07_left_blocks` | `dodge_react` | Left_Blocks | 3.60 | 120 | 28 | 14 | 1.12 | 0.60 | 0.9819 | 0.17 | 0.39 |
| 110 | `cmu_90_18_rugpullfall` | `dodge_react` | RugPullFall | 3.29 | 120 | 28 | 14 | 1.64 | 0.81 | 0.9759 | 34.22 | 0.30 |
| 111 | `cmu_144_26_right_blocks` | `dodge_react` | Right_Blocks | 3.60 | 120 | 28 | 14 | 1.11 | 0.60 | 0.9795 | 0.20 | 0.39 |
| 112 | `cmu_85_15_90twistsfall` | `dodge_react` | 90TwistsFall | 3.60 | 120 | 28 | 14 | 2.20 | 1.65 | 0.9830 | 2.02 | 0.63 |
| 113 | `cmu_139_05_pulling_a_gun` | `dodge_react` | Pulling a Gun | 3.60 | 120 | 28 | 14 | 2.27 | 1.00 | 0.9081 | 0.09 | 0.26 |
| 114 | `cmu_80_19_pushing_broom` | `dodge_react` | pushing broom | 3.60 | 120 | 28 | 14 | 3.22 | 1.99 | 0.9856 | 0.09 | 0.41 |
| 115 | `cmu_80_21_pushing_swing` | `dodge_react` | pushing swing | 3.60 | 120 | 28 | 14 | 2.03 | 1.29 | 0.9949 | 0.10 | 0.46 |
| 116 | `cmu_134_06_push_turn_left` | `dodge_react` | Push Turn Left | 2.50 | 120 | 28 | 14 | 1.53 | 0.66 | 0.9707 | 0.27 | 0.31 |
| 117 | `cmu_134_07_push_turn_left` | `dodge_react` | Push Turn Left | 2.52 | 120 | 28 | 14 | 1.62 | 0.73 | 0.9779 | 0.22 | 0.32 |
| 118 | `cmu_144_08_left_blocks001` | `dodge_react` | Left_Blocks001 | 3.60 | 120 | 22 | 14 | 1.37 | 0.81 | 0.9800 | 0.13 | 0.39 |
| 119 | `cmu_111_02_bow` | `mafia_interaction` | Bow | 3.53 | 120 | 28 | 12 | 1.91 | 0.72 | 0.9457 | 0.02 | 0.24 |
| 120 | `cmu_113_02_bow` | `mafia_interaction` | Bow | 3.60 | 120 | 28 | 14 | 1.80 | 0.70 | 0.9637 | 0.03 | 0.26 |
| 121 | `cmu_111_37_wave` | `mafia_interaction` | Wave | 2.71 | 120 | 28 | 12 | 2.13 | 0.80 | 0.8342 | 0.01 | 0.21 |
| 122 | `cmu_113_27_wave` | `mafia_interaction` | Wave | 2.98 | 120 | 28 | 12 | 2.11 | 0.82 | 0.8518 | 0.01 | 0.24 |
| 123 | `cmu_113_24_throw` | `mafia_interaction` | Throw | 3.60 | 120 | 28 | 14 | 1.52 | 0.78 | 0.9773 | 0.18 | 0.35 |
| 124 | `cmu_76_10_turning` | `mafia_interaction` | turning | 3.60 | 120 | 10 | 14 | 0.49 | 0.38 | 0.9923 | 0.02 | 0.55 |
| 125 | `cmu_105_48_jumpturn` | `mafia_interaction` | JumpTurn | 3.60 | 120 | 28 | 14 | 1.82 | 0.89 | 0.9755 | 1.19 | 0.33 |
| 126 | `cmu_105_50_jumpturn` | `mafia_interaction` | JumpTurn | 3.60 | 120 | 28 | 14 | 2.05 | 0.95 | 0.9788 | 0.44 | 0.39 |
| 127 | `cmu_91_48_jumpturn` | `mafia_interaction` | JumpTurn | 3.60 | 120 | 28 | 14 | 1.82 | 0.89 | 0.9755 | 1.19 | 0.33 |
| 128 | `cmu_91_50_jumpturn` | `mafia_interaction` | JumpTurn | 3.60 | 120 | 28 | 14 | 2.05 | 0.95 | 0.9788 | 0.44 | 0.39 |
| 129 | `cmu_105_46_jump_turn` | `mafia_interaction` | Jump Turn | 2.69 | 120 | 28 | 14 | 1.85 | 0.90 | 0.9771 | 0.52 | 0.32 |
| 130 | `cmu_105_47_jump_turn` | `mafia_interaction` | Jump Turn | 3.60 | 120 | 28 | 14 | 2.28 | 1.23 | 0.9790 | 0.59 | 0.43 |
| 131 | `cmu_105_49_jump_turn` | `mafia_interaction` | Jump Turn | 3.60 | 120 | 28 | 14 | 2.31 | 1.27 | 0.9713 | 0.66 | 0.39 |
| 132 | `cmu_91_46_jump_turn` | `mafia_interaction` | Jump Turn | 2.69 | 120 | 28 | 14 | 1.85 | 0.90 | 0.9771 | 0.52 | 0.32 |
| 133 | `cmu_91_47_jump_turn` | `mafia_interaction` | Jump Turn | 3.60 | 120 | 28 | 14 | 2.28 | 1.23 | 0.9790 | 0.59 | 0.43 |
| 134 | `cmu_91_49_jump_turn` | `mafia_interaction` | Jump Turn | 3.60 | 120 | 28 | 14 | 2.31 | 1.27 | 0.9713 | 0.66 | 0.39 |
| 135 | `cmu_114_10_stretching` | `mafia_interaction` | Stretching | 3.60 | 120 | 14 | 14 | 0.64 | 0.47 | 0.9891 | 0.15 | 0.66 |
| 136 | `cmu_114_12_stretching` | `mafia_interaction` | Stretching | 3.60 | 120 | 28 | 14 | 1.31 | 0.50 | 0.9514 | 0.03 | 0.24 |
