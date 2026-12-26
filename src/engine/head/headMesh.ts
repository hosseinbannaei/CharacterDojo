import * as THREE from 'three';
import {
  compileBodyTriangles,
  emitPoleFreeCap,
  inspectCompiledGeometry,
  type RawBodyTri,
  type TriMeta,
  type Vec3,
} from '../body/kernel';
import { animeHeroineHeadRecipe, type HeadControlId, type HeadRecipe } from './headRecipe';

export interface CompiledHeadResult {
  geometry: THREE.BufferGeometry;
  bounds: { min: Vec3; max: Vec3 };
  landmarks: {
    crown: Vec3;
    chin: Vec3;
    noseTip: Vec3;
    occiput: Vec3;
    jawCornerL: Vec3;
    jawCornerR: Vec3;
    neckAnchor: Vec3;
  };
  /** Editable symmetric control handles (on right side +X / center X=0) for orthographic sculpting. */
  controls: Record<HeadControlId, Vec3>;
  diagnostics: {
    triangleCount: number;
    signedVolume: number;
    unpairedEdges: number;
    minTriangleArea: number;
  };
}

/**
 * Anatomical low-poly anime / stylized human head mesh (height ~2.0, chin y ~ -1.0, crown y ~ +1.0, +Z forward).
 *
 * Merges classic Blender half-cage box modeling (TomGrave3D / low-poly character tutorials) with
 * procedural control offsets:
 * - 11 anatomical loops from submental base -> chin eminence -> mentolabial dip -> lip muzzle ->
 *   subnasale -> nose tip -> eye socket recess -> brow ridge -> forehead -> upper dome -> crown
 * - Side plane break along malar cheekbone & temple
 * - Crisp nose prism + subtle orbital pocket + jaw-to-ear mandible edge + occiput cranium bulge
 */
export function buildNormalizedHeadMesh(recipe: HeadRecipe = animeHeroineHeadRecipe()): CompiledHeadResult {
  const r = recipe;
  const cw = r.craniumWidth;
  const cd = r.craniumDepth;
  const occ = r.occiputBulge;
  const fSlope = r.foreheadSlope;
  const browZ = r.browProjection;
  const fpw = r.facePlaneWidth;
  const eyeDepth = r.eyeSocketDepth;
  const cbw = r.cheekboneWidth;
  const cbd = r.cheekDepth;
  const jw = r.jawWidth;
  const chW = r.chinWidth;
  const chZ = r.chinForward;
  const off = r.controlOffsets ?? {};
  const offLeft = r.controlOffsetsLeft;
  const leftOverrides = new WeakMap<Vec3, Vec3>();

  const applyOff = (id: HeadControlId | null, p: Vec3, centerX = false): Vec3 => {
    if (!id) return p;
    const o = off[id];
    const right: Vec3 = o
      ? [centerX ? 0 : Math.max(0, p[0] + o[0]), p[1] + o[1], p[2] + o[2]]
      : p;
    const oL = !centerX && offLeft ? offLeft[id] : undefined;
    if (oL) {
      leftOverrides.set(right, [Math.min(0, -p[0] + oL[0]), p[1] + oL[1], p[2] + oL[2]]);
    }
    return right;
  };

  const isStylizedHuman = r.style === 'stylized_human';
  const subnasaleZ = isStylizedHuman
    ? browZ - 0.055 + r.lipProjection * 0.25
    : chZ + 0.04 + r.lipProjection * 0.6;
  const upperLipZ = isStylizedHuman
    ? subnasaleZ + r.lipProjection * 0.90
    : chZ + 0.065 + r.lipProjection;
  const lowerLipZ = isStylizedHuman
    ? subnasaleZ + r.lipProjection * 0.62
    : chZ + 0.052 + r.lipProjection * 0.78;
  const mentolabialZ = isStylizedHuman
    ? Math.min(lowerLipZ - 0.055, chZ - 0.025)
    : chZ + 0.01 + r.lipProjection * 0.25;
  const nasionZ = isStylizedHuman
    ? browZ - 0.028 + r.noseBridge
    : browZ + r.noseBridge;

  // 7 half-ring columns on +X side:
  // 0: center sagittal (x=0)
  // 1: inner eye / philtrum / nose wing / chin edge
  // 2: outer eye / malar cheekbone / lower cheek (key front-to-side Asaro plane break)
  // 3: temple / zygomatic arch / jaw corner (gonion)
  // 4: behind-ear / mastoid
  // 5: parietal / occiput side
  // 6: center back (x=0)
  const rows: Vec3[][] = [
    // Row 0: Submental base & neck socket (sits behind chin, slopes up to nape)
    [
      [0, isStylizedHuman ? -0.96 : -0.88, chZ - (isStylizedHuman ? 0.22 : 0.16)],
      [chW * (isStylizedHuman ? 0.88 : 0.72), isStylizedHuman ? -0.93 : -0.86, chZ - (isStylizedHuman ? 0.22 : 0.18)],
      [jw * (isStylizedHuman ? 0.58 : 0.54), isStylizedHuman ? -0.83 : -0.78, isStylizedHuman ? 0.26 : 0.22],
      [jw * (isStylizedHuman ? 0.68 : 0.66), isStylizedHuman ? -0.70 : -0.68, isStylizedHuman ? -0.04 : -0.06],
      [jw * (isStylizedHuman ? 0.58 : 0.56), -0.62, -0.26],
      [cw * 0.34, -0.58, -0.44],
      applyOff('nape', [0, isStylizedHuman ? -0.56 : -0.52, -0.52], true),
    ],
    // Row 1: Chin tip & mandible underside
    [
      applyOff('chin', [0, -1.0 - r.chinPoint, chZ], true),
      [chW, isStylizedHuman ? -0.95 : -0.94, chZ - (isStylizedHuman ? 0.055 : 0.04)],
      [jw * (isStylizedHuman ? 0.70 : 0.64), isStylizedHuman ? -0.82 : -0.78, isStylizedHuman ? chZ * 0.54 : 0.34],
      [jw * (isStylizedHuman ? 0.86 : 0.84), isStylizedHuman ? -0.69 : -0.65, isStylizedHuman ? 0.04 : 0.02],
      [cw * 0.58, -0.56, -0.34],
      [cw * 0.38, -0.48, -0.56],
      [0, -0.44, -0.66],
    ],
    // Row 2: Mentolabial chin-dip / lower mandible
    [
      [0, -0.81, mentolabialZ],
      [chW * (isStylizedHuman ? 1.24 : 1.18), -0.79, mentolabialZ - (isStylizedHuman ? 0.05 : 0.04)],
      [isStylizedHuman ? Math.max(fpw * 0.68, jw * 0.78) : fpw * 0.52, isStylizedHuman ? -0.70 : -0.70, cbd * (isStylizedHuman ? 0.75 : 0.68)],
      applyOff('jawCorner', [jw, r.jawCornerY, r.jawAngleZ]),
      [cw * 0.66, -0.45, -0.36],
      [cw * 0.44, -0.36, -0.66],
      [0, -0.33, -occ * 0.78],
    ],
    // Row 3: Lower lip fullness / lower cheek
    [
      [0, -0.68, lowerLipZ],
      [isStylizedHuman ? fpw * 0.35 : chW * 1.32, -0.68, lowerLipZ - (isStylizedHuman ? 0.065 : 0.048)],
      [isStylizedHuman ? Math.max(fpw * 0.72, jw * 0.83) : fpw * 0.59, isStylizedHuman ? -0.62 : -0.64, cbd * (isStylizedHuman ? 0.79 : 0.72)],
      [isStylizedHuman ? Math.min(cw * 0.84, jw * 1.07) : jw * 1.06, isStylizedHuman ? -0.52 : -0.50, isStylizedHuman ? 0.06 : 0.07],
      [cw * 0.69, -0.39, -0.37],
      [cw * 0.46, -0.30, -0.69],
      [0, -0.27, -occ * 0.84],
    ],
    // Row 4: Upper lip muzzle / lower cheek / lower ear hinge
    [
      applyOff('lips', [0, isStylizedHuman ? -0.57 : -0.60, upperLipZ], true),
      [isStylizedHuman ? fpw * 0.38 : chW * 1.42, isStylizedHuman ? -0.58 : -0.60, upperLipZ - (isStylizedHuman ? 0.068 : 0.05)],
      applyOff('innerLowerFace', [isStylizedHuman ? Math.max(fpw * 0.76, jw * 0.86) : fpw * 0.64, isStylizedHuman ? -0.53 : -0.56, cbd * (isStylizedHuman ? 0.84 : 0.76)]),
      applyOff('outerLowerFace', [isStylizedHuman ? Math.min(cw * 0.86, jw * 1.15) : jw * 1.10, -0.44, 0.08]),
      [cw * 0.72, -0.33, -0.38],
      [cw * 0.48, -0.24, -0.72],
      [0, -0.20, -occ * 0.89],
    ],
    // Row 5: Subnasale (tuck right beneath nose) / cheek / ear mid
    [
      [0, isStylizedHuman ? -0.45 : -0.48, subnasaleZ],
      [fpw * (isStylizedHuman ? 0.34 : 0.30), isStylizedHuman ? -0.45 : -0.47, isStylizedHuman ? subnasaleZ - 0.032 : cbd * 0.98],
      applyOff('innerCheek', [cbw * (isStylizedHuman ? 0.85 : 0.78), -0.41, cbd * (isStylizedHuman ? 0.90 : 0.84)]),
      [cw * (isStylizedHuman ? 0.84 : 0.82), -0.31, 0.08],
      [cw * 0.78, -0.22, -0.38],
      [cw * 0.52, -0.14, -0.76],
      [0, -0.11, -occ * 0.95],
    ],
    // Row 6: Nose tip / orbital lower rim / malar cheekbone / mid occiput
    [
      applyOff('noseTip', [0, r.noseTipY, browZ + r.noseTipForward], true),
      [fpw * (isStylizedHuman ? 0.30 : 0.24), r.noseTipY + (isStylizedHuman ? 0.03 : -0.01), isStylizedHuman ? browZ - 0.025 + r.noseTipForward * 0.14 : cbd * 1.07],
      applyOff('cheekbone', [cbw * (isStylizedHuman ? 0.95 : 0.92), -0.24, cbd * (isStylizedHuman ? 0.97 : 0.94)]),
      applyOff('outerCheek', [cw * (isStylizedHuman ? 0.92 : 0.90), -0.16, 0.10]),
      [cw * 0.84, -0.08, -0.36],
      [cw * 0.56, -0.02, -0.78],
      [0, 0.0, -occ * 0.98],
    ],
    // Row 7: Eye socket recess / nasion & nose bridge / temple plane turn / occiput peak
    [
      applyOff('noseBridge', [0, isStylizedHuman ? 0.02 : -0.04, nasionZ], true),
      applyOff('eyeSocket', [fpw * (isStylizedHuman ? 0.46 : 0.43), isStylizedHuman ? 0.01 : -0.03, browZ - eyeDepth]),
      [cbw * (isStylizedHuman ? 0.96 : 0.98), isStylizedHuman ? 0.0 : -0.02, isStylizedHuman ? browZ * 0.82 : cbd * 0.93],
      [cw * 0.97, 0.02, 0.12],
      [cw * 0.88, 0.06, -0.36],
      [cw * 0.58, 0.10, -0.80],
      applyOff('occiput', [0, isStylizedHuman ? 0.16 : 0.10, -occ], true),
    ],
    // Row 8: Supraorbital brow ridge / temple corner / parietal
    [
      applyOff('brow', [0, isStylizedHuman ? 0.22 : 0.24, browZ + (isStylizedHuman ? 0.022 : 0.025)], true),
      [fpw * 0.54, isStylizedHuman ? 0.23 : 0.24, browZ * (isStylizedHuman ? 0.985 : 0.97)],
      [cw * 0.82, isStylizedHuman ? 0.24 : 0.25, browZ * (isStylizedHuman ? 0.82 : 0.80)],
      applyOff('temple', [cw, 0.25, 0.12]),
      [cw * 0.92, 0.28, -0.36],
      [cw * 0.62, 0.29, -0.78],
      [0, isStylizedHuman ? 0.30 : 0.26, -occ * 0.98],
    ],
    // Row 9: Forehead / upper cranium
    [
      applyOff('forehead', [0, isStylizedHuman ? 0.58 : 0.61, browZ + fSlope], true),
      applyOff('innerForehead', [fpw * (isStylizedHuman ? 0.52 : 0.50), isStylizedHuman ? 0.57 : 0.60, (browZ + fSlope) * (isStylizedHuman ? 0.94 : 0.92)]),
      [cw * 0.78, isStylizedHuman ? 0.56 : 0.59, (browZ + fSlope) * (isStylizedHuman ? 0.74 : 0.72)],
      applyOff('outerForehead', [cw * 0.94, 0.57, 0.08]),
      [cw * 0.86, 0.56, -0.36],
      [cw * 0.58, 0.55, -0.72],
      [0, 0.56, -cd * 0.92],
    ],
    // Row 10: Upper dome ring
    [
      [0, isStylizedHuman ? 0.86 : 0.87, (isStylizedHuman ? 0.48 : 0.42) + fSlope * (isStylizedHuman ? 0.5 : 0.4)],
      [cw * (isStylizedHuman ? 0.36 : 0.34), isStylizedHuman ? 0.86 : 0.87, isStylizedHuman ? 0.42 : 0.36],
      [cw * (isStylizedHuman ? 0.58 : 0.56), isStylizedHuman ? 0.85 : 0.86, isStylizedHuman ? 0.24 : 0.20],
      [cw * 0.68, 0.85, -0.04],
      [cw * 0.60, 0.85, -0.36],
      [cw * 0.38, 0.84, -0.58],
      [0, 0.85, -cd * 0.72],
    ],
    // Row 11: Crown cap ring
    [
      applyOff('crown', [0, 1.0, isStylizedHuman ? -0.04 : 0.06], true),
      [cw * 0.16, 0.99, isStylizedHuman ? -0.05 : 0.04],
      [cw * 0.26, 0.99, isStylizedHuman ? -0.10 : -0.02],
      [cw * 0.28, 0.98, isStylizedHuman ? -0.18 : -0.10],
      [cw * 0.24, 0.98, isStylizedHuman ? -0.26 : -0.20],
      [cw * 0.14, 0.98, isStylizedHuman ? -0.34 : -0.28],
      [0, 0.99, isStylizedHuman ? -0.36 : -0.31],
    ],
  ];

  const isShowcaseAdult = r.topology === 'showcase_adult';
  const subdivideHalfRows = (baseRows: Vec3[][]): Vec3[][] => {
    const smoothCols = (ring: Vec3[]): Vec3[] => {
      const m = ring.length;
      const out: Vec3[] = [ring[0]];
      for (let i = 0; i < m - 1; i++) {
        const a = ring[i];
        const b = ring[i + 1];
        if (i === 0) {
          // Finer horizontal sampling across nasal bridge, tip, philtrum, lips, and inner orbit
          out.push(
            [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25, a[2] * 0.75 + b[2] * 0.25],
            [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5],
            [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, a[2] * 0.25 + b[2] * 0.75],
          );
        } else {
          out.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5]);
        }
        if (i < m - 2) {
          const c = ring[i + 2];
          out.push([
            a[0] * 0.15 + b[0] * 0.70 + c[0] * 0.15,
            a[1] * 0.15 + b[1] * 0.70 + c[1] * 0.15,
            a[2] * 0.15 + b[2] * 0.70 + c[2] * 0.15,
          ]);
        }
      }
      out.push(ring[m - 1]);
      // Keep sagittal endpoints strictly on X = 0
      out[0] = [0, out[0][1], out[0][2]];
      out[out.length - 1] = [0, out[out.length - 1][1], out[out.length - 1][2]];
      return out;
    };

    const colRefined = baseRows.map(smoothCols);
    const out: Vec3[][] = [];
    for (let rIdx = 0; rIdx < colRefined.length; rIdx++) {
      const curr = colRefined[rIdx];
      if (rIdx === 0 || rIdx === colRefined.length - 1) {
        out.push(curr);
      } else {
        const prev = colRefined[rIdx - 1];
        const next = colRefined[rIdx + 1];
        out.push(curr.map((p, cIdx): Vec3 => [
          prev[cIdx][0] * 0.16 + p[0] * 0.68 + next[cIdx][0] * 0.16,
          prev[cIdx][1] * 0.16 + p[1] * 0.68 + next[cIdx][1] * 0.16,
          prev[cIdx][2] * 0.16 + p[2] * 0.68 + next[cIdx][2] * 0.16,
        ]));
      }
      if (rIdx < colRefined.length - 1) {
        const next = colRefined[rIdx + 1];
        if (rIdx >= 2 && rIdx <= 8) {
          // Finer vertical sampling across mentolabial fold, lips, mouth seam, nose, and orbits
          out.push(curr.map((p, cIdx): Vec3 => [
            p[0] * 0.67 + next[cIdx][0] * 0.33,
            p[1] * 0.67 + next[cIdx][1] * 0.33,
            p[2] * 0.67 + next[cIdx][2] * 0.33,
          ]));
          if (rIdx === 3) {
            // Explicit mouth-seam ring near y = -0.62 for continuous lip definition
            out.push(curr.map((p, cIdx): Vec3 => [
              p[0] * 0.45 + next[cIdx][0] * 0.55,
              p[1] * 0.45 + next[cIdx][1] * 0.55,
              p[2] * 0.45 + next[cIdx][2] * 0.55,
            ]));
          }
          out.push(curr.map((p, cIdx): Vec3 => [
            p[0] * 0.33 + next[cIdx][0] * 0.67,
            p[1] * 0.33 + next[cIdx][1] * 0.67,
            p[2] * 0.33 + next[cIdx][2] * 0.67,
          ]));
        } else {
          out.push(curr.map((p, cIdx): Vec3 => [
            (p[0] + next[cIdx][0]) * 0.5,
            (p[1] + next[cIdx][1]) * 0.5,
            (p[2] + next[cIdx][2]) * 0.5,
          ]));
        }
      }
    }
    return out;
  };

  const gauss = (x: number, center: number, sigma: number): number => {
    const d = (x - center) / sigma;
    return Math.exp(-d * d);
  };

  const sculptShowcaseVertex = (pt: Vec3): Vec3 => {
    const [x, y, z] = pt;
    if (z <= 0.18) return pt;
    const ax = Math.abs(x);
    let nx = x;
    let ny = y;
    let nz = z;

    // Rounded cranial contour: lift upper forehead / dome transitions slightly
    const craniumW = gauss(y, 0.72, 0.34) * gauss(ax, 0.25, 0.52);
    nz += 0.012 * craniumW;

    // Restrained supraorbital brow and orbital socket relief (no eyes)
    const browRidgeW = gauss(y, 0.21, 0.075) * gauss(ax, 0.20, 0.16);
    const orbitW = gauss(y, -0.02, 0.105) * gauss(ax, 0.21, 0.13);
    nz += 0.018 * browRidgeW - 0.032 * orbitW;

    // Restrained angular cheek plane (subtle malar volume)
    const cheekW = gauss(y, -0.22, 0.16) * gauss(ax, 0.42, 0.16);
    nz += 0.020 * cheekW;
    nx += (x >= 0 ? 1 : -1) * 0.006 * cheekW;

    // Nasal root (nasion) indent, sculpted bridge, sidewalls, rounded tip, and alar transition
    const nasionW = gauss(y, 0.045, 0.055) * gauss(ax, 0.0, 0.08);
    const bridgeW = gauss(y, -0.11, 0.135) * gauss(ax, 0.0, 0.058);
    const sidewallW = gauss(y, -0.16, 0.12) * gauss(ax, 0.068, 0.042);
    const tipW = gauss(y, r.noseTipY, 0.076) * gauss(ax, 0.0, 0.074);
    const alarW = gauss(y, r.noseTipY - 0.022, 0.048) * gauss(ax, 0.088, 0.044);
    const alarCreaseW = gauss(y, r.noseTipY - 0.018, 0.055) * gauss(ax, 0.145, 0.038);
    nz += -0.016 * nasionW
      + 0.032 * bridgeW
      + 0.012 * sidewallW
      + 0.046 * tipW
      + 0.024 * alarW
      - 0.014 * alarCreaseW;
    // Softly round nasal tip vertically to avoid a sharp triangular profile spike
    ny -= 0.012 * tipW * gauss(ax, 0.0, 0.05);

    // Subnasale tuck directly under nasal septum
    const subnasaleW = gauss(y, -0.45, 0.045) * gauss(ax, 0.0, 0.105);
    nz -= 0.028 * subnasaleW;

    // Distinct paired lip volumes with plausible mouth seam and mentolabial chin break
    const philtrumDipW = gauss(y, -0.515, 0.032) * gauss(ax, 0.0, 0.028);
    const upperLipW = gauss(y, -0.555, 0.040) * gauss(ax, 0.0, 0.165);
    const mouthSeamW = gauss(y, -0.62, 0.017) * gauss(ax, 0.0, 0.185);
    const lowerLipW = gauss(y, -0.685, 0.042) * gauss(ax, 0.0, 0.15);
    const mentolabialW = gauss(y, -0.80, 0.044) * gauss(ax, 0.0, 0.165);
    nz += -0.008 * philtrumDipW
      + 0.036 * upperLipW
      - 0.042 * mouthSeamW
      + 0.030 * lowerLipW
      - 0.032 * mentolabialW;

    // Softly squared chin pad (slight broad anterior prominence, avoids pointy tip)
    const chinPadW = gauss(y, -0.94, 0.065) * gauss(ax, 0.08, 0.11);
    nz += 0.018 * chinPadW;
    ny = ny < -0.98 && ax < 0.14 ? Math.max(ny, -0.995) : ny;

    return [nx, ny, nz];
  };

  let fullRings: Vec3[][];
  if (isShowcaseAdult) {
    const leftBaseRows: Vec3[][] = rows.map((half) =>
      half.map((pt, cIdx): Vec3 =>
        cIdx === 0 || cIdx === half.length - 1
          ? pt
          : (leftOverrides.get(pt) ?? [-pt[0], pt[1], pt[2]]),
      ),
    );
    const rightRefined = subdivideHalfRows(rows).map((row) => row.map(sculptShowcaseVertex));
    const leftRefined = subdivideHalfRows(leftBaseRows).map((row) => row.map(sculptShowcaseVertex));
    fullRings = rightRefined.map((rightHalf, rIdx) => {
      const leftHalf = leftRefined[rIdx];
      return [...rightHalf, ...leftHalf.slice(1, -1).reverse()];
    });
  } else {
    fullRings = rows.map((half) => {
      const mirror = half.slice(1, -1).reverse().map((pt): Vec3 => leftOverrides.get(pt) ?? [-pt[0], pt[1], pt[2]]);
      return [...half, ...mirror];
    });
  }

  const tris: RawBodyTri[] = [];
  const meta: TriMeta = { pieceId: 'head', layerId: 'base', materialRole: 'base' };
  const n = fullRings[0].length; // 12 vertices per ring

  for (let rIdx = 0; rIdx < fullRings.length - 1; rIdx++) {
    const rA = fullRings[rIdx];
    const rB = fullRings[rIdx + 1];
    const vA = rIdx / (fullRings.length - 1);
    const vB = (rIdx + 1) / (fullRings.length - 1);

    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const a0 = rA[i];
      const a1 = rA[next];
      const b0 = rB[i];
      const b1 = rB[next];

      const uvA0: [number, number] = [i / n, vA];
      const uvA1: [number, number] = [(i + 1) / n, vA];
      const uvB0: [number, number] = [i / n, vB];
      const uvB1: [number, number] = [(i + 1) / n, vB];

      const isNoseCenter = (r.style === 'anime' || r.style === 'comic') && (rIdx === 5 || rIdx === 6) && (i === 0 || i === n - 1);
      const isJawRim = rIdx === 0;
      const hard = isJawRim;

      const rightSide = i < n / 2;
      if (rightSide) {
        tris.push(
          { a: a0, b: a1, c: b1, uvA: uvA0, uvB: uvA1, uvC: uvB1, hard: hard || isNoseCenter, ...meta },
          { a: a0, b: b1, c: b0, uvA: uvA0, uvB: uvB1, uvC: uvB0, hard, ...meta },
        );
      } else {
        tris.push(
          { a: a0, b: a1, c: b0, uvA: uvA0, uvB: uvA1, uvC: uvB0, hard, ...meta },
          { a: a1, b: b1, c: b0, uvA: uvA1, uvB: uvB1, uvC: uvB0, hard: hard || isNoseCenter, ...meta },
        );
      }
    }
  }

  emitPoleFreeCap(tris, fullRings[0], [0, -1, 0], 0.008, true, meta);
  emitPoleFreeCap(tris, fullRings[fullRings.length - 1], [0, 1, 0], 0.015, false, meta);

  // Stylized low-poly ears positioned behind the jaw line
  if (r.showEars) {
    const earMeta: TriMeta = { pieceId: 'head.ears', layerId: 'base', materialRole: 'base' };
    for (const side of [1, -1] as const) {
      const ex = side * (cw * 0.90);
      const ey = -0.14;
      const ez = -0.08;
      const s = r.earScale;
      const rootRing: Vec3[] = [
        [ex - side * 0.04 * s, ey + 0.16 * s, ez + 0.04 * s],
        [ex - side * 0.04 * s, ey + 0.14 * s, ez - 0.10 * s],
        [ex - side * 0.04 * s, ey - 0.14 * s, ez - 0.08 * s],
        [ex - side * 0.04 * s, ey - 0.16 * s, ez + 0.05 * s],
      ];
      const outerRing: Vec3[] = [
        [ex + side * 0.08 * s, ey + 0.18 * s, ez + 0.02 * s],
        [ex + side * 0.12 * s, ey + 0.15 * s, ez - 0.13 * s],
        [ex + side * 0.10 * s, ey - 0.13 * s, ez - 0.11 * s],
        [ex + side * 0.06 * s, ey - 0.15 * s, ez + 0.03 * s],
      ];
      const root = side > 0 ? rootRing : [...rootRing].reverse();
      const outer = side > 0 ? outerRing : [...outerRing].reverse();
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        tris.push(
          { a: root[i], b: outer[next], c: root[next], uvA: [0, 0], uvB: [1, 1], uvC: [1, 0], hard: true, ...earMeta },
          { a: root[i], b: outer[i], c: outer[next], uvA: [0, 0], uvB: [0, 1], uvC: [1, 1], hard: true, ...earMeta },
        );
      }
      emitPoleFreeCap(tris, root, [-side, 0, 0], 0.005, true, earMeta);
      emitPoleFreeCap(tris, outer, [side, 0, 0], 0.015 * s, true, earMeta);
    }
  }

  const compiled = compileBodyTriangles(tris, r.creaseAngleDeg);

  // Smooth ovoid face-normal transfer on the anterior face eliminates harsh
  // horizontal toon/painterly shadow bands along low-poly facial loops
  // (brow->socket, nose->subnasale, lip->chin-dip) while keeping chin underside
  // and side-plane shadows intact. Vertex positions and outline normals are unchanged.
  const faceNormalBlend = r.style === 'comic' ? 0.55 : isShowcaseAdult ? 0.26 : r.style === 'stylized_human' ? 0.74 : 0.85;
  const smoothstep = (edge0: number, edge1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };
  const ovoidRx2 = Math.pow(Math.max(0.55, r.craniumWidth * 0.95), 2);
  const ovoidRy2 = 1.8 * 1.8;
  const ovoidRz2 = Math.pow(Math.max(0.75, r.browProjection * 1.05), 2);
  const ovoidCy = -0.15;
  const ovoidCz = -0.05;

  for (let i = 0; i < compiled.positions.length; i += 3) {
    const px = compiled.positions[i];
    const py = compiled.positions[i + 1];
    const pz = compiled.positions[i + 2];

    const frontWeight = smoothstep(0.05, 0.42, pz);
    const chinWeight = smoothstep(-0.92, -0.74, py);
    const crownWeight = 1 - smoothstep(0.62, 0.88, py);
    let featureMask = 1;
    if (isShowcaseAdult) {
      // Mask out analytic ovoid smoothing over central facial features (orbits, nose, lips, mentolabial fold)
      const centerX = 1 - smoothstep(0.18, 0.36, Math.abs(px));
      const featureY = smoothstep(-0.86, -0.74, py) * (1 - smoothstep(0.14, 0.30, py));
      const frontZ = smoothstep(0.32, 0.52, pz);
      featureMask = 1 - 0.82 * centerX * featureY * frontZ;
    }
    const blend = faceNormalBlend * frontWeight * chinWeight * crownWeight * featureMask;
    if (blend <= 1e-4) continue;

    let ox = px / ovoidRx2;
    let oy = (py - ovoidCy) / ovoidRy2;
    let oz = (pz - ovoidCz) / ovoidRz2;
    const oLen = Math.hypot(ox, oy, oz) || 1;
    ox /= oLen;
    oy /= oLen;
    oz /= oLen;

    const nx = compiled.normals[i] * (1 - blend) + ox * blend;
    const ny = compiled.normals[i + 1] * (1 - blend) + oy * blend;
    const nz = compiled.normals[i + 2] * (1 - blend) + oz * blend;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    compiled.normals[i] = nx / nLen;
    compiled.normals[i + 1] = ny / nLen;
    compiled.normals[i + 2] = nz / nLen;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(compiled.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(compiled.normals, 3));
  geometry.setAttribute('_outlineNormal', new THREE.Float32BufferAttribute(compiled.outlineNormals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(compiled.uvs, 2));
  geometry.computeBoundingBox();

  const metrics = inspectCompiledGeometry(compiled.positions);
  const box = geometry.boundingBox!;

  const controls: Record<HeadControlId, Vec3> = {
    crown: rows[11][0],
    forehead: rows[9][0],
    innerForehead: rows[9][1],
    outerForehead: rows[9][3],
    brow: rows[8][0],
    noseBridge: rows[7][0],
    noseTip: rows[6][0],
    lips: rows[4][0],
    chin: rows[1][0],
    eyeSocket: rows[7][1],
    cheekbone: rows[6][2],
    innerCheek: rows[5][2],
    outerCheek: rows[6][3],
    innerLowerFace: rows[4][2],
    outerLowerFace: rows[4][3],
    temple: rows[8][3],
    jawCorner: rows[2][3],
    occiput: rows[7][6],
    nape: rows[0][6],
  };

  return {
    geometry,
    bounds: {
      min: box.min.toArray() as Vec3,
      max: box.max.toArray() as Vec3,
    },
    landmarks: {
      crown: rows[11][0],
      chin: rows[1][0],
      noseTip: rows[6][0],
      occiput: rows[7][6],
      jawCornerL: rows[2][3],
      jawCornerR: [-rows[2][3][0], rows[2][3][1], rows[2][3][2]],
      neckAnchor: [0, -0.70, -0.15],
    },
    controls,
    diagnostics: {
      triangleCount: compiled.triangleCount,
      ...metrics,
    },
  };
}

export function fitAnimeHeadToBounds(
  target: THREE.BufferGeometry,
  recipe: HeadRecipe = animeHeroineHeadRecipe(),
): {
  geometry: THREE.BufferGeometry;
  frame: { center: THREE.Vector3; scale: THREE.Vector3 };
} {
  const built = buildNormalizedHeadMesh(recipe);
  const geometry = built.geometry;
  geometry.computeBoundingBox();
  target.computeBoundingBox();
  const sourceBounds = geometry.boundingBox!;
  const targetBounds = target.boundingBox!;
  const sourceSize = sourceBounds.getSize(new THREE.Vector3());
  const targetSize = targetBounds.getSize(new THREE.Vector3());

  const targetHeadHeight = Math.max(targetSize.y * 1.32, targetSize.x * 1.06);
  const uniform = targetHeadHeight / Math.max(1e-4, sourceSize.y);
  const scale = new THREE.Vector3(uniform, uniform, uniform);

  const targetCenter = targetBounds.getCenter(new THREE.Vector3());
  const chinSeatOffset = recipe.style === 'stylized_human' ? -0.014 : 0.008;
  const center = new THREE.Vector3(
    targetCenter.x - sourceBounds.getCenter(new THREE.Vector3()).x * scale.x,
    targetBounds.min.y + chinSeatOffset - sourceBounds.min.y * scale.y,
    targetCenter.z - sourceBounds.getCenter(new THREE.Vector3()).z * scale.z,
  );

  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * scale.x + center.x,
      pos.getY(i) * scale.y + center.y,
      pos.getZ(i) * scale.z + center.z,
    );
  }
  pos.needsUpdate = true;
  geometry.computeBoundingBox();

  return { geometry, frame: { center, scale } };
}
