import * as THREE from 'three';
import { computeBoneRestWorldPositions } from '../rig/canonicalRig';
import type { CanonicalBoneName, ProceduralBody, ProportionsConfig } from '../schema/characterSchema';

export const BODY_REGION_IDS = [
  'pelvis',
  'waist',
  'chest',
  'neck',
  'head',
  'shoulder.L',
  'shoulder.R',
  'upperArm.L',
  'upperArm.R',
  'lowerArm.L',
  'lowerArm.R',
  'hand.L',
  'hand.R',
  'upperLeg.L',
  'upperLeg.R',
  'lowerLeg.L',
  'lowerLeg.R',
  'foot.L',
  'foot.R',
] as const;

export type BodyRegionId = (typeof BODY_REGION_IDS)[number];

export const BODY_JOINT_IDS = [
  'upperArm.L',
  'upperArm.R',
  'lowerArm.L',
  'lowerArm.R',
  'hand.L',
  'hand.R',
  'upperLeg.L',
  'upperLeg.R',
  'lowerLeg.L',
  'lowerLeg.R',
  'foot.L',
  'foot.R',
] as const;

export type BodyJointId = (typeof BODY_JOINT_IDS)[number];

export type Vec3Tuple = [number, number, number];

export interface RegionFrame {
  id: BodyRegionId;
  bone: CanonicalBoneName;
  slot: string;
  start: Vec3Tuple;
  end: Vec3Tuple;
  length: number;
  /** Right-handed basis: across = normalize(cross(along, forward)), det([across, along, forward]) === +1. */
  across: Vec3Tuple;
  along: Vec3Tuple;
  forward: Vec3Tuple;
  neutralHalfWidthStart: number;
  neutralHalfWidthEnd: number;
  neutralHalfDepthStart: number;
  neutralHalfDepthEnd: number;
  isFoot: boolean;
}

const PROFILE_FACTORS: Record<
  ProceduralBody['profile'],
  { trunk: number; limbs: number; head: number; waist: number; hips: number }
> = {
  neutral: { trunk: 1, limbs: 1, head: 1, waist: 1, hips: 1 },
  vanguard: { trunk: 1.18, limbs: 1.13, head: 0.94, waist: 1, hips: 1 },
  specter: { trunk: 0.94, limbs: 0.89, head: 1.06, waist: 1, hips: 1 },
  hourglass: { trunk: 0.98, limbs: 0.91, head: 1.07, waist: 0.74, hips: 1.17 },
};

function sub3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot3(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function len3(v: Vec3Tuple): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function normalize3(v: Vec3Tuple): Vec3Tuple {
  const l = len3(v);
  if (l < 1e-9) return [0, 1, 0];
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Construct an explicitly right-handed orthonormal frame (across, along, forward)
 * from proximal->distal endpoints and a depth reference (+Z upright, +Y foot).
 */
export function buildRightHandedFrame(
  start: Vec3Tuple,
  end: Vec3Tuple,
  depthRef: Vec3Tuple,
): { length: number; across: Vec3Tuple; along: Vec3Tuple; forward: Vec3Tuple } {
  const delta = sub3(end, start);
  const length = Math.max(1e-6, len3(delta));
  const along: Vec3Tuple = [delta[0] / length, delta[1] / length, delta[2] / length];

  const d = dot3(depthRef, along);
  let projForward: Vec3Tuple = [
    depthRef[0] - along[0] * d,
    depthRef[1] - along[1] * d,
    depthRef[2] - along[2] * d,
  ];
  if (len3(projForward) < 1e-5) {
    const fallback: Vec3Tuple = Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const fd = dot3(fallback, along);
    projForward = [
      fallback[0] - along[0] * fd,
      fallback[1] - along[1] * fd,
      fallback[2] - along[2] * fd,
    ];
  }
  const forward = normalize3(projForward);
  // cross(along, forward) gives across such that cross(across, along) === forward (det === +1)
  const across = normalize3(cross3(along, forward));
  return { length, across, along, forward };
}

export function frameDeterminant(f: Pick<RegionFrame, 'across' | 'along' | 'forward'>): number {
  return dot3(cross3(f.across, f.along), f.forward);
}

export function mirrorSideId<T extends string>(id: T): T {
  if (id.endsWith('.L')) return `${id.slice(0, -2)}.R` as T;
  if (id.endsWith('.R')) return `${id.slice(0, -2)}.L` as T;
  return id;
}

export function mirrorPointX(p: Vec3Tuple): Vec3Tuple {
  return [-p[0], p[1], p[2]];
}

export function resolveRegionPoint(
  frame: RegionFrame,
  t: number,
  uMeters: number,
  vMeters: number,
): Vec3Tuple {
  const s = Math.max(0, Math.min(1, t));
  const cx = frame.start[0] + (frame.end[0] - frame.start[0]) * s;
  const cy = frame.start[1] + (frame.end[1] - frame.start[1]) * s;
  const cz = frame.start[2] + (frame.end[2] - frame.start[2]) * s;
  return [
    cx + frame.across[0] * uMeters + frame.forward[0] * vMeters,
    cy + frame.across[1] * uMeters + frame.forward[1] * vMeters,
    cz + frame.across[2] * uMeters + frame.forward[2] * vMeters,
  ];
}

export function resolveBodyRegionFrames(
  proportions: ProportionsConfig,
  profile: ProceduralBody['profile'] = 'neutral',
): Record<BodyRegionId, RegionFrame> {
  const pose = computeBoneRestWorldPositions(proportions);
  const shape = PROFILE_FACTORS[profile];
  const torso = proportions.bulk * proportions.torsoBulk * shape.trunk;
  const arm = proportions.bulk * proportions.armThickness * shape.limbs;
  const leg = proportions.bulk * proportions.legThickness * shape.limbs;
  const head = proportions.headScale * shape.head;

  const pt = (bone: CanonicalBoneName, ox = 0, oy = 0, oz = 0): Vec3Tuple => {
    const v = pose[bone];
    return [v.x + ox, v.y + oy, v.z + oz];
  };

  const out = {} as Record<BodyRegionId, RegionFrame>;
  const register = (
    id: BodyRegionId,
    bone: CanonicalBoneName,
    slot: string,
    start: Vec3Tuple,
    end: Vec3Tuple,
    rStart: number,
    rEnd: number,
    depthRatio: number,
    isFoot = false,
  ) => {
    const basis = buildRightHandedFrame(start, end, isFoot ? [0, 1, 0] : [0, 0, 1]);
    out[id] = {
      id,
      bone,
      slot,
      start,
      end,
      length: basis.length,
      across: basis.across,
      along: basis.along,
      forward: basis.forward,
      neutralHalfWidthStart: rStart,
      neutralHalfWidthEnd: rEnd,
      neutralHalfDepthStart: rStart * depthRatio,
      neutralHalfDepthEnd: rEnd * depthRatio,
      isFoot,
    };
  };

  register(
    'pelvis',
    'hips',
    'pelvis',
    pt('hips', 0, -0.078, 0),
    pt('hips', 0, 0.082, 0),
    0.132 * torso * proportions.hipWidth * shape.hips,
    0.155 * torso * proportions.hipWidth * shape.hips,
    0.68,
  );
  register(
    'waist',
    'spine',
    'torso',
    pt('hips', 0, 0.055, 0),
    pt('chest', 0, 0.015, 0),
    0.125 * torso * shape.waist,
    0.172 * torso,
    0.62,
  );
  register(
    'chest',
    'chest',
    'torso',
    pt('chest'),
    pt('neck', 0, -0.018, 0),
    0.172 * torso,
    0.135 * torso * proportions.shoulderWidth,
    0.65,
  );
  register(
    'neck',
    'neck',
    'neck',
    pt('neck', 0, -0.045, 0),
    pt('head', 0, 0.046 * head, 0),
    0.058 * head,
    0.048 * head,
    0.92,
  );
  register(
    'head',
    'head',
    'head',
    pt('head', 0, 0.025 * head, 0.008 * head),
    pt('head', 0, 0.13 * head, 0),
    0.087 * head,
    0.102 * head,
    0.88,
  );

  for (const side of ['L', 'R'] as const) {
    const clavicle = pt(`shoulder.${side}`);
    const shoulder = pt(`upperArm.${side}`);
    const elbow = pt(`lowerArm.${side}`);
    const wrist = pt(`hand.${side}`);
    const hip = pt(`upperLeg.${side}`);
    const knee = pt(`lowerLeg.${side}`);
    const ankle = pt(`foot.${side}`);

    register(
      `shoulder.${side}`,
      `shoulder.${side}`,
      'shoulderJoint',
      clavicle,
      shoulder,
      0.064 * torso,
      0.082 * arm,
      0.86,
    );
    register(
      `upperArm.${side}`,
      `upperArm.${side}`,
      'upperArm',
      shoulder,
      elbow,
      0.087 * arm,
      0.058 * arm,
      0.89,
    );
    register(
      `lowerArm.${side}`,
      `lowerArm.${side}`,
      'lowerArm',
      elbow,
      wrist,
      0.057 * arm,
      0.041 * arm,
      0.93,
    );

    const armDir = new THREE.Vector3(...wrist).sub(new THREE.Vector3(...elbow)).normalize();
    const handTipVec = new THREE.Vector3(...wrist).addScaledVector(armDir, 0.11 * proportions.handScale);
    register(
      `hand.${side}`,
      `hand.${side}`,
      'hand',
      wrist,
      [handTipVec.x, handTipVec.y, handTipVec.z],
      0.046 * proportions.handScale,
      0.038 * proportions.handScale,
      0.76,
    );

    register(
      `upperLeg.${side}`,
      `upperLeg.${side}`,
      'upperLeg',
      hip,
      knee,
      0.103 * leg,
      0.064 * leg,
      0.88,
    );
    register(
      `lowerLeg.${side}`,
      `lowerLeg.${side}`,
      'lowerLeg',
      knee,
      ankle,
      0.065 * leg,
      0.041 * leg,
      0.95,
    );
    register(
      `foot.${side}`,
      `foot.${side}`,
      'foot',
      [ankle[0], 0.056 * proportions.footScale, -0.037 * proportions.footScale],
      [ankle[0], 0.048 * proportions.footScale, 0.122 * proportions.footScale],
      0.064 * proportions.footScale,
      0.057 * proportions.footScale,
      0.84,
      true,
    );
  }

  return out;
}
