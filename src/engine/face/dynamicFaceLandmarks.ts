import type {
  EvaluatedHeadLandmark,
  HeadLandmarkName,
} from '../head/headLandmarks';
import {
  EMOTIONS,
  type FaceDocument,
  type FacePart,
} from './dynamicFaceSchema';

export type LandmarkPinRecord = Record<HeadLandmarkName, EvaluatedHeadLandmark>;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Convert a head-local meter delta into DynamicFace domain units. */
function meterDeltaToFace(
  doc: FaceDocument,
  active: EvaluatedHeadLandmark,
  rest: EvaluatedHeadLandmark,
): [number, number] {
  const sx = doc.faceScale[0] || 0.066;
  const sy = doc.faceScale[1] || 0.072;
  return [
    (active.surfacePoint.x - rest.surfacePoint.x) / sx,
    (active.surfacePoint.y - rest.surfacePoint.y) / sy,
  ];
}

function addPos(part: FacePart, dx: number, dy: number): void {
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
  const nPos = part.poses.neutral.transform.position;
  part.poses.neutral.transform.position = [nPos[0] + dx, nPos[1] + dy];
  for (const emo of EMOTIONS) {
    if (emo === 'neutral') continue;
    const ov = part.poses[emo];
    if (ov?.transform?.position) {
      ov.transform.position = [ov.transform.position[0] + dx, ov.transform.position[1] + dy];
    }
  }
}

function addRotDeg(part: FacePart, dDeg: number): void {
  if (Math.abs(dDeg) < 1e-4) return;
  part.poses.neutral.transform.rotation += dDeg;
  for (const emo of EMOTIONS) {
    if (emo === 'neutral') continue;
    const ov = part.poses[emo];
    if (ov?.transform?.rotation !== undefined) {
      ov.transform.rotation += dDeg;
    }
  }
}

function mulScale(part: FacePart, mulX: number, mulY: number): void {
  if (Math.abs(mulX - 1) < 1e-4 && Math.abs(mulY - 1) < 1e-4) return;
  const ns = part.poses.neutral.transform.scale;
  part.poses.neutral.transform.scale = [
    Math.max(0.25, ns[0] * mulX),
    Math.max(0.25, ns[1] * mulY),
  ];
  for (const emo of EMOTIONS) {
    if (emo === 'neutral') continue;
    const ov = part.poses[emo];
    if (ov?.transform?.scale) {
      ov.transform.scale = [
        Math.max(0.25, ov.transform.scale[0] * mulX),
        Math.max(0.25, ov.transform.scale[1] * mulY),
      ];
    }
  }
}

function adjustMouthState(
  part: FacePart,
  dLiftL: number,
  dLiftR: number,
  widthMul: number,
  fullnessMul: number,
  dArch: number,
): void {
  const nMouth = part.poses.neutral.mouth;
  if (!nMouth) return;
  nMouth.cornerLiftL = clamp(nMouth.cornerLiftL + dLiftL, -1.5, 1.5);
  nMouth.cornerLiftR = clamp(nMouth.cornerLiftR + dLiftR, -1.5, 1.5);
  nMouth.width = clamp(nMouth.width * widthMul, 0.4, 1.8);
  nMouth.fullness = clamp(nMouth.fullness * fullnessMul, 0.3, 2.0);
  nMouth.curveArch = clamp(nMouth.curveArch + dArch, -1.5, 1.5);

  for (const emo of EMOTIONS) {
    if (emo === 'neutral') continue;
    const m = part.poses[emo]?.mouth;
    if (!m) continue;
    if (m.cornerLiftL !== undefined) m.cornerLiftL = clamp(m.cornerLiftL + dLiftL, -1.5, 1.5);
    if (m.cornerLiftR !== undefined) m.cornerLiftR = clamp(m.cornerLiftR + dLiftR, -1.5, 1.5);
    if (m.width !== undefined) m.width = clamp(m.width * widthMul, 0.4, 1.8);
    if (m.fullness !== undefined) m.fullness = clamp(m.fullness * fullnessMul, 0.3, 2.0);
    if (m.curveArch !== undefined) m.curveArch = clamp(m.curveArch + dArch, -1.5, 1.5);
  }
}

function eyeTiltDeg(inner: EvaluatedHeadLandmark, outer: EvaluatedHeadLandmark): number {
  const dx = Math.abs(outer.surfacePoint.x - inner.surfacePoint.x);
  const dy = outer.surfacePoint.y - inner.surfacePoint.y;
  return (Math.atan2(dy, Math.max(1e-4, dx)) * 180) / Math.PI;
}

export interface LandmarkBindingDiagnostics {
  mouthDeltaFace: [number, number];
  mouthLiftDelta: [number, number];
  mouthWidthMul: number;
  mouthFullnessMul: number;
  eyeDeltaFace: { l: [number, number]; r: [number, number] };
  eyeTiltDeltaDeg: { l: number; r: number };
  eyeScale: { l: [number, number]; r: [number, number] };
  appliedPartIds: string[];
}

/**
 * Bind a FaceDocument directly to evaluated deformed head landmarks so moving
 * pins (or morphing chin length, jaw width, cheekbone, lip fullness, head mode,
 * or subdiv detail) drives the ACTUAL rendered mouth seam, both lip surfaces,
 * lids, lashes, iris clipping, brows, and nose!
 *
 * When `activePins` matches `restPins`, every delta is strictly zero so the
 * curated rest portrait is preserved pixel-for-pixel.
 */
export function bindFaceDocumentToHeadLandmarks(
  baseDoc: FaceDocument,
  activePins: LandmarkPinRecord,
  restPins: LandmarkPinRecord,
): { document: FaceDocument; diagnostics: LandmarkBindingDiagnostics } {
  const doc = structuredClone(baseDoc);
  const sy = doc.faceScale[1] || 0.072;
  const appliedPartIds: string[] = [];

  // -----------------------------------------------------------------------
  // 1. MOUTH: center + corner lifts + width + fullness from 5 mouth pins
  // -----------------------------------------------------------------------
  const mC = activePins.mouth_center;
  const mL = activePins.mouth_corner_l;
  const mR = activePins.mouth_corner_r;
  const mU = activePins.mouth_upper_center;
  const mD = activePins.mouth_lower_center;

  const rC = restPins.mouth_center;
  const rL = restPins.mouth_corner_l;
  const rR = restPins.mouth_corner_r;
  const rU = restPins.mouth_upper_center;
  const rD = restPins.mouth_lower_center;

  const [mdx, mdy] = meterDeltaToFace(doc, mC, rC);

  // Measure corner lift deltas relative to the mouth center (drives seam & BOTH lip bands!)
  const restSpanX = Math.max(0.008, Math.abs(rR.surfacePoint.x - rL.surfacePoint.x));
  const liveSpanX = Math.max(0.006, Math.abs(mR.surfacePoint.x - mL.surfacePoint.x));
  const widthMul = clamp(liveSpanX / restSpanX, 0.55, 1.75);

  const restLipH = Math.max(0.004, Math.abs(rU.surfacePoint.y - rD.surfacePoint.y));
  const liveLipH = Math.max(0.002, Math.abs(mU.surfacePoint.y - mD.surfacePoint.y));
  const fullnessMul = clamp(liveLipH / restLipH, 0.45, 1.85);

  // Find primary mouth controller (drives shared seam, upper lip, lower lip, interior, highlight)
  const mouthCtrl = doc.parts.find(
    (p) => (p.role === 'mouth' || p.id === 'vesper_lips' || p.id === 'vh_grin_bg') && Boolean(p.poses.neutral.mouth),
  );
  const ryFace = mouthCtrl?.primitiveParams.ry ?? 0.076;
  const liftScale = 1 / Math.max(0.02, ryFace * 0.58);

  const dRelL_m = (mL.surfacePoint.y - mC.surfacePoint.y) - (rL.surfacePoint.y - rC.surfacePoint.y);
  const dRelR_m = (mR.surfacePoint.y - mC.surfacePoint.y) - (rR.surfacePoint.y - rC.surfacePoint.y);
  const dLiftL = clamp((dRelL_m / sy) * liftScale, -1.25, 1.25);
  const dLiftR = clamp((dRelR_m / sy) * liftScale, -1.25, 1.25);

  // Horizontal shift if both corners moved laterally asymmetrically
  const rMidX = (rL.surfacePoint.x + rR.surfacePoint.x) * 0.5;
  const mMidX = (mL.surfacePoint.x + mR.surfacePoint.x) * 0.5;
  const midShiftX = ((mMidX - mC.surfacePoint.x) - (rMidX - rC.surfacePoint.x)) / (doc.faceScale[0] || 0.066);
  const dArch = (dLiftL + dLiftR) * 0.14;

  const mouthParts = doc.parts.filter(
    (p) =>
      p.id === mouthCtrl?.id ||
      p.role === 'mouth' ||
      p.role === 'mouth_lower' ||
      p.role === 'mouth_line' ||
      p.role === 'mouth_interior' ||
      p.role === 'mouth_highlight' ||
      p.id === 'vh_teeth' ||
      p.id === 'vh_grin_lower',
  );
  for (const mp of mouthParts) {
    // Parts with mouthControllerPartId inherit transform from mouthCtrl in dynamicFaceRenderer;
    // avoid double-moving them!
    if (mp.primitiveParams.mouthControllerPartId) continue;
    addPos(mp, mdx + midShiftX * 0.65, mdy);
    if (mp.poses.neutral.mouth) {
      adjustMouthState(mp, dLiftL, dLiftR, widthMul, fullnessMul, dArch);
    }
    appliedPartIds.push(mp.id);
  }

  // -----------------------------------------------------------------------
  // 2. EYES: shared inner/outer/upper/lower frame drives sclera, aperture
  //    mask clipping, lid-locked lashes, iris, pupil, and catchlight!
  // -----------------------------------------------------------------------
  const eyeDeltaFace = { l: [0, 0] as [number, number], r: [0, 0] as [number, number] };
  const eyeTiltDeltaDeg = { l: 0, r: 0 };
  const eyeScale = { l: [1, 1] as [number, number], r: [1, 1] as [number, number] };

  for (const side of ['l', 'r'] as const) {
    const aIn = activePins[`eye_${side}_inner` as HeadLandmarkName];
    const aOut = activePins[`eye_${side}_outer` as HeadLandmarkName];
    const aUp = activePins[`eye_${side}_upper` as HeadLandmarkName];
    const aLo = activePins[`eye_${side}_lower` as HeadLandmarkName];

    const rIn = restPins[`eye_${side}_inner` as HeadLandmarkName];
    const rOut = restPins[`eye_${side}_outer` as HeadLandmarkName];
    const rUp = restPins[`eye_${side}_upper` as HeadLandmarkName];
    const rLo = restPins[`eye_${side}_lower` as HeadLandmarkName];

    const aMidX = (aIn.surfacePoint.x + aOut.surfacePoint.x) * 0.5;
    const aCornerY = (aIn.surfacePoint.y + aOut.surfacePoint.y) * 0.5;
    const aLidMidY = (aUp.surfacePoint.y + aLo.surfacePoint.y) * 0.5;
    const aMidY = aCornerY * 0.5 + aLidMidY * 0.5;
    const rMidX = (rIn.surfacePoint.x + rOut.surfacePoint.x) * 0.5;
    const rCornerY = (rIn.surfacePoint.y + rOut.surfacePoint.y) * 0.5;
    const rLidMidY = (rUp.surfacePoint.y + rLo.surfacePoint.y) * 0.5;
    const rMidY = rCornerY * 0.5 + rLidMidY * 0.5;

    const edx = (aMidX - rMidX) / (doc.faceScale[0] || 0.066);
    const edy = (aMidY - rMidY) / sy;
    eyeDeltaFace[side] = [edx, edy];

    const dTilt = clamp(eyeTiltDeg(aIn, aOut) - eyeTiltDeg(rIn, rOut), -28, 28);
    eyeTiltDeltaDeg[side] = dTilt;

    const rW = Math.max(0.008, Math.hypot(rOut.surfacePoint.x - rIn.surfacePoint.x, rOut.surfacePoint.y - rIn.surfacePoint.y));
    const aW = Math.max(0.005, Math.hypot(aOut.surfacePoint.x - aIn.surfacePoint.x, aOut.surfacePoint.y - aIn.surfacePoint.y));
    const rH = Math.max(0.004, Math.abs(rUp.surfacePoint.y - rLo.surfacePoint.y));
    const aH = Math.max(0.002, Math.abs(aUp.surfacePoint.y - aLo.surfacePoint.y));
    const sX = clamp(aW / rW, 0.55, 1.65);
    const sY = clamp(aH / rH, 0.45, 1.95);
    eyeScale[side] = [sX, sY];

    // Sclera drives aperture mask + upper/lower lid lashes automatically!
    const sclera = doc.parts.find(
      (p) => p.id === `vesper_sclera_${side}` || p.id === `vh_sclera_${side}`,
    );
    if (sclera) {
      addPos(sclera, edx, edy);
      addRotDeg(sclera, side === 'l' ? -dTilt : dTilt);
      mulScale(sclera, sX, sY);
      appliedPartIds.push(sclera.id);
    }

    // Move iris, pupil, catchlight, and any lower spike accent with the eye frame midpoint
    // Gently scale iris/pupil/glint with aperture so wide-eyed recipes stay expressive & balanced!
    const irisMul = clamp(sX * 0.45 + sY * 0.55, 0.80, 1.38);
    for (const prefix of ['vesper_iris_', 'vesper_pupil_', 'vesper_glint_', 'vh_iris_', 'vh_star_', 'vh_spike_']) {
      const part = doc.parts.find((p) => p.id === `${prefix}${side}`);
      if (!part) continue;
      addPos(part, edx, edy);
      mulScale(part, irisMul, irisMul);
      appliedPartIds.push(part.id);
    }

    // Also follow brow from the 3 brow pins!
    const bR = activePins[`brow_${side}_root` as HeadLandmarkName];
    const bP = activePins[`brow_${side}_peak` as HeadLandmarkName];
    const bT = activePins[`brow_${side}_tail` as HeadLandmarkName];
    const rbR = restPins[`brow_${side}_root` as HeadLandmarkName];
    const rbP = restPins[`brow_${side}_peak` as HeadLandmarkName];
    const rbT = restPins[`brow_${side}_tail` as HeadLandmarkName];

    const [bdx, bdy] = [
      (((bR.surfacePoint.x + bP.surfacePoint.x + bT.surfacePoint.x) -
        (rbR.surfacePoint.x + rbP.surfacePoint.x + rbT.surfacePoint.x)) / 3) / (doc.faceScale[0] || 0.066),
      (((bR.surfacePoint.y + bP.surfacePoint.y + bT.surfacePoint.y) -
        (rbR.surfacePoint.y + rbP.surfacePoint.y + rbT.surfacePoint.y)) / 3) / sy,
    ];
    const bTiltDelta = clamp(eyeTiltDeg(bR, bT) - eyeTiltDeg(rbR, rbT), -25, 25);
    const brow = doc.parts.find(
      (p) => p.id === `vesper_brow_${side}` || p.id === `vh_brow_${side}`,
    );
    if (brow) {
      addPos(brow, bdx, bdy);
      addRotDeg(brow, side === 'l' ? -bTiltDelta : bTiltDelta);
      appliedPartIds.push(brow.id);
    }
  }

  // -----------------------------------------------------------------------
  // 3. NOSE: follow average delta of nose_tip, nose_base & nose_bridge
  // -----------------------------------------------------------------------
  const [ntx, nty] = meterDeltaToFace(doc, activePins.nose_tip, restPins.nose_tip);
  const [nbx, nby] = meterDeltaToFace(doc, activePins.nose_base, restPins.nose_base);
  const [nrx, nry] = meterDeltaToFace(doc, activePins.nose_bridge, restPins.nose_bridge);
  const nose = doc.parts.find((p) => p.role === 'nose' || p.id === 'vesper_nose');
  if (nose) {
    addPos(nose, ntx * 0.55 + nbx * 0.30 + nrx * 0.15, nty * 0.55 + nby * 0.30 + nry * 0.15);
    appliedPartIds.push(nose.id);
  }

  return {
    document: doc,
    diagnostics: {
      mouthDeltaFace: [mdx, mdy],
      mouthLiftDelta: [dLiftL, dLiftR],
      mouthWidthMul: widthMul,
      mouthFullnessMul: fullnessMul,
      eyeDeltaFace,
      eyeTiltDeltaDeg,
      eyeScale,
      appliedPartIds,
    },
  };
}
