import type { FaceCageTopologyInfo } from './faceCageTopology';
import {
  isFaceArchetypeWeightsZero,
  isFaceProfileCurvesZero,
  type FaceArchetypeWeights,
  type FaceProfileCurves,
  type FaceShapeConfig,
} from './faceShapeSchema';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function gauss(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-d * d);
}

/**
 * Deterministic, exact-X-symmetric, boundary-locked anatomical morph target
 * evaluator applied on the base head cage (`'stylized'`, `'generic'`, or `'planar'`)
 * BEFORE `faceShapeDeformer` semantic sliders and sparse `vertexEdits`.
 *
 * Calibrated to graceful millimeter amplitudes with broad smooth monotonic
 * masks (`sigma >= 0.045`) and a smooth boundary-fade guard near the locked
 * neck seat so NO archetype or slider creates spikes, lightbulb craniums,
 * duck-bill lips, or hammer-jaws.
 */
export function applyFaceMorphTargets(
  pos: Float32Array,
  faceShape: FaceShapeConfig | undefined,
  options: {
    info: FaceCageTopologyInfo;
    restPos?: Float32Array;
  },
): Float32Array {
  if (!faceShape) return pos;
  const weights: FaceArchetypeWeights | undefined = faceShape.archetypeWeights;
  const curves: FaceProfileCurves | undefined = faceShape.profileCurves;
  const hasWeights = !isFaceArchetypeWeightsZero(weights);
  const hasCurves = !isFaceProfileCurvesZero(curves);
  if (!hasWeights && !hasCurves) return pos;

  const out = new Float32Array(pos);
  const ref = options.restPos ?? options.info.restPositions;
  const locked = options.info.lockedBoundary;
  const nv = out.length / 3;

  const wPorcelain = clamp(weights?.fem_porcelain ?? 0, 0, 1);
  const wAnimeSharp = clamp(weights?.fem_anime_sharp ?? 0, 0, 1);
  const wFemSemi = clamp(weights?.fem_semireal ?? 0, 0, 1);
  const wBishounen = clamp(weights?.masc_bishounen ?? 0, 0, 1);
  const wChiseled = clamp(weights?.masc_chiseled ?? 0, 0, 1);

  const cCranium = clamp(curves?.craniumFullness ?? 0, -1, 1);
  const cForehead = clamp(curves?.foreheadCurve ?? 0, -1, 1);
  const cNasion = clamp(curves?.nasionDepth ?? 0, -1, 1);
  const cNoseProf = clamp(curves?.noseProfile ?? 0, -1, 1);
  const cLipPout = clamp(curves?.lipPout ?? 0, -1, 1);
  const cChinDip = clamp(curves?.chinDip ?? 0, -1, 1);
  const cJawSweep = clamp(curves?.jawSweep ?? 0, -1, 1);
  const cNeckWidth = clamp(curves?.neckWidth ?? 0, -1, 1);

  for (let i = 0; i < nv; i++) {
    if (locked[i]) continue;

    const rx = ref[i * 3];
    const ry = ref[i * 3 + 1];
    const rz = ref[i * 3 + 2];
    const absX = Math.abs(rx);
    const signX = rx > 1e-5 ? 1 : rx < -1e-5 ? -1 : 0;

    // Tight smooth boundary-fade guard prevents shearing right next to lockedBoundary
    // without damping the jaw gonial flank or neck-collar profile curve.
    const nearNeckLock = smooth(-0.058, -0.074, ry) * smooth(0.024, 0.010, rz) * smooth(0.072, 0.060, absX);
    const nearSubChinLock = smooth(-0.090, -0.100, ry) * smooth(0.036, 0.024, rz);
    const boundaryFade = clamp(1 - Math.max(nearNeckLock, nearSubChinLock), 0, 1);
    if (boundaryFade < 1e-4) continue;

    let dx = 0;
    let dy = 0;
    let dz = 0;

    // Broad, smooth anatomical region masks (all functions of absX, ry, rz -> exact X-symmetry)
    const vaultW = gauss(ry, 0.042, 0.056);
    const crownW = smooth(0.055, 0.116, ry);
    const foreheadW = gauss(ry, 0.046, 0.048) * gauss(absX, 0, 0.065) * smooth(0.018, 0.074, rz);
    const browRidgeW = gauss(ry, 0.015, 0.024) * gauss(absX, 0.024, 0.048) * smooth(0.042, 0.080, rz);
    const glabellaW = gauss(ry, 0.011, 0.016) * gauss(absX, 0, 0.026) * smooth(0.056, 0.090, rz);
    const nasionW = gauss(ry, 0.002, 0.013) * gauss(absX, 0, 0.022) * smooth(0.058, 0.092, rz);
    const orbitW = gauss(ry, -0.007, 0.026) * gauss(absX, 0.031, 0.030) * smooth(0.038, 0.072, rz);

    const bridgeW = gauss(absX, 0, 0.015) * gauss(ry, -0.022, 0.017) * smooth(0.074, 0.098, rz);
    const midBridgeW = gauss(absX, 0, 0.013) * gauss(ry, -0.028, 0.013) * smooth(0.080, 0.104, rz);
    const noseTipW = gauss(absX, 0, 0.015) * gauss(ry, -0.039, 0.013) * smooth(0.082, 0.108, rz);
    const noseWingW = gauss(absX, 0.014, 0.010) * gauss(ry, -0.045, 0.010) * smooth(0.074, 0.096, rz);

    const cheekBoneW = gauss(absX, 0.044, 0.045) * gauss(ry, -0.024, 0.045) * smooth(0.012, 0.068, rz);
    const subMalarW = gauss(absX, 0.042, 0.045) * gauss(ry, -0.046, 0.045) * smooth(0.008, 0.066, rz);

    const upperLipM = (gauss(absX, 0.0075, 0.008) - 0.25 * gauss(absX, 0, 0.005)) * gauss(ry, -0.066, 0.0085) * smooth(0.064, 0.088, rz);
    const upperLipW = gauss(absX, 0, 0.026) * gauss(ry, -0.066, 0.0095) * smooth(0.064, 0.088, rz);
    const lowerLipW = gauss(absX, 0, 0.025) * gauss(ry, -0.077, 0.0105) * smooth(0.064, 0.088, rz);
    const mentolabialW = gauss(absX, 0, 0.026) * gauss(ry, -0.0885, 0.010) * smooth(0.052, 0.082, rz);

    // Broad smooth monotonic jaw-to-chin sweep from cheekbone (y = -0.020) down to chin (y = -0.105)
    const jawSweepMask = smooth(-0.016, -0.096, ry) * smooth(-0.004, 0.034, rz) * smooth(0.008, 0.042, absX);
    const jawLowerBroad = smooth(-0.028, -0.078, ry) * smooth(-0.004, 0.030, rz) * smooth(0.012, 0.042, absX);
    const lowerFaceW = smooth(0.005, -0.106, ry) * smooth(-0.018, 0.052, rz);
    const chinW = smooth(-0.078, -0.106, ry) * gauss(absX, 0, 0.045) * smooth(0.028, 0.084, rz);
    const chinTipW = smooth(-0.092, -0.112, ry) * gauss(absX, 0, 0.024) * smooth(0.042, 0.086, rz);
    const chinSeatGuard = smooth(-0.114, -0.084, ry);

    // =========================================================================
    // 1. ARCHETYPE: fem_porcelain
    //    Sculpted stylized female head (R10 / R15): balanced cranium, subtle
    //    orbital depth, defined malar cheekbones, delicate upturned nose,
    //    sculpted M-lips, clean mentolabial dip, graceful V-heart jaw.
    // =========================================================================
    if (wPorcelain > 1e-4) {
      const k = wPorcelain;
      // Gentle upper vault balance & feminine vertical forehead
      dx += signX * 0.0022 * vaultW * smooth(0.018, 0.068, absX) * k;
      dz += 0.0022 * vaultW * smooth(0.012, 0.036, ry) * smooth(-0.02, 0.06, rz) * k;
      dz += 0.0024 * foreheadW * k;
      dy -= 0.0020 * crownW * k;
      // Preserve & softly refine orbital depth (NEVER inflate/flatten the eye socket!)
      dz -= 0.0014 * browRidgeW * k;
      dz -= 0.0016 * nasionW * k;
      dz -= 0.0012 * orbitW * k;
      // Soft continuous youthful cheek (NO lateral cheekbone spike!)
      dz += 0.0016 * subMalarW * k;
      // Delicate concave upturned nose
      dx -= rx * 0.10 * bridgeW * k;
      dz -= 0.0014 * midBridgeW * k;
      dx -= rx * 0.10 * noseTipW * k;
      dy += 0.0014 * noseTipW * k;
      dz -= 0.0008 * noseTipW * k;
      // Sculpted full M-curve lips + clear mentolabial dip
      dz += 0.0022 * upperLipM * k;
      dz += 0.0014 * upperLipW * k;
      dz += 0.0024 * lowerLipW * k;
      dz -= 0.0020 * mentolabialW * k;
      // Graceful monotonic heart/V-line jaw & petite rounded chin
      dx -= signX * 0.0036 * jawSweepMask * k;
      dx -= rx * 0.14 * chinW * k;
      dy += 0.0024 * chinW * chinSeatGuard * k;
      dz += 0.0014 * chinTipW * k;
    }

    // =========================================================================
    // 2. ARCHETYPE: fem_anime_sharp
    //    Compact lower face, crisp V-tapered chin, sleek flat-lit cheek planes,
    //    petite nose.
    // =========================================================================
    if (wAnimeSharp > 1e-4) {
      const k = wAnimeSharp;
      dx += signX * 0.0025 * vaultW * smooth(0.015, 0.068, absX) * k;
      dy -= 0.0022 * crownW * k;
      dz += 0.0020 * foreheadW * k;
      dy += 0.0045 * lowerFaceW * chinSeatGuard * k;
      // Clean flat-lit anime orbital/cheek planes
      dz += 0.0028 * orbitW * k;
      dz -= 0.0030 * browRidgeW * k;
      // Petite anime nose
      dx -= rx * 0.20 * bridgeW * k;
      dz -= 0.0026 * bridgeW * k;
      dx -= rx * 0.18 * noseTipW * k;
      dz -= 0.0032 * noseTipW * k;
      dy += 0.0024 * noseTipW * k;
      dx -= signX * 0.0016 * noseWingW * k;
      // Graceful crisp V-taper from cheek to chin
      dx -= signX * 0.0062 * jawSweepMask * k;
      dx -= rx * 0.26 * chinW * k;
      dy -= 0.0018 * chinTipW * k;
      dz += 0.0020 * chinTipW * k;
    }

    // =========================================================================
    // 3. ARCHETYPE: fem_semireal
    //    Balanced adult oval/almond face, sculpted cheekbones, refined
    //    straight bridge, natural lips, poised jawline.
    // =========================================================================
    if (wFemSemi > 1e-4) {
      const k = wFemSemi;
      dx += signX * 0.0018 * vaultW * smooth(0.02, 0.068, absX) * k;
      dz += 0.0014 * foreheadW * k;
      dz -= 0.0012 * nasionW * k;
      // Balanced cheekbones (broad smooth lift)
      dx += signX * 0.0028 * cheekBoneW * k;
      dz += 0.0026 * cheekBoneW * k;
      // Refined straight bridge
      dz += 0.0018 * bridgeW * k;
      dz += 0.0020 * noseTipW * k;
      dx -= signX * 0.0010 * noseWingW * k;
      // Natural full lips & subtle chin dip
      dz += 0.0016 * upperLipM * k;
      dz += 0.0022 * lowerLipW * k;
      dz -= 0.0018 * mentolabialW * k;
      // Poised tapered oval jaw
      dx -= signX * 0.0026 * jawSweepMask * k;
      dx -= rx * 0.10 * chinW * k;
      dz += 0.0018 * chinTipW * k;
    }

    // =========================================================================
    // 4. ARCHETYPE: masc_bishounen
    //    Stylized slender masculine — slightly longer midface, straighter
    //    refined bridge, subtle brow ridge, tapered angular chin.
    // =========================================================================
    if (wBishounen > 1e-4) {
      const k = wBishounen;
      dy -= 0.0040 * lowerFaceW * k;
      // Subtle brow ridge & gentle orbital depth
      dz += 0.0022 * browRidgeW * k;
      dz += 0.0015 * glabellaW * k;
      dz -= 0.0012 * orbitW * k;
      dz -= 0.0015 * foreheadW * k;
      // Lean high cheekbones
      dx += signX * 0.0018 * cheekBoneW * k;
      dz += 0.0020 * cheekBoneW * k;
      // Straighter refined bridge
      dz += 0.0028 * bridgeW * k;
      dz += 0.0026 * noseTipW * k;
      dy -= 0.0012 * noseTipW * k;
      // Slightly leaner lips
      dz -= 0.0010 * upperLipW * k;
      dz -= 0.0009 * lowerLipW * k;
      // Tapered angular jaw & chin
      dx += signX * 0.0022 * jawLowerBroad * k;
      dx -= rx * 0.10 * chinW * k;
      dy -= 0.0022 * chinW * k;
      dz += 0.0022 * chinTipW * k;
    }

    // =========================================================================
    // 5. ARCHETYPE: masc_chiseled
    //    Strong adult masculine — broad supraorbital brow arch, straighter
    //    strong nose bridge, broader lower square jaw, projecting square chin.
    // =========================================================================
    if (wChiseled > 1e-4) {
      const k = wChiseled;
      dx += signX * 0.0032 * vaultW * smooth(0.015, 0.068, absX) * k;
      dz -= 0.0014 * vaultW * smooth(0.012, 0.036, ry) * smooth(-0.02, 0.06, rz) * k;
      dz -= 0.0022 * foreheadW * k;
      // Broad supraorbital arch & orbital depth (smoothly blended into forehead, no horn)
      dz += 0.0068 * browRidgeW * k;
      dz += 0.0032 * glabellaW * k;
      dz -= 0.0022 * orbitW * k;
      dz -= 0.0018 * nasionW * k;
      // Straight strong masculine nose bridge & slightly fuller tip (never pointy/Pinocchio)
      dx += rx * 0.12 * bridgeW * k;
      dz += 0.0038 * bridgeW * k;
      dz += 0.0030 * midBridgeW * k;
      dx += signX * 0.0012 * noseTipW * k;
      dz += 0.0014 * noseTipW * k;
      dx += signX * 0.0014 * noseWingW * k;
      // Strong zygomatic plane
      dx += signX * 0.0028 * cheekBoneW * k;
      dz += 0.0022 * cheekBoneW * k;
      // Broader lower square jaw (smooth monotonic, zero spike)
      dx += signX * 0.0078 * jawLowerBroad * k;
      dy -= 0.0025 * jawLowerBroad * k;
      // Broader projecting square chin
      dx += rx * 0.22 * chinW * k;
      dy -= 0.0024 * chinW * k;
      dz += 0.0025 * chinW * k;
      dz -= 0.0022 * mentolabialW * k;
      // Slightly leaner lips
      dz -= 0.0012 * upperLipW * k;
      dz -= 0.0010 * lowerLipW * k;
    }

    // =========================================================================
    // 6. COORDINATED PROFILE CURVES (-1..1 -> clean usable ±3..6 mm max)
    // =========================================================================
    if (cCranium !== 0) {
      dx += signX * 0.0040 * cCranium * vaultW * smooth(0.015, 0.068, absX);
      dz += 0.0030 * cCranium * vaultW * smooth(-0.02, 0.06, rz);
      dy -= 0.0025 * cCranium * crownW;
    }
    if (cForehead !== 0) {
      dz += 0.0042 * cForehead * foreheadW;
    }
    if (cNasion !== 0) {
      dz -= 0.0032 * cNasion * nasionW;
      dz += 0.0018 * cNasion * glabellaW;
    }
    if (cNoseProf !== 0) {
      dz += 0.0038 * cNoseProf * midBridgeW;
      dy -= 0.0024 * cNoseProf * noseTipW;
      dz += 0.0018 * cNoseProf * noseTipW;
    }
    if (cLipPout !== 0) {
      dz += 0.0032 * cLipPout * upperLipW;
      dz += 0.0036 * cLipPout * lowerLipW;
      dz += 0.0014 * cLipPout * upperLipM;
    }
    if (cChinDip !== 0) {
      dz -= 0.0032 * cChinDip * mentolabialW;
      dz += 0.0026 * cChinDip * chinTipW;
    }
    if (cJawSweep !== 0) {
      dx += signX * 0.0055 * cJawSweep * jawSweepMask;
      dx += rx * 0.20 * cJawSweep * chinW;
    }
    if (cNeckWidth !== 0) {
      // Smoothly widens/slims the lateral neck-to-jaw collar just above & forward of lockedBoundary
      const neckW = smooth(-0.050, -0.078, ry) * smooth(0.045, 0.006, rz) * smooth(0.018, 0.052, absX);
      dx += signX * 0.0042 * cNeckWidth * neckW;
      dz -= 0.0012 * cNeckWidth * neckW;
    }

    dx *= boundaryFade;
    dy *= boundaryFade;
    dz *= boundaryFade;

    out[i * 3] = pos[i * 3] + dx;
    out[i * 3 + 1] = pos[i * 3 + 1] + dy;
    out[i * 3 + 2] = pos[i * 3 + 2] + dz;
  }

  return out;
}
