#!/usr/bin/env python3
"""
Clean-room offline extractor for CharacterDojo's CC0 MPFB2/MakeHuman anatomical pack.

Reads ONLY CC0 1.0 asset files from DojoReferences/mpfb2/src/mpfb/data/
(NO MPFB2 GPLv3 source code is imported or copied).

Outputs:
  CharacterDojo/public/anatomy/mpfb_anatomy.bin.gz  (single compact gzipped binary pack)
  CharacterDojo/src/engine/anatomy/data/mpfb_anatomy.manifest.ts (typed metadata constants)

Binary layout (little-endian, inside gzip stream):
  Header:
    magic:      4 bytes  b"CDMP"
    version:    u32      1
    numBodyV:   u32      13380 (unique anatomical body positions)
    numBodyUV:  u32      unique (pos, uv) render vertices for body
    numBodyQ:   u32      13378 (quad faces)
    numSubMeshes: u32    interior/helper submeshes (teeth, tongue, lashes, eyes)
    numBones:   u32      53 (game_engine skeleton)
    numMorphs:  u32      curated morph targets
    scale:      f32      0.1 (MPFB2 decimeters -> Three.js meters)
    baseMinY:   f32      min Y in meters (for grounding body to y=0)
    quantPos:   f32      position quantization scale
    quantDelta: f32      morph delta quantization scale

  1. Body positions:        f32[numBodyV * 3]   (meters, Y-up, +Z-forward)
  2. Body render verts:
       posIndex:            u16[numBodyUV]      (index into 0..numBodyV-1 -> welds UV seams!)
       uvs:                 u16[numBodyUV * 2]  (normalized 0..65535)
  3. Body quads (render v): u16[numBodyQ * 4]
  4. Body quads (weld v):   u16[numBodyQ * 4]   (for Catmull-Clark & smooth normals!)
  5. Body vertex weights:   per bodyV (0..numBodyV-1):
       boneIndices:         u8[numBodyV * 4]
       boneWeights:         u8[numBodyV * 4]    (normalized sum ~= 255)
  6. Sub-meshes (eyes, lashes, teeth, tongue):
       For each submesh:
         nameLen: u16, name: utf8
         numV: u32, numQ: u32, numT: u32
         posIndex: u16[numV]   (wait: global source index? No, local positions f32[numV*3] + srcIdx u16[numV] so morphs deform submeshes too!)
         uvs:      u16[numV*2]
         quads:    u16[numQ*4]
         tris:     u16[numT*3]
         weights:  u8[numV*4] boneIdx + u8[numV*4] boneW
  7. Skeleton (53 bones in topological parent-first order):
       For each bone:
         nameLen: u16, name: utf8
         parentIdx: i16 (-1 for root)
         restHead: f32[3]   (meters, Y-up, +Z-forward, computed from base.obj strategy)
         headSrcCount: u16
         headSrcIdx: u16[headSrcCount]  (base.obj vertex indices whose mean drives bone head!)
  8. Morph targets:
       For each morph:
         nameLen: u16, name: utf8
         categoryLen: u16, category: utf8
         deltaScale: f32    (per-morph quantization max-abs in meters -> crisp precision!)
         numBodyDeltas: u32
         bodyIdx: u16[numBodyDeltas]
         bodyDelta: i16[numBodyDeltas * 3]
         numBoneDeltas: u16
         boneIdx: u8[numBoneDeltas]
         boneDelta: f32[numBoneDeltas * 3]  (exact bone head shift in meters!)
         numSubDeltas: u32
         subIdx: u16[numSubDeltas]   (index into packed extra morphable vertices: eyes, lashes, teeth, tongue)
         subDelta: i16[numSubDeltas * 3]
  9. Extra morphable vertex map:
       numExtraV: u32
       extraSrcIdx: u32[numExtraV]  (sorted unique base.obj vertex indices used by submeshes)
       (each submesh stores extraIdx u16[numV] mapping into 0..numExtraV-1)
"""

from __future__ import annotations

import gzip
import json
import os
import struct
import sys
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
CHAR_DOJO = SCRIPT_DIR.parent
SUITE_ROOT = CHAR_DOJO.parent
MPFB_DATA = SUITE_ROOT / "DojoReferences" / "mpfb2" / "src" / "mpfb" / "data"
OUT_BIN = CHAR_DOJO / "public" / "anatomy" / "mpfb_anatomy.cdmp"
OUT_MANIFEST = CHAR_DOJO / "src" / "engine" / "anatomy" / "data" / "mpfb_anatomy.manifest.ts"

SCALE = 0.1  # MPFB2 decimeters -> Three.js meters
BODY_VERT_COUNT = 13380

SUBMESH_GROUPS = [
    ("eye_l", ["helper-l-eye"]),
    ("eye_r", ["helper-r-eye"]),
    ("eyelash_l", ["helper-l-eyelashes-1", "helper-l-eyelashes-2"]),
    ("eyelash_r", ["helper-r-eyelashes-1", "helper-r-eyelashes-2"]),
    ("teeth_upper", ["helper-upper-teeth"]),
    ("teeth_lower", ["helper-lower-teeth"]),
    ("tongue", ["helper-tongue"]),
]

# Curated morph targets: (id, category, [relative paths inside mpfb2/data/targets, optional scale])
# Lists with multiple paths average their deltas (e.g. bilateral symmetric face/limb controls).
MORPH_SPECS: List[Tuple[str, str, List[str]]] = [
    # --- Macro identity & proportions ---
    ("female_cau", "macro", ["macrodetails/caucasian-female-young.target.gz"]),
    ("female_asi", "macro", ["macrodetails/asian-female-young.target.gz"]),
    ("female_afr", "macro", ["macrodetails/african-female-young.target.gz"]),
    ("male_cau", "macro", ["macrodetails/caucasian-male-young.target.gz"]),
    ("ideal_proportions", "macro", ["macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions.target.gz"]),
    ("height_max", "macro", ["macrodetails/height/female-young-averagemuscle-averageweight-maxheight.target.gz"]),
    ("height_min", "macro", ["macrodetails/height/female-young-averagemuscle-averageweight-minheight.target.gz"]),
    ("weight_min", "macro", ["macrodetails/universal-female-young-averagemuscle-minweight.target.gz"]),
    ("weight_max", "macro", ["macrodetails/universal-female-young-averagemuscle-maxweight.target.gz"]),
    ("muscle_min", "macro", ["macrodetails/universal-female-young-minmuscle-averageweight.target.gz"]),
    ("muscle_max", "macro", ["macrodetails/universal-female-young-maxmuscle-averageweight.target.gz"]),

    # --- Torso, Bust, Waist, Hips ---
    ("bust_cup_incr", "torso", ["breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness.target.gz"]),
    ("bust_cup_decr", "torso", ["breast/female-young-averagemuscle-averageweight-mincup-averagefirmness.target.gz"]),
    ("bust_firm_incr", "torso", ["breast/female-young-averagemuscle-averageweight-averagecup-maxfirmness.target.gz"]),
    ("bust_up", "torso", ["breast/breast-trans-up.target.gz"]),
    ("bust_dist_decr", "torso", ["breast/breast-dist-decr.target.gz"]),
    ("bust_point_incr", "torso", ["breast/breast-point-incr.target.gz"]),
    ("underbust_decr", "torso", ["torso/measure-underbust-circ-decr.target.gz"]),
    ("waist_decr", "torso", ["torso/measure-waist-circ-decr.target.gz"]),
    ("waist_incr", "torso", ["torso/measure-waist-circ-incr.target.gz"]),
    ("hips_incr", "torso", ["torso/measure-hips-circ-incr.target.gz"]),
    ("hips_decr", "torso", ["torso/measure-hips-circ-decr.target.gz"]),
    ("hip_width_incr", "torso", ["hip/hip-scale-horiz-incr.target.gz"]),
    ("hip_depth_incr", "torso", ["hip/hip-scale-depth-incr.target.gz"]),
    ("hip_waist_up", "torso", ["hip/hip-waist-up.target.gz"]),
    ("hip_waist_down", "torso", ["hip/hip-waist-down.target.gz"]),
    ("buttocks_incr", "torso", ["buttocks/buttocks-volume-incr.target.gz"]),
    ("buttocks_decr", "torso", ["buttocks/buttocks-volume-decr.target.gz"]),
    ("shoulder_decr", "torso", ["torso/measure-shoulder-dist-decr.target.gz"]),
    ("shoulder_incr", "torso", ["torso/measure-shoulder-dist-incr.target.gz"]),
    ("vshape_incr", "torso", ["torso/torso-vshape-incr.target.gz"]),
    ("stomach_tone", "torso", ["stomach/stomach-tone-incr.target.gz"]),
    ("pelvis_tone", "torso", ["pelvis/pelvis-tone-incr.target.gz"]),
    ("torso_height_decr", "torso", ["torso/measure-napetowaist-dist-decr.target.gz"]),
    ("torso_height_incr", "torso", ["torso/measure-napetowaist-dist-incr.target.gz"]),
    ("neck_slim", "torso", ["neck/measure-neck-circ-decr.target.gz"]),
    ("neck_thick", "torso", ["neck/measure-neck-circ-incr.target.gz"]),
    ("neck_long", "torso", ["neck/measure-neck-height-incr.target.gz"]),

    # --- Limbs, Hands, Feet ---
    ("upperleg_long", "limbs", ["legs/upperlegs-height-incr.target.gz"]),
    ("lowerleg_long", "limbs", ["legs/lowerlegs-height-incr.target.gz"]),
    ("thigh_incr", "limbs", ["legs/measure-thigh-circ-incr.target.gz"]),
    ("thigh_decr", "limbs", ["legs/measure-thigh-circ-decr.target.gz"]),
    ("calf_incr", "limbs", ["legs/measure-calf-circ-incr.target.gz"]),
    ("calf_decr", "limbs", ["legs/measure-calf-circ-decr.target.gz"]),
    ("knee_slim", "limbs", ["legs/measure-knee-circ-decr.target.gz"]),
    ("ankle_slim", "limbs", ["feet/measure-ankle-circ-decr.target.gz"]),
    ("upperarm_long", "limbs", ["arms/measure-upperarm-length-incr.target.gz"]),
    ("lowerarm_long", "limbs", ["arms/measure-lowerarm-length-incr.target.gz"]),
    ("upperarm_slim", "limbs", ["arms/measure-upperarm-circ-decr.target.gz"]),
    ("upperarm_thick", "limbs", ["arms/measure-upperarm-circ-incr.target.gz"]),
    ("lowerarm_slim", "limbs", ["arms/r-lowerarm-fat-decr.target.gz", "arms/l-lowerarm-fat-decr.target.gz"]),
    ("wrist_slim", "limbs", ["hands/measure-wrist-circ-decr.target.gz"]),
    ("fingers_long", "limbs", ["hands/l-hand-fingers-length-incr.target.gz", "hands/r-hand-fingers-length-incr.target.gz"]),
    ("hand_slim", "limbs", ["hands/l-hand-scale-decr.target.gz", "hands/r-hand-scale-decr.target.gz"]),
    ("foot_small", "limbs", ["feet/l-foot-scale-decr.target.gz", "feet/r-foot-scale-decr.target.gz"]),

    # --- Head, Cheek, Chin, Jaw ---
    ("head_inv_tri", "face", ["head/head-invertedtriangular.target.gz"]),
    ("head_diamond", "face", ["head/head-diamond.target.gz"]),
    ("head_oval", "face", ["head/head-oval.target.gz"]),
    ("head_round", "face", ["head/head-round.target.gz"]),
    ("head_square", "face", ["head/head-square.target.gz"]),
    ("head_width_decr", "face", ["head/head-scale-horiz-decr.target.gz"]),
    ("head_width_incr", "face", ["head/head-scale-horiz-incr.target.gz"]),
    ("head_height_decr", "face", ["head/head-scale-vert-decr.target.gz"]),
    ("head_height_incr", "face", ["head/head-scale-vert-incr.target.gz"]),
    ("head_depth_decr", "face", ["head/head-scale-depth-decr.target.gz"]),
    ("head_age_decr", "face", ["head/head-age-decr.target.gz"]),
    ("cheek_bones_incr", "face", ["cheek/l-cheek-bones-incr.target.gz", "cheek/r-cheek-bones-incr.target.gz"]),
    ("cheek_bones_decr", "face", ["cheek/l-cheek-bones-decr.target.gz", "cheek/r-cheek-bones-decr.target.gz"]),
    ("cheek_vol_decr", "face", ["cheek/l-cheek-volume-decr.target.gz", "cheek/r-cheek-volume-decr.target.gz"]),
    ("cheek_vol_incr", "face", ["cheek/l-cheek-volume-incr.target.gz", "cheek/r-cheek-volume-incr.target.gz"]),
    ("cheek_inner_decr", "face", ["cheek/l-cheek-inner-decr.target.gz", "cheek/r-cheek-inner-decr.target.gz"]),
    ("chin_height_decr", "face", ["chin/chin-height-decr.target.gz"]),
    ("chin_width_decr", "face", ["chin/chin-width-decr.target.gz"]),
    ("chin_width_incr", "face", ["chin/chin-width-incr.target.gz"]),
    ("chin_prominent_incr", "face", ["chin/chin-prominent-incr.target.gz"]),
    ("chin_triangle", "face", ["chin/chin-triangle.target.gz"]),
    ("chin_jaw_drop_decr", "face", ["chin/chin-jaw-drop-decr.target.gz"]),
    ("jaw_angle_in", "face", ["head/head-angle-in.target.gz"]),
    ("jaw_angle_out", "face", ["head/head-angle-out.target.gz"]),
    ("forehead_height_decr", "face", ["forehead/forehead-scale-vert-decr.target.gz"]),

    # --- Eyes & Eyebrows ---
    ("eye_scale_incr", "eyes", ["eyes/l-eye-scale-incr.target.gz", "eyes/r-eye-scale-incr.target.gz"]),
    ("eye_scale_decr", "eyes", ["eyes/l-eye-scale-decr.target.gz", "eyes/r-eye-scale-decr.target.gz"]),
    ("eye_height_decr", "eyes", [
        "eyes/l-eye-height1-decr.target.gz", "eyes/r-eye-height1-decr.target.gz",
        "eyes/l-eye-height2-decr.target.gz", "eyes/r-eye-height2-decr.target.gz",
        "eyes/l-eye-height3-decr.target.gz", "eyes/r-eye-height3-decr.target.gz",
    ]),
    ("eye_height_incr", "eyes", [
        "eyes/l-eye-height1-incr.target.gz", "eyes/r-eye-height1-incr.target.gz",
        "eyes/l-eye-height2-incr.target.gz", "eyes/r-eye-height2-incr.target.gz",
    ]),
    ("eye_outer_up", "eyes", ["eyes/l-eye-corner2-up.target.gz", "eyes/r-eye-corner2-up.target.gz"]),
    ("eye_inner_down", "eyes", ["eyes/l-eye-corner1-down.target.gz", "eyes/r-eye-corner1-down.target.gz"]),
    ("eye_spacing_incr", "eyes", ["eyes/l-eye-trans-out.target.gz", "eyes/r-eye-trans-out.target.gz"]),
    ("eye_spacing_decr", "eyes", ["eyes/l-eye-trans-in.target.gz", "eyes/r-eye-trans-in.target.gz"]),
    ("eye_eyefold_up", "eyes", ["eyes/l-eye-eyefold-angle-up.target.gz", "eyes/r-eye-eyefold-angle-up.target.gz"]),
    ("eyebrows_angle_up", "eyes", ["eyebrows/eyebrows-angle-up.target.gz"]),
    ("eyebrows_down", "eyes", ["eyebrows/eyebrows-trans-down.target.gz"]),
    ("eyebrows_up", "eyes", ["eyebrows/eyebrows-trans-up.target.gz"]),

    # --- Nose ---
    ("nose_depth_incr", "nose", ["nose/nose-scale-depth-incr.target.gz"]),
    ("nose_depth_decr", "nose", ["nose/nose-scale-depth-decr.target.gz"]),
    ("nose_width_decr", "nose", ["nose/nose-scale-horiz-decr.target.gz"]),
    ("nose_width_incr", "nose", ["nose/nose-scale-horiz-incr.target.gz"]),
    ("nose_vert_decr", "nose", ["nose/nose-scale-vert-decr.target.gz"]),
    ("nose_vert_incr", "nose", ["nose/nose-scale-vert-incr.target.gz"]),
    ("nose_point_up", "nose", ["nose/nose-point-up.target.gz"]),
    ("nose_point_slim", "nose", ["nose/nose-point-width-decr.target.gz"]),
    ("nose_nostrils_slim", "nose", ["nose/nose-nostrils-width-decr.target.gz"]),
    ("nose_curve_concave", "nose", ["nose/nose-curve-concave.target.gz"]),
    ("nose_greek", "nose", ["nose/nose-greek-incr.target.gz"]),

    # --- Mouth & Lips ---
    ("mouth_width_decr", "mouth", ["mouth/mouth-scale-horiz-decr.target.gz"]),
    ("mouth_width_incr", "mouth", ["mouth/mouth-scale-horiz-incr.target.gz"]),
    ("mouth_angles_up", "mouth", ["mouth/mouth-angles-up.target.gz"]),
    ("mouth_angles_down", "mouth", ["mouth/mouth-angles-down.target.gz"]),
    ("mouth_cupidsbow", "mouth", ["mouth/mouth-cupidsbow-incr.target.gz"]),
    ("upperlip_vol_incr", "mouth", ["mouth/mouth-upperlip-volume-incr.target.gz"]),
    ("upperlip_height_incr", "mouth", ["mouth/mouth-upperlip-height-incr.target.gz"]),
    ("lowerlip_vol_incr", "mouth", ["mouth/mouth-lowerlip-volume-incr.target.gz"]),
    ("lowerlip_height_incr", "mouth", ["mouth/mouth-lowerlip-height-incr.target.gz"]),
    ("mouth_up", "mouth", ["mouth/mouth-trans-up.target.gz"]),
    ("mouth_forward", "mouth", ["mouth/mouth-trans-forward.target.gz"]),

    # --- Live Facial Expressions ---
    ("expr_blink_l", "expression", ["expression/units/caucasian/eye-left-closure.target.gz"]),
    ("expr_blink_r", "expression", ["expression/units/caucasian/eye-right-closure.target.gz"]),
    ("expr_slit_l", "expression", ["expression/units/caucasian/eye-left-slit.target.gz"]),
    ("expr_slit_r", "expression", ["expression/units/caucasian/eye-right-slit.target.gz"]),
    ("expr_brow_down_l", "expression", ["expression/units/caucasian/eyebrows-left-down.target.gz"]),
    ("expr_brow_down_r", "expression", ["expression/units/caucasian/eyebrows-right-down.target.gz"]),
    ("expr_brow_ext_up_l", "expression", ["expression/units/caucasian/eyebrows-left-extern-up.target.gz"]),
    ("expr_brow_ext_up_r", "expression", ["expression/units/caucasian/eyebrows-right-extern-up.target.gz"]),
    ("expr_brow_in_up_l", "expression", ["expression/units/caucasian/eyebrows-left-inner-up.target.gz"]),
    ("expr_brow_in_up_r", "expression", ["expression/units/caucasian/eyebrows-right-inner-up.target.gz"]),
    ("expr_smile", "expression", ["expression/units/caucasian/mouth-corner-puller.target.gz"]),
    ("expr_mouth_open", "expression", ["expression/units/caucasian/mouth-open.target.gz"]),
    ("expr_mouth_pursing", "expression", ["expression/units/caucasian/mouth-pursing.target.gz"]),
    ("expr_mouth_compression", "expression", ["expression/units/caucasian/mouth-compression.target.gz"]),
    ("expr_mouth_part", "expression", ["expression/units/caucasian/mouth-part-later.target.gz"]),
]


def load_obj(path: Path):
    verts: List[List[float]] = []
    uvs: List[List[float]] = []
    groups: Dict[str, List[Tuple[List[int], List[int]]]] = {}
    cur_g = ""
    with open(path, "r", encoding="utf-8") as fp:
        for line in fp:
            if line.startswith("v "):
                p = line.split()
                verts.append([float(p[1]), float(p[2]), float(p[3])])
            elif line.startswith("vt "):
                p = line.split()
                uvs.append([float(p[1]), float(p[2])])
            elif line.startswith("g "):
                parts = line.strip().split(None, 1)
                cur_g = parts[1] if len(parts) > 1 else ""
                groups.setdefault(cur_g, [])
            elif line.startswith("f "):
                toks = line.split()[1:]
                vi = [int(t.split("/")[0]) - 1 for t in toks]
                ti = [int(t.split("/")[1]) - 1 if "/" in t and t.split("/")[1] else 0 for t in toks]
                groups.setdefault(cur_g, []).append((vi, ti))
    return np.array(verts, dtype=np.float32), np.array(uvs, dtype=np.float32), groups


def load_target_deltas(rel_path: str) -> Dict[int, np.ndarray]:
    full = MPFB_DATA / "targets" / rel_path
    if not full.exists():
        # Try non-gz
        alt = Path(str(full).replace(".target.gz", ".target"))
        if alt.exists():
            full = alt
        else:
            print(f"  [WARN] Missing target: {rel_path}")
            return {}
    opener = gzip.open if full.suffix == ".gz" else open
    out: Dict[int, np.ndarray] = {}
    with opener(full, "rt", encoding="utf-8") as fp:
        for line in fp:
            s = line.strip()
            if not s or s.startswith("#"):
                continue
            parts = s.split()
            if len(parts) < 4:
                continue
            idx = int(parts[0])
            dx, dy, dz = float(parts[1]), float(parts[2]), float(parts[3])
            if dx != 0.0 or dy != 0.0 or dz != 0.0:
                out[idx] = np.array([dx, dy, dz], dtype=np.float32) * SCALE
    return out


def expand_ranges(ranges: List[List[int]]) -> List[int]:
    out: List[int] = []
    for a, b in ranges:
        out.extend(range(a, b + 1))
    return out


def pack_str(buf: bytearray, s: str) -> None:
    b = s.encode("utf-8")
    buf += struct.pack("<H", len(b))
    buf += b


def portrait_targets(groups, weights):
    """Taper the CC0 head-only targets to zero at the game's original neck cut."""
    head = {i for i, weight in weights["head"] if weight > .5 and i < BODY_VERT_COUNT}
    gain = np.zeros(BODY_VERT_COUNT, dtype=np.float32)
    gain[list(head)] = 1
    faces = np.array([verts for verts, _ in groups["body"]])
    for _ in range(6):
        next_gain = gain.copy()
        for col in faces.T:
            np.minimum.at(next_gain, col, gain[faces].min(axis=1) + 1/7)
        gain = next_gain
    gain = gain**2 * (3 - 2 * gain)
    helpers = {i for name, names in SUBMESH_GROUPS for group in names
               for verts, _ in groups[group] for i in verts}
    def tapered(deltas):
        return {i: v * (gain[i] if i in head else 1)
                for i, v in deltas.items() if i in head or i in helpers}

    # Shared shaping from the portrait study. Keep body identity and expression separate.
    shaping = {
        "nose/nose-scale-depth-decr": .42, "nose/nose-scale-horiz-decr": .28,
        "nose/nose-scale-vert-decr": .23, "chin/chin-width-decr": .48,
        "chin/chin-triangle": .28, "head/head-invertedtriangular": .16,
        "mouth/mouth-angles-up": .24, "mouth/mouth-scale-horiz-decr": .12,
        "mouth/mouth-lowerlip-volume-incr": .16,
    }
    for side in ("l", "r"):
        for shape, amount in [("scale-incr", .31), ("height1-incr", .14),
                              ("height2-incr", .16), ("height3-incr", .13), ("corner1-up", .13)]:
            shaping[f"eyes/{side}-eye-{shape}"] = amount
    base = {}
    for name, amount in shaping.items():
        deltas = load_target_deltas(name + ".target.gz")
        if not deltas:
            raise ValueError(name)
        for i, vec in deltas.items():
            base[i] = base.get(i, 0) + vec * amount
    result = {"portrait_base": tapered(base)}
    for key, file in [("portrait_anime", "anime_stylized_enhanced"),
                      ("portrait_toon", "toon_eyes_and_slim_body")]:
        path = SCRIPT_DIR / "portrait-targets" / f"spamrakuen_{file}_head_only.target.gz"
        result[key] = tapered(load_target_deltas(str(path)))
    return result


def main() -> None:
    print(f"Loading MPFB2 CC0 base.obj from {MPFB_DATA}...")
    V_raw, UV_raw, groups = load_obj(MPFB_DATA / "3dobjs" / "base.obj")
    vg = json.loads((MPFB_DATA / "mesh_metadata" / "basemesh_vertex_groups.json").read_text(encoding="utf-8"))
    rig_json = json.loads((MPFB_DATA / "rigs" / "standard" / "rig.game_engine.json").read_text(encoding="utf-8"))
    weights_json = json.loads((MPFB_DATA / "rigs" / "standard" / "weights.game_engine.json").read_text(encoding="utf-8"))["weights"]

    # Ground feet to y=0 in meters
    body_raw = V_raw[:BODY_VERT_COUNT] * SCALE
    min_y = float(body_raw[:, 1].min())
    V_m = V_raw * SCALE
    V_m[:, 1] -= min_y
    body_pos = V_m[:BODY_VERT_COUNT].astype(np.float32)
    print(f"  Body: {BODY_VERT_COUNT} verts, height={(body_pos[:,1].max() - body_pos[:,1].min()):.4f}m, min_y={min_y:.4f}m")

    # Build topological bone order (parents before children)
    bone_names_sorted: List[str] = []
    remaining = set(rig_json.keys())
    while remaining:
        progressed = False
        for name in sorted(list(remaining)):
            par = rig_json[name]["parent"]
            if not par or par in bone_names_sorted:
                bone_names_sorted.append(name)
                remaining.remove(name)
                progressed = True
        if not progressed:
            raise RuntimeError(f"Cycle in rig hierarchy: {remaining}")
    bone_to_idx = {n: i for i, n in enumerate(bone_names_sorted)}
    print(f"  Rig: {len(bone_names_sorted)} bones in topological order")

    # Map each bone's head source vertices from base.obj
    bone_src_indices: List[List[int]] = []
    bone_rest_heads: List[np.ndarray] = []
    for name in bone_names_sorted:
        hd = rig_json[name]["head"]
        strategy = hd.get("strategy", "")
        idxs: List[int] = []
        if strategy == "CUBE":
            cn = hd.get("cube_name", "")
            if cn in vg:
                idxs = expand_ranges(vg[cn])
        elif strategy in ("MEAN", "VERTEX", "MIN", "MAX"):
            idxs = [int(i) for i in hd.get("vertex_indices", [])]
        if not idxs:
            # Fallback: convert rig default_position Blender Z-up -> Three.js Y-up
            dp = hd["default_position"]
            # Rig Z-up [x, y, z] -> Three.js Y-up [x, z - min_y, -y]
            pos = np.array([dp[0], dp[2] - min_y, -dp[1]], dtype=np.float32)
            bone_src_indices.append([])
            bone_rest_heads.append(pos)
        else:
            pos = V_m[idxs].mean(axis=0).astype(np.float32)
            if name == "Root":
                pos = np.array([0.0, 0.0, 0.0], dtype=np.float32)
            bone_src_indices.append(idxs)
            bone_rest_heads.append(pos)

    # Build normalized top-4 skin weights for ALL 19158 base.obj vertices
    per_vert_w: List[List[Tuple[int, float]]] = [[] for _ in range(len(V_raw))]
    for bname, entries in weights_json.items():
        if bname not in bone_to_idx:
            continue
        bi = bone_to_idx[bname]
        for vi, w in entries:
            if w > 0.0001 and 0 <= vi < len(V_raw):
                per_vert_w[vi].append((bi, float(w)))

    def encode_weights(src_indices: List[int]) -> Tuple[np.ndarray, np.ndarray]:
        n = len(src_indices)
        b_idx = np.zeros((n, 4), dtype=np.uint8)
        b_w = np.zeros((n, 4), dtype=np.uint8)
        for i, vi in enumerate(src_indices):
            ws = sorted(per_vert_w[vi], key=lambda x: -x[1])[:4]
            if not ws:
                b_idx[i, 0] = bone_to_idx.get("pelvis", 0)
                b_w[i, 0] = 255
                continue
            s = sum(w for _, w in ws)
            ints = [int(round(w / s * 255.0)) for _, w in ws]
            diff = 255 - sum(ints)
            ints[0] = max(0, min(255, ints[0] + diff))
            for k, (bi, _) in enumerate(ws):
                b_idx[i, k] = bi
                b_w[i, k] = ints[k]
        return b_idx, b_w

    body_bidx, body_bw = encode_weights(list(range(BODY_VERT_COUNT)))

    # Build body render vertices (unique (posIdx, uvIdx)) and quads
    uv_pair_map: Dict[Tuple[int, int], int] = {}
    render_pos_idx: List[int] = []
    render_uvs: List[List[float]] = []
    body_quads_render: List[List[int]] = []
    body_quads_weld: List[List[int]] = []

    for vi_list, ti_list in groups["body"]:
        if len(vi_list) != 4:
            continue
        r_face = []
        for vi, ti in zip(vi_list, ti_list):
            key = (vi, ti)
            if key not in uv_pair_map:
                uv_pair_map[key] = len(render_pos_idx)
                render_pos_idx.append(vi)
                uv = UV_raw[ti] if 0 <= ti < len(UV_raw) else np.array([0.0, 0.0], dtype=np.float32)
                render_uvs.append([float(uv[0]), float(uv[1])])
            r_face.append(uv_pair_map[key])
        body_quads_render.append(r_face)
        body_quads_weld.append(vi_list)

    render_pos_idx_arr = np.array(render_pos_idx, dtype=np.uint16)
    render_uv_arr = np.clip(np.round(np.array(render_uvs, dtype=np.float32) * 65535.0), 0, 65535).astype(np.uint16)
    body_quads_render_arr = np.array(body_quads_render, dtype=np.uint16)
    body_quads_weld_arr = np.array(body_quads_weld, dtype=np.uint16)
    print(f"  Body render verts: {len(render_pos_idx_arr)}, quads: {len(body_quads_render_arr)}")

    # Build submeshes (eyes, lashes, teeth, tongue) & collect unique extra source vertex indices
    extra_src_set = set()
    raw_submeshes = []
    for sm_name, g_names in SUBMESH_GROUPS:
        faces = []
        for gn in g_names:
            faces.extend(groups.get(gn, []))
        local_map: Dict[Tuple[int, int], int] = {}
        sm_src_idx: List[int] = []
        sm_uvs: List[List[float]] = []
        sm_quads: List[List[int]] = []
        sm_tris: List[List[int]] = []
        for vi_list, ti_list in faces:
            rf = []
            for vi, ti in zip(vi_list, ti_list):
                key = (vi, ti)
                if key not in local_map:
                    local_map[key] = len(sm_src_idx)
                    sm_src_idx.append(vi)
                    extra_src_set.add(vi)
                    uv = UV_raw[ti] if 0 <= ti < len(UV_raw) else np.array([0.0, 0.0], dtype=np.float32)
                    sm_uvs.append([float(uv[0]), float(uv[1])])
                rf.append(local_map[key])
            if len(rf) == 4:
                sm_quads.append(rf)
            elif len(rf) == 3:
                sm_tris.append(rf)
        raw_submeshes.append((sm_name, sm_src_idx, sm_uvs, sm_quads, sm_tris))

    extra_src_list = sorted(extra_src_set)
    extra_src_to_idx = {vi: i for i, vi in enumerate(extra_src_list)}
    print(f"  Submeshes: {len(raw_submeshes)}, extra morphable verts: {len(extra_src_list)}")

    # Load and pack morph targets
    packed_morphs = []
    portraits = portrait_targets(groups, weights_json)
    for m_id, m_cat, rel_paths in MORPH_SPECS + [(key, "portrait", []) for key in portraits]:
        accum: Dict[int, np.ndarray] = {}
        valid_paths = 0
        for rp in rel_paths:
            d = load_target_deltas(rp)
            if d:
                valid_paths += 1
                for vi, vec in d.items():
                    if vi in accum:
                        accum[vi] = accum[vi] + vec
                    else:
                        accum[vi] = vec.copy()
        if m_id in portraits:
            accum = portraits[m_id]
        if not accum:
            print(f"  [SKIP] Empty morph: {m_id}")
            continue
        # For paired bilateral targets (e.g. l-eye + r-eye), MPFB targets are disjoint so sum = full symmetric effect.
        # Only average if the same vertex appeared multiple times AND count > 1 (not the case for eye/hand/foot L+R).

        body_idxs = []
        body_vecs = []
        extra_idxs = []
        extra_vecs = []
        max_abs = 1e-6
        for vi, vec in sorted(accum.items()):
            ma = float(np.max(np.abs(vec)))
            if ma < 0.00015:  # skip sub-0.15mm noise
                continue
            if vi < BODY_VERT_COUNT:
                body_idxs.append(vi)
                body_vecs.append(vec)
                if ma > max_abs:
                    max_abs = ma
            elif vi in extra_src_to_idx:
                extra_idxs.append(extra_src_to_idx[vi])
                extra_vecs.append(vec)
                if ma > max_abs:
                    max_abs = ma

        # Compute exact bone head deltas from bone_src_indices
        bone_d_idx = []
        bone_d_vec = []
        for bi, sidxs in enumerate(bone_src_indices):
            if not sidxs or bone_names_sorted[bi] == "Root":
                continue
            acc_b = np.zeros(3, dtype=np.float32)
            any_nz = False
            for vi in sidxs:
                v = accum.get(vi)
                if v is not None:
                    acc_b += v
                    any_nz = True
            if any_nz:
                mean_d = acc_b / float(len(sidxs))
                if float(np.linalg.norm(mean_d)) > 0.0001:
                    bone_d_idx.append(bi)
                    bone_d_vec.append(mean_d)

        if not body_idxs and not extra_idxs:
            print(f"  [SKIP] Zero-after-threshold morph: {m_id}")
            continue

        body_vec_arr = np.array(body_vecs, dtype=np.float32) if body_vecs else np.zeros((0, 3), dtype=np.float32)
        extra_vec_arr = np.array(extra_vecs, dtype=np.float32) if extra_vecs else np.zeros((0, 3), dtype=np.float32)
        body_q = np.clip(np.round(body_vec_arr / max_abs * 32767.0), -32767, 32767).astype(np.int16)
        extra_q = np.clip(np.round(extra_vec_arr / max_abs * 32767.0), -32767, 32767).astype(np.int16)
        packed_morphs.append((
            m_id, m_cat, float(max_abs),
            np.array(body_idxs, dtype=np.uint16), body_q,
            np.array(bone_d_idx, dtype=np.uint8),
            np.array(bone_d_vec, dtype=np.float32) if bone_d_vec else np.zeros((0, 3), dtype=np.float32),
            np.array(extra_idxs, dtype=np.uint16), extra_q,
        ))

    print(f"  Packed {len(packed_morphs)} morph targets")

    # Serialize binary pack
    buf = bytearray()
    buf += b"CDMP"
    buf += struct.pack(
        "<IIIIIIIfff",
        1,  # version
        BODY_VERT_COUNT,
        len(render_pos_idx_arr),
        len(body_quads_render_arr),
        len(raw_submeshes),
        len(bone_names_sorted),
        len(packed_morphs),
        SCALE,
        min_y,
        float(len(extra_src_list)),
    )

    # 1. Body base positions
    buf += body_pos.tobytes()
    # 2. Body render verts
    buf += render_pos_idx_arr.tobytes()
    buf += render_uv_arr.tobytes()
    # 3. Body quads (render)
    buf += body_quads_render_arr.tobytes()
    # 4. Body quads (weld)
    buf += body_quads_weld_arr.tobytes()
    # 5. Body skin weights
    buf += body_bidx.tobytes()
    buf += body_bw.tobytes()

    # 6. Extra morphable vertex base mapping
    buf += struct.pack("<I", len(extra_src_list))
    buf += np.array(extra_src_list, dtype=np.uint32).tobytes()

    # 7. Submeshes
    for sm_name, sm_src_idx, sm_uvs, sm_quads, sm_tris in raw_submeshes:
        pack_str(buf, sm_name)
        buf += struct.pack("<III", len(sm_src_idx), len(sm_quads), len(sm_tris))
        sm_pos = V_m[sm_src_idx].astype(np.float32)
        sm_extra = np.array([extra_src_to_idx[vi] for vi in sm_src_idx], dtype=np.uint16)
        sm_uv_arr = np.clip(np.round(np.array(sm_uvs, dtype=np.float32) * 65535.0), 0, 65535).astype(np.uint16)
        sm_bidx, sm_bw = encode_weights(sm_src_idx)
        buf += sm_pos.tobytes()
        buf += sm_extra.tobytes()
        buf += sm_uv_arr.tobytes()
        if sm_quads:
            buf += np.array(sm_quads, dtype=np.uint16).tobytes()
        if sm_tris:
            buf += np.array(sm_tris, dtype=np.uint16).tobytes()
        buf += sm_bidx.tobytes()
        buf += sm_bw.tobytes()

    # 8. Skeleton
    for bi, bname in enumerate(bone_names_sorted):
        pack_str(buf, bname)
        par_name = rig_json[bname]["parent"]
        par_idx = bone_to_idx[par_name] if par_name else -1
        buf += struct.pack("<h", par_idx)
        buf += bone_rest_heads[bi].astype(np.float32).tobytes()

    # 9. Morphs
    for m_id, m_cat, delta_scale, b_idx, b_q, bn_idx, bn_vec, e_idx, e_q in packed_morphs:
        pack_str(buf, m_id)
        pack_str(buf, m_cat)
        buf += struct.pack("<fI", delta_scale, len(b_idx))
        if len(b_idx):
            buf += b_idx.tobytes()
            buf += b_q.tobytes()
        buf += struct.pack("<H", len(bn_idx))
        if len(bn_idx):
            buf += bn_idx.tobytes()
            buf += bn_vec.tobytes()
        buf += struct.pack("<I", len(e_idx))
        if len(e_idx):
            buf += e_idx.tobytes()
            buf += e_q.tobytes()

    OUT_BIN.parent.mkdir(parents=True, exist_ok=True)
    OUT_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    compressed = gzip.compress(bytes(buf), compresslevel=9, mtime=0)
    OUT_BIN.write_bytes(compressed)

    raw_mb = len(buf) / (1024 * 1024)
    gz_mb = len(compressed) / (1024 * 1024)
    print(f"WROTE {OUT_BIN}")
    print(f"  Raw size:        {raw_mb:.2f} MB ({len(buf):,} bytes)")
    print(f"  Compressed size: {gz_mb:.2f} MB ({len(compressed):,} bytes)")

    # Write typed manifest
    morph_ids = [m[0] for m in packed_morphs]
    morph_cats = {m[0]: m[1] for m in packed_morphs}
    manifest_ts = f"""// Auto-generated by scripts/extract_mpfb_anatomy.py from CC0 1.0 MPFB2/MakeHuman assets.
// See docs/ANATOMY-PROVENANCE.md for licensing details.

export const MPFB_ANATOMY_VERSION = 1 as const;
export const MPFB_ANATOMY_RAW_BYTES = {len(buf)};
export const MPFB_ANATOMY_GZ_BYTES = {len(compressed)};
export const MPFB_BODY_VERT_COUNT = {BODY_VERT_COUNT};
export const MPFB_BODY_RENDER_VERT_COUNT = {len(render_pos_idx_arr)};
export const MPFB_BODY_QUAD_COUNT = {len(body_quads_render_arr)};
export const MPFB_BONE_NAMES = {json.dumps(bone_names_sorted, indent=2)} as const;
export type MpfbBoneName = (typeof MPFB_BONE_NAMES)[number];

export const MPFB_MORPH_IDS = {json.dumps(morph_ids, indent=2)} as const;
export type MpfbMorphId = (typeof MPFB_MORPH_IDS)[number];

export const MPFB_MORPH_CATEGORIES: Record<MpfbMorphId, string> = {json.dumps(morph_cats, indent=2)};
"""
    OUT_MANIFEST.write_text(manifest_ts, encoding="utf-8")
    print(f"WROTE {OUT_MANIFEST}")


if __name__ == "__main__":
    main()
