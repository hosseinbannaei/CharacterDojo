import type { BlenderHeadPack } from './blenderHeadRuntime';
import {
  getFaceCageTopologyInfo,
  validateFaceVertexEdits,
  type FaceCageTopologyInfo,
} from './faceCageTopology';
import {
  isFaceShapeConfigEmpty,
  isFaceShapeParamsZero,
  type FaceShapeConfig,
  type FaceShapeParams,
} from './faceShapeSchema';
import { applyFaceMorphTargets } from './faceMorphTargets';
import type { HeadFamilyMode } from './headLandmarks';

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
 * Deterministic regional face-proportion deformation operator applied directly
 * on the 318-vertex Blender CC0 base authoring cage (coordinates in meters,
 * Y-up, +Z forward, exact mirror symmetry across X=0).
 *
 * Measured rest landmark coordinates (generic / planar share within ~4mm):
 *   Forehead:   y = +0.035..+0.110, z > 0.025
 *   Brow ridge: y = +0.012..+0.026, z > 0.052
 *   Eye R:      center x = +0.031, y = -0.006, z = 0.075
 *               inner x = +0.018, outer x = +0.044
 *   Nose:       bridge y = -0.017, tip y = -0.040, z = 0.111
 *               wings |x| = 0.014, y = -0.045, columella y = -0.049, z = 0.094
 *   Mouth:      upper y = -0.065, seam y = -0.073, lower y = -0.077
 *               corners |x| = 0.023, z = 0.083..0.098
 *   Cheekbone:  |x| = 0.044, y = -0.028, z = 0.062
 *   Jaw angle:  |x| = 0.054, y = -0.068, z = 0.028
 *   Chin:       y = -0.105, |x| < 0.030, z = 0.082
 *   Ears:       |x| > 0.066, y = -0.049..+0.018, z = -0.040..+0.012
 *
 * Evaluation order (strictly deterministic, zero accumulation):
 *   0. Macro archetype morph targets & coordinated profile curves (faceMorphTargets.ts)
 *   1. Broad head balance (width, length, depth, forehead, temple, midface, lower)
 *   2. Orbits & eyes (spacing, position, socket depth, width, height, tilt, corners, lids, brow)
 *   3. Nose (bridge, tip, projection, rotation, wing width/flare, nostril height, base, columella)
 *   4. Mouth & lips (width, position, corner tilt, philtrum, upper/lower thick & depth, bow, seam, chin gap)
 *   5. Cheek, jaw & chin structure
 *   6. Ears
 *   7. Explicit sparse vertexEdits[mode] deltas (signature-validated & boundary-locked)
 */
export function applyFaceShapeDeformation(
  pos: Float32Array,
  faceShape: FaceShapeConfig | undefined,
  options: {
    pack: BlenderHeadPack;
    mode: HeadFamilyMode;
    restPos?: Float32Array;
  },
): {
  pos: Float32Array;
  info: FaceCageTopologyInfo;
  appliedDeltaCount: number;
  editWarnings: string[];
} {
  const info = getFaceCageTopologyInfo(options.pack, options.mode);
  if (!faceShape || isFaceShapeConfigEmpty(faceShape)) {
    return { pos, info, appliedDeltaCount: 0, editWarnings: [] };
  }

  // Use rest coordinates for all region weights so weights stay frozen & independent of prior edits!
  const ref = options.restPos ?? info.restPositions;

  // 0. Macro archetype morph targets & profile curves
  const out = new Float32Array(applyFaceMorphTargets(pos, faceShape, { info, restPos: ref }));
  const nv = out.length / 3;

  if (!isFaceShapeParamsZero(faceShape.params)) {
    const p: FaceShapeParams = faceShape.params;
    const { balance, eyes, nose, mouth, structure, ears } = p;

    for (let i = 0; i < nv; i++) {
      // Keep neck-seat safety boundary completely locked during semantic edits too
      if (info.lockedBoundary[i]) continue;

      const rx = ref[i * 3];
      const ry = ref[i * 3 + 1];
      const rz = ref[i * 3 + 2];
      const absX = Math.abs(rx);
      const signX = rx > 1e-5 ? 1 : rx < -1e-5 ? -1 : 0;

      let x = out[i * 3];
      let y = out[i * 3 + 1];
      let z = out[i * 3 + 2];

      const frontMask = smooth(-0.015, 0.050, rz);
      const upperFaceMask = smooth(-0.020, 0.055, ry);

      // =================================================================
      // 1. HEAD BALANCE
      // =================================================================
      if (balance.faceWidth !== 0) {
        const w = smooth(-0.11, -0.02, ry) * smooth(0.08, 0.01, ry) * smooth(-0.06, 0.05, rz);
        x += rx * balance.faceWidth * 0.16 * (0.3 + 0.7 * w);
      }
      if (balance.faceLength !== 0) {
        // Stretch upper/lower smoothly around eye line while tapering near chin so neck seat stays closed
        const dy = ry - (-0.006);
        const chinGuard = balance.faceLength < 0 ? smooth(-0.118, -0.072, ry) : 1;
        const w = (smooth(-0.118, -0.085, ry) * (0.35 + 0.65 * frontMask) + (1 - frontMask) * smooth(0.01, 0.09, ry) * 0.3) * chinGuard;
        y += dy * balance.faceLength * 0.14 * clamp(w, 0, 1);
      }
      if (balance.faceDepth !== 0) {
        const w = smooth(-0.10, 0.0, ry) * (0.45 + 0.55 * frontMask);
        z += rz * balance.faceDepth * 0.14 * w;
      }
      if (balance.foreheadHeight !== 0) {
        const w = smooth(0.016, 0.088, ry) * smooth(-0.04, 0.05, rz);
        y += balance.foreheadHeight * 0.020 * w;
      }
      if (balance.foreheadAngle !== 0) {
        const w = smooth(0.018, 0.085, ry) * gauss(absX, 0, 0.062) * frontMask;
        // Positive = sloped back more, negative = steeper upright forehead
        z -= balance.foreheadAngle * 0.012 * w;
      }
      if (balance.templeWidth !== 0) {
        const w = gauss(ry, 0.036, 0.034) * smooth(0.028, 0.065, absX) * smooth(-0.02, 0.05, rz);
        x += signX * balance.templeWidth * 0.013 * w;
      }
      if (balance.midfaceHeight !== 0) {
        // Shifts nose base, mouth, and lower face relative to eye line
        const w = smooth(-0.008, -0.052, ry) * smooth(-0.02, 0.05, rz);
        y -= balance.midfaceHeight * 0.015 * w;
      }
      if (balance.midfaceProjection !== 0) {
        const w = gauss(ry, -0.036, 0.034) * gauss(absX, 0, 0.052) * smooth(0.015, 0.075, rz);
        z += balance.midfaceProjection * 0.014 * w;
      }
      if (balance.lowerFaceHeight !== 0) {
        // Guard negative shortening near the chin bottom so no gap opens above the neck ring
        const chinSeatGuard = balance.lowerFaceHeight < 0 ? smooth(-0.116, -0.078, ry) : 1;
        const w = smooth(-0.056, -0.106, ry) * smooth(-0.01, 0.055, rz) * chinSeatGuard;
        y -= balance.lowerFaceHeight * 0.014 * w;
      }

      // =================================================================
      // 2. ORBITS & EYES (strictly isolated around eye socket & lid loops)
      // =================================================================
      const eyeCenterX = 0.031;
      const eyeCenterY = -0.006;
      const eyeMask =
        gauss(absX, eyeCenterX, 0.022) *
        gauss(ry, eyeCenterY, 0.018) *
        smooth(0.048, 0.070, rz);
      const lidMask =
        gauss(absX, eyeCenterX, 0.019) *
        gauss(ry, eyeCenterY, 0.011) *
        smooth(0.056, 0.073, rz);
      const dxEye = absX - eyeCenterX;
      const dyEye = ry - eyeCenterY;

      if (eyeMask > 0.002) {
        if (eyes.spacing !== 0) {
          x += signX * eyes.spacing * 0.0085 * eyeMask;
        }
        if (eyes.height !== 0) {
          y += eyes.height * 0.009 * eyeMask;
        }
        if (eyes.depth !== 0) {
          z += eyes.depth * 0.009 * eyeMask;
        }
        if (eyes.socketDepth !== 0) {
          // Gently recess/lift orbital cavity with broad smooth cheek-blended falloff (no hard step)
          const cavity = gauss(absX, eyeCenterX, 0.020) * gauss(ry, eyeCenterY, 0.017) * smooth(0.052, 0.072, rz);
          z -= eyes.socketDepth * 0.0085 * cavity;
        }
        if (eyes.width !== 0) {
          x += signX * dxEye * eyes.width * 0.42 * eyeMask;
        }
        if (eyes.apertureHeight !== 0) {
          y += dyEye * eyes.apertureHeight * 0.65 * lidMask;
        }
        if (eyes.tilt !== 0) {
          // Positive = upturned outer corner, downturned inner corner
          const tNorm = clamp(dxEye / 0.014, -1.2, 1.2);
          y += tNorm * eyes.tilt * 0.0065 * eyeMask;
        }
        if (eyes.innerCornerY !== 0) {
          const innerW = gauss(absX, 0.017, 0.010) * gauss(ry, -0.007, 0.011) * smooth(0.060, 0.074, rz);
          y += eyes.innerCornerY * 0.0065 * innerW;
        }
        if (eyes.outerCornerY !== 0) {
          const outerW = gauss(absX, 0.044, 0.011) * gauss(ry, -0.007, 0.012) * smooth(0.054, 0.070, rz);
          y += eyes.outerCornerY * 0.007 * outerW;
        }
        if (eyes.upperLidFullness !== 0) {
          const upperLidW = gauss(ry, 0.0005, 0.0075) * gauss(absX, eyeCenterX, 0.017) * smooth(0.058, 0.074, rz);
          z += eyes.upperLidFullness * 0.006 * upperLidW;
          y += eyes.upperLidFullness * 0.0018 * upperLidW;
        }
        if (eyes.lowerLidFullness !== 0) {
          // Flow lower-lid fullness smoothly into upper cheek instead of forming a tight second ridge
          const lowerLidW = gauss(ry, -0.014, 0.0115) * gauss(absX, eyeCenterX, 0.020) * smooth(0.055, 0.073, rz);
          z += eyes.lowerLidFullness * 0.0038 * lowerLidW;
          y -= eyes.lowerLidFullness * 0.0014 * lowerLidW;
        }
      }
      if (eyes.browRidgeHeight !== 0) {
        const browW = gauss(ry, 0.016, 0.012) * gauss(absX, 0.028, 0.028) * smooth(0.052, 0.082, rz);
        y += eyes.browRidgeHeight * 0.009 * browW;
      }

      // =================================================================
      // 3. NOSE (independent bridge, tip, wing, nostril, base & columella)
      // =================================================================
      const noseWholeW = gauss(absX, 0, 0.019) * smooth(-0.058, -0.042, ry) * smooth(-0.004, -0.020, ry) * smooth(0.076, 0.095, rz);
      const bridgeW = gauss(absX, 0, 0.013) * gauss(ry, -0.022, 0.015) * smooth(0.082, 0.098, rz);
      const midBridgeW = gauss(absX, 0, 0.011) * gauss(ry, -0.027, 0.010) * smooth(0.088, 0.104, rz);
      const tipW = gauss(absX, 0, 0.014) * gauss(ry, -0.039, 0.012) * smooth(0.088, 0.108, rz);
      const wingW = gauss(absX, 0.014, 0.009) * gauss(ry, -0.045, 0.009) * smooth(0.079, 0.095, rz);
      const baseW = gauss(absX, 0, 0.018) * gauss(ry, -0.048, 0.0085) * smooth(0.079, 0.096, rz);
      const columellaW = gauss(absX, 0, 0.007) * gauss(ry, -0.048, 0.006) * smooth(0.085, 0.097, rz);

      if (noseWholeW > 0.001 || bridgeW > 0.001 || tipW > 0.001 || wingW > 0.001) {
        if (nose.bridgeWidth !== 0) {
          x += rx * nose.bridgeWidth * 0.55 * bridgeW;
        }
        if (nose.bridgeLength !== 0) {
          // Moves nose tip + wings down/up relative to bridge root without crossing bridge
          const lowerNoseW = gauss(absX, 0, 0.020) * smooth(-0.018, -0.036, ry) * smooth(-0.060, -0.046, ry) * smooth(0.076, 0.096, rz);
          y -= nose.bridgeLength * 0.008 * lowerNoseW;
        }
        if (nose.bridgeHeight !== 0) {
          y += nose.bridgeHeight * 0.0055 * bridgeW;
        }
        if (nose.bridgeDepth !== 0) {
          z += nose.bridgeDepth * 0.011 * bridgeW;
        }
        if (nose.bridgeProfile !== 0) {
          // Convex Roman hump (+1) vs concave ski-slope (-1)
          z += nose.bridgeProfile * 0.008 * midBridgeW;
        }
        if (nose.tipWidth !== 0) {
          x += rx * nose.tipWidth * 0.65 * tipW;
        }
        if (nose.tipHeight !== 0) {
          y += nose.tipHeight * 0.005 * tipW;
        }
        if (nose.tipProjection !== 0) {
          z += nose.tipProjection * 0.015 * tipW;
        }
        if (nose.tipRotation !== 0) {
          // Upturned tips lift slightly and tuck forward edge; downturned droop
          y += nose.tipRotation * 0.0045 * tipW;
          z -= nose.tipRotation * 0.0025 * tipW;
          y += nose.tipRotation * 0.002 * columellaW;
        }
        if (nose.wingWidth !== 0) {
          x += signX * nose.wingWidth * 0.0075 * wingW;
        }
        if (nose.wingFlare !== 0) {
          x += signX * nose.wingFlare * 0.0045 * wingW;
          z -= nose.wingFlare * 0.003 * wingW;
          y += nose.wingFlare * 0.0022 * wingW;
        }
        if (nose.nostrilHeight !== 0) {
          y += nose.nostrilHeight * 0.0055 * wingW;
        }
        if (nose.baseHeight !== 0) {
          y += nose.baseHeight * 0.007 * baseW;
        }
        if (nose.columellaDepth !== 0) {
          z += nose.columellaDepth * 0.009 * columellaW;
          y -= nose.columellaDepth * 0.003 * columellaW;
        }
      }

      // =================================================================
      // 4. MOUTH & LIPS (independent position, width, tilt, upper/lower)
      // =================================================================
      const mouthMask =
        gauss(absX, 0, 0.032) *
        gauss(ry, -0.0725, 0.016) *
        smooth(0.066, 0.088, rz);
      const upperLipW =
        gauss(absX, 0, 0.025) *
        gauss(ry, -0.0665, 0.008) *
        smooth(0.072, 0.094, rz);
      const lowerLipW =
        gauss(absX, 0, 0.024) *
        gauss(ry, -0.077, 0.009) *
        smooth(0.072, 0.092, rz);
      const philtrumW =
        gauss(absX, 0, 0.016) *
        gauss(ry, -0.059, 0.009) *
        smooth(0.072, 0.092, rz);
      const cornerW =
        gauss(absX, 0.022, 0.011) *
        gauss(ry, -0.072, 0.011) *
        smooth(0.068, 0.086, rz);
      const cupidW =
        gauss(absX, 0, 0.009) *
        gauss(ry, -0.0655, 0.007) *
        smooth(0.076, 0.096, rz);

      if (mouthMask > 0.001 || philtrumW > 0.001) {
        if (mouth.width !== 0) {
          x += rx * mouth.width * 0.36 * mouthMask;
        }
        if (mouth.positionY !== 0) {
          y += mouth.positionY * 0.010 * mouthMask;
        }
        if (mouth.positionZ !== 0) {
          z += mouth.positionZ * 0.011 * mouthMask;
        }
        if (mouth.cornerTilt !== 0) {
          y += mouth.cornerTilt * 0.0075 * cornerW;
        }
        if (mouth.philtrumLength !== 0) {
          // Moves mouth + upper lip lower without stretching nose base
          y -= mouth.philtrumLength * 0.009 * (mouthMask + 0.45 * philtrumW);
        }
        if (mouth.upperThickness !== 0) {
          y += mouth.upperThickness * 0.0055 * upperLipW;
          z += mouth.upperThickness * 0.003 * upperLipW;
        }
        if (mouth.upperProjection !== 0) {
          z += mouth.upperProjection * 0.011 * upperLipW;
        }
        if (mouth.lowerThickness !== 0) {
          y -= mouth.lowerThickness * 0.006 * lowerLipW;
          z += mouth.lowerThickness * 0.0035 * lowerLipW;
        }
        if (mouth.lowerProjection !== 0) {
          z += mouth.lowerProjection * 0.012 * lowerLipW;
        }
        if (mouth.bowDepth !== 0) {
          y += mouth.bowDepth * 0.0038 * cupidW;
          z += mouth.bowDepth * 0.004 * cupidW;
        }
        if (mouth.seamCurve !== 0) {
          const arc = 1 - clamp(Math.pow(absX / 0.024, 2), 0, 1);
          y -= mouth.seamCurve * 0.0045 * (arc - 0.35) * mouthMask;
        }
      }
      if (mouth.chinGap !== 0) {
        const belowMouthW = smooth(-0.076, -0.104, ry) * gauss(absX, 0, 0.036) * smooth(0.038, 0.080, rz);
        y -= mouth.chinGap * 0.012 * belowMouthW;
      }

      // =================================================================
      // 5. CHEEK, JAW & CHIN STRUCTURE
      // =================================================================
      const cheekBoneW =
        gauss(absX, 0.044, 0.022) *
        gauss(ry, -0.025, 0.020) *
        smooth(0.020, 0.068, rz);
      const cheekVolW =
        gauss(absX, 0.040, 0.022) *
        gauss(ry, -0.048, 0.024) *
        smooth(0.018, 0.066, rz);
      const jawFlankW =
        gauss(ry, -0.072, 0.028) *
        smooth(0.020, 0.056, absX) *
        smooth(-0.010, 0.048, rz);
      const jawAngleW =
        gauss(ry, -0.076, 0.022) *
        gauss(absX, 0.052, 0.020) *
        gauss(rz, 0.024, 0.028);
      const chinW =
        smooth(-0.086, -0.106, ry) *
        gauss(absX, 0, 0.036) *
        smooth(0.030, 0.082, rz);
      const chinTipW =
        smooth(-0.095, -0.112, ry) *
        gauss(absX, 0, 0.018) *
        smooth(0.048, 0.086, rz);

      if (structure.cheekboneHeight !== 0) {
        y += structure.cheekboneHeight * 0.010 * cheekBoneW;
      }
      if (structure.cheekboneWidth !== 0) {
        x += signX * structure.cheekboneWidth * 0.012 * cheekBoneW;
      }
      if (structure.cheekboneProjection !== 0) {
        z += structure.cheekboneProjection * 0.012 * cheekBoneW;
      }
      if (structure.cheekVolume !== 0) {
        x += signX * structure.cheekVolume * 0.011 * cheekVolW;
        z += structure.cheekVolume * 0.009 * cheekVolW;
      }
      if (structure.jawWidth !== 0) {
        x += signX * structure.jawWidth * 0.014 * jawFlankW;
      }
      if (structure.jawAngle !== 0) {
        // Sharper gonial angle drops & pushes corner outward; softer tucks up/in
        y -= structure.jawAngle * 0.010 * jawAngleW;
        x += signX * structure.jawAngle * 0.007 * jawAngleW;
      }
      if (structure.jawDepth !== 0) {
        z += structure.jawDepth * 0.012 * jawFlankW;
      }
      if (structure.chinWidth !== 0) {
        x += rx * structure.chinWidth * 0.38 * chinW;
      }
      if (structure.chinHeight !== 0) {
        y -= structure.chinHeight * 0.014 * chinW;
      }
      if (structure.chinProjection !== 0) {
        z += structure.chinProjection * 0.014 * chinW;
      }
      if (structure.chinRoundness !== 0) {
        // Positive = rounder/fuller lower tip, negative = crisper flat/square point
        y -= structure.chinRoundness * 0.006 * chinTipW;
        z += structure.chinRoundness * 0.004 * chinTipW;
        x -= rx * structure.chinRoundness * 0.22 * (chinW - chinTipW * 0.4);
      }

      // =================================================================
      // 6. EARS (strictly isolated outside cheek/cranium attachment)
      // =================================================================
      const earW =
        smooth(0.064, 0.072, absX) *
        gauss(ry, -0.016, 0.036) *
        gauss(rz, -0.014, 0.028);
      if (earW > 0.002) {
        const earMidY = -0.016;
        const earMidZ = -0.012;
        if (ears.positionY !== 0) {
          y += ears.positionY * 0.010 * earW;
        }
        if (ears.width !== 0) {
          z += (rz - earMidZ) * ears.width * 0.32 * earW;
        }
        if (ears.height !== 0) {
          y += (ry - earMidY) * ears.height * 0.35 * earW;
        }
        if (ears.outwardAngle !== 0) {
          const flare = smooth(-0.002, -0.032, rz);
          x += signX * ears.outwardAngle * 0.013 * earW * (0.45 + 0.55 * flare);
        }
        if (ears.lobeShape !== 0) {
          const lobeW = earW * smooth(-0.025, -0.048, ry);
          y -= ears.lobeShape * 0.007 * lobeW;
          x += signX * ears.lobeShape * 0.003 * lobeW;
        }
      }

      // Safety keep upper cranium gently continuous with forehead edits
      if (upperFaceMask > 0.99 && balance.foreheadHeight === 0) {
        // no-op anchor kept for clarity
      }

      out[i * 3] = x;
      out[i * 3 + 1] = y;
      out[i * 3 + 2] = z;
    }
  }

  // =================================================================
  // 7. EXPLICIT SPARSE VERTEX DELTAS (signature-gated, boundary-locked)
  // =================================================================
  let appliedDeltaCount = 0;
  const editWarnings: string[] = [];
  const edits = faceShape.vertexEdits?.[options.mode];
  if (edits) {
    const val = validateFaceVertexEdits(edits, info);
    editWarnings.push(...val.warnings);
    if (val.compatible) {
      for (const d of val.acceptedDeltas) {
        const o = d.vertexId * 3;
        out[o] += d.dx;
        out[o + 1] += d.dy;
        out[o + 2] += d.dz;
        appliedDeltaCount++;
      }
    }
  }

  return { pos: out, info, appliedDeltaCount, editWarnings };
}
