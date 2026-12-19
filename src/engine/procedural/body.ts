import * as THREE from 'three';
import {
  compileBodyGuideRecipe,
  type BodyCompileOptions,
  type CompiledBodyMotif,
  type ElbowContinuityMode,
  type KneeContinuityMode,
} from '../body/compiler';

export type { BodyCompileOptions, ElbowContinuityMode, KneeContinuityMode };
import type { BodyRegionId } from '../body/frames';
import type { BodyMaterialRole } from '../body/kernel';
import { fitAnimeHeadToBounds } from '../head/headMesh';
import { fitScalpHeadGeometry, type ScalpFrame } from '../hair/scalpGeometry';
import { computeBoneRestWorldPositions, type CanonicalRig } from '../rig/canonicalRig';
import {
  CANONICAL_BONES, ProceduralCorrectionSchema, type CanonicalBoneName, type ProceduralBody, type ProportionsConfig,
} from '../schema/characterSchema';
import { meshImplicitSurface } from './implicitSurface';

interface Region {
  bone: CanonicalBoneName;
  slot: string;
  start: THREE.Vector3;
  end: THREE.Vector3;
  basis: THREE.Quaternion;
  across: THREE.Vector3;
  along: THREE.Vector3;
  forward: THREE.Vector3;
  length: number;
  radiusStart: number;
  radiusEnd: number;
  depth: number;
}

const PROFILES = {
  neutral: { trunk: 1, limbs: 1, head: 1, waist: 1, hips: 1 },
  vanguard: { trunk: 1.18, limbs: 1.13, head: 0.94, waist: 1, hips: 1 },
  specter: { trunk: 0.94, limbs: 0.89, head: 1.06, waist: 1, hips: 1 },
  hourglass: { trunk: .98, limbs: .91, head: 1.07, waist: .74, hips: 1.17 },
};

const DETAIL = {
  isometric: { sides: 8, cell: 0.058 },
  smooth: { sides: 16, cell: 0.04 },
  closeup: { sides: 24, cell: 0.027 },
};

function defineRegions(body: ProceduralBody, p: ProportionsConfig): Region[] {
  const pose = computeBoneRestWorldPositions(p);
  const shape = PROFILES[body.profile];
  const torso = p.bulk * p.torsoBulk * shape.trunk;
  const arm = p.bulk * p.armThickness * shape.limbs;
  const leg = p.bulk * p.legThickness * shape.limbs;
  const head = p.headScale * shape.head;
  const offset = (bone: CanonicalBoneName, x: number, y: number, z: number) =>
    pose[bone].clone().add(new THREE.Vector3(x, y, z));
  const regions: Region[] = [];

  function add(bone: CanonicalBoneName, slot: string, start: THREE.Vector3, end: THREE.Vector3,
    radiusStart: number, radiusEnd: number, depth: number) {
    const delta = end.clone().sub(start);
    const length = delta.length();
    const along = delta.divideScalar(length);
    const basis = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
    regions.push({
      bone, slot, start, end, length, along, basis, radiusStart, radiusEnd, depth,
      across: new THREE.Vector3(1, 0, 0).applyQuaternion(basis),
      forward: new THREE.Vector3(0, 0, 1).applyQuaternion(basis),
    });
  }

  add('hips', 'pelvis', offset('hips', 0, -0.035, 0), offset('hips', 0, 0.055, 0),
    0.132 * torso * p.hipWidth * shape.hips, 0.155 * torso * p.hipWidth * shape.hips, 0.68);
  add('spine', 'torso', offset('hips', 0, 0.06, 0), pose.chest,
    0.125 * torso * shape.waist, 0.172 * torso, 0.62);
  add('chest', 'torso', pose.chest, offset('neck', 0, -0.048, 0),
    0.172 * torso, 0.135 * torso * p.shoulderWidth, 0.65);
  add('neck', 'neck', offset('neck', 0, -0.055, 0), offset('head', 0, 0.007, 0),
    0.056 * head, 0.053 * head, 0.9);
  add('head', 'head', offset('head', 0, 0.025 * head, 0.008 * head),
    offset('head', 0, 0.13 * head, 0), 0.087 * head, 0.102 * head, 0.88);

  for (const side of ['L', 'R'] as const) {
    const shoulder = pose[`upperArm.${side}`];
    const elbow = pose[`lowerArm.${side}`];
    const wrist = pose[`hand.${side}`];
    const hip = pose[`upperLeg.${side}`];
    const knee = pose[`lowerLeg.${side}`];
    const ankle = pose[`foot.${side}`];
    if (body.topology === 'continuous') {
      add(`shoulder.${side}`, 'shoulderJoint', offset('neck', 0, -0.069, 0), shoulder,
        0.061 * torso, 0.073 * arm, 0.9);
      add('hips', 'hipJoint', pose.hips, hip, 0.072 * torso, 0.078 * leg, 0.95);
    }
    add(`upperArm.${side}`, 'upperArm', shoulder, elbow, 0.087 * arm, 0.058 * arm, 0.89);
    add(`lowerArm.${side}`, 'lowerArm', elbow, wrist, 0.057 * arm, 0.041 * arm, 0.93);
    const handTip = wrist.clone().addScaledVector(wrist.clone().sub(elbow).normalize(), 0.11 * p.handScale);
    add(`hand.${side}`, 'hand', wrist, handTip, 0.046 * p.handScale, 0.038 * p.handScale, 0.76);
    add(`upperLeg.${side}`, 'upperLeg', hip, knee, 0.103 * leg, 0.064 * leg, 0.88);
    add(`lowerLeg.${side}`, 'lowerLeg', knee, ankle, 0.065 * leg, 0.041 * leg, 0.95);
    add(`foot.${side}`, 'foot', new THREE.Vector3(ankle.x, 0.056 * p.footScale, -0.037 * p.footScale),
      new THREE.Vector3(ankle.x, 0.048 * p.footScale, 0.122 * p.footScale),
      0.064 * p.footScale, 0.057 * p.footScale, 0.84);
  }
  return regions;
}

function regionDistance(region: Region, x: number, y: number, z: number): number {
  const dx = x - region.start.x;
  const dy = y - region.start.y;
  const dz = z - region.start.z;
  const along = dx * region.along.x + dy * region.along.y + dz * region.along.z;
  const center = Math.max(0, Math.min(region.length, along));
  const t = center / region.length;
  const radius = THREE.MathUtils.lerp(region.radiusStart, region.radiusEnd, t);
  const u = dx * region.across.x + dy * region.across.y + dz * region.across.z;
  const v = (dx * region.forward.x + dy * region.forward.y + dz * region.forward.z) / region.depth;
  const cap = (along - center) * 1.8;
  return Math.sqrt(u * u + v * v + cap * cap) - radius;
}

function segmentedGeometry(region: Region, body: ProceduralBody): THREE.BufferGeometry {
  const { length, radiusStart, radiusEnd } = region;
  const margin = Math.min(length * 0.25, 0.045);
  const toe = region.slot === 'foot';
  const points = [
    new THREE.Vector2(0, -margin),
    new THREE.Vector2(radiusStart * 0.78, -margin),
    new THREE.Vector2(radiusStart, margin * 0.3),
    new THREE.Vector2(THREE.MathUtils.lerp(radiusStart, radiusEnd, 0.45) * 1.035, length * 0.45),
    new THREE.Vector2(radiusEnd, length - margin * 0.3),
    new THREE.Vector2(radiusEnd * (toe ? 0.88 : 0.72), length + margin),
    new THREE.Vector2(0, length + margin),
  ];
  const quality = DETAIL[body.detail].sides;
  let profile = points;
  if (body.detail !== 'isometric') {
    const curve = new THREE.SplineCurve(points);
    profile = curve.getPoints(body.detail === 'closeup' ? 24 : 14);
    for (let i = 0; i < profile.length; i++) {
      profile[i].x = Math.max(0, profile[i].x);
      if (i > 0) profile[i].y = Math.max(profile[i - 1].y, profile[i].y);
      profile[i].y = Math.min(length + margin, profile[i].y);
    }
  }
  const loft = new THREE.LatheGeometry(profile, quality);
  loft.scale(1, 1, region.depth);
  loft.applyQuaternion(region.basis);
  loft.translate(region.start.x, region.start.y, region.start.z);
  if (toe) {
    const position = loft.getAttribute('position');
    for (let i = 0; i < position.count; i++) position.setY(i, Math.max(0.004, position.getY(i)));
    loft.computeVertexNormals();
  }
  const geometry = body.detail === 'isometric' ? loft.toNonIndexed() : loft;
  prepareNormals(geometry);
  if (geometry !== loft) {
    loft.dispose();
    geometry.computeVertexNormals();
  }
  return geometry;
}

function prepareNormals(geometry: THREE.BufferGeometry) {
  if (!geometry.getAttribute('_outlineNormal')) {
    geometry.setAttribute('_outlineNormal', geometry.getAttribute('normal').clone());
  }
  const xyz = geometry.getAttribute('position');
  if (!geometry.getAttribute('uv')) {
    const uv = new Float32Array(xyz.count * 2);
    for (let i = 0; i < xyz.count; i++) {
      uv[i * 2] = Math.atan2(xyz.getX(i), xyz.getZ(i)) / (Math.PI * 2) + 0.5;
      uv[i * 2 + 1] = xyz.getY(i) * 0.5;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
}

function continuousGeometry(regions: Region[], body: ProceduralBody): THREE.BufferGeometry {
  const field = (x: number, y: number, z: number) => {
    let value = Infinity;
    const blend = 0.043;
    for (const region of regions) {
      const next = regionDistance(region, x, y, z);
      const proximity = Math.max(0, 1 - Math.abs(value - next) / blend);
      value = Math.min(value, next) - proximity * proximity * blend * 0.25;
    }
    return Math.max(value, 0.004 - y);
  };
  const bounds = new THREE.Box3();
  for (const { start, end, radiusStart, radiusEnd } of regions) {
    const radius = Math.max(radiusStart, radiusEnd);
    bounds.expandByPoint(start.clone().addScalar(-radius));
    bounds.expandByPoint(start.clone().addScalar(radius));
    bounds.expandByPoint(end.clone().addScalar(-radius));
    bounds.expandByPoint(end.clone().addScalar(radius));
  }
  const { cell } = DETAIL[body.detail];
  bounds.expandByScalar(cell * 2);
  bounds.min.y = -cell;
  const surface = meshImplicitSurface(bounds.min.toArray(), bounds.max.toArray(), cell, field);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
  geometry.setIndex(surface.indices);
  geometry.computeVertexNormals();
  prepareNormals(geometry);
  return geometry;
}

export interface ProceduralBodyMesh {
  slot: string;
  geometry: THREE.BufferGeometry;
  scalpFrame?: ScalpFrame;
  regionId?: BodyRegionId;
  layerId?: string;
  pieceId?: string;
  materialRole?: BodyMaterialRole;
  hasInteriorGroup?: boolean;
  motif?: CompiledBodyMotif;
}

export function proceduralBaseId(geometry: THREE.BufferGeometry): string {
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  let hash = 0x811c9dc5;
  const bits = new DataView(new ArrayBuffer(4));
  for (let i = 0; i < position.count; i++) {
    for (const coordinate of [position.getX(i), position.getY(i), position.getZ(i)]) {
      bits.setFloat32(0, coordinate, true);
      hash = Math.imul(hash ^ bits.getUint32(0, true), 0x01000193);
    }
  }
  if (index) {
    for (let i = 0; i < index.count; i++) hash = Math.imul(hash ^ index.getX(i), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function makeProceduralCorrection(base: THREE.BufferGeometry, wrappedPositions: ArrayLike<number>) {
  const position = base.getAttribute('position');
  if (wrappedPositions.length !== position.count * 3) throw new Error('The fitted mesh does not match this body.');
  const offsets: number[] = [];
  for (let i = 0; i < position.count; i++) {
    offsets.push(wrappedPositions[i * 3] - position.getX(i), wrappedPositions[i * 3 + 1] - position.getY(i),
      wrappedPositions[i * 3 + 2] - position.getZ(i));
  }
  return ProceduralCorrectionSchema.parse({ version: 1, baseId: proceduralBaseId(base), offsets });
}

/** Rebuild rest geometry from a project recipe without fetching any mesh or texture. */
export function compileProceduralBody(
  body: ProceduralBody,
  proportions: ProportionsConfig,
  options?: BodyCompileOptions,
): ProceduralBodyMesh[] {
  const regions = defineRegions(body, proportions);
  const continuous = body.topology === 'continuous';
  type OutputEntry = {
    slot: string;
    geometry: THREE.BufferGeometry;
    bone?: CanonicalBoneName;
    regionId?: BodyRegionId;
    layerId?: string;
    pieceId?: string;
    materialRole?: BodyMaterialRole;
    hasInteriorGroup?: boolean;
    motif?: CompiledBodyMotif;
    skinIndices?: Uint16Array;
    skinWeights?: Float32Array;
  };
  let outputs: OutputEntry[];
  if (!continuous && body.guideRecipe) {
    const compiledGuide = compileBodyGuideRecipe(body.guideRecipe, proportions, body.profile, options);
    const coveredRegions = new Set<BodyRegionId>(Object.keys(body.guideRecipe.regions) as BodyRegionId[]);
    const mapRegionToGuideId = (r: Region): BodyRegionId => {
      if (r.bone === 'hips') return 'pelvis';
      if (r.bone === 'spine') return 'waist';
      if (r.bone === 'chest') return 'chest';
      if (r.bone === 'neck') return 'neck';
      if (r.bone === 'head') return 'head';
      return r.bone as BodyRegionId;
    };
    const fallbackOutputs: OutputEntry[] = regions
      .filter((region) => !coveredRegions.has(mapRegionToGuideId(region)))
      .map((region) => ({
        slot: region.slot,
        geometry: segmentedGeometry(region, body),
        bone: region.bone,
        regionId: mapRegionToGuideId(region),
        layerId: 'base',
        pieceId: mapRegionToGuideId(region),
        materialRole: 'base',
      }));
    outputs = [
      ...fallbackOutputs,
      ...compiledGuide.map((part) => ({
        slot: part.slot,
        geometry: part.geometry,
        bone: part.bone,
        regionId: part.regionId,
        layerId: part.layerId,
        pieceId: part.pieceId,
        materialRole: part.materialRole,
        hasInteriorGroup: part.hasInteriorGroup,
        motif: part.motif,
        skinIndices: part.skinIndices,
        skinWeights: part.skinWeights,
      })),
    ];
  } else {
    outputs = continuous
      ? [{ slot: 'body', geometry: continuousGeometry(regions, body) }]
      : regions.map((region) => ({
          slot: region.slot,
          geometry: segmentedGeometry(region, body),
          bone: region.bone,
        }));
  }
  const head = outputs.find(({ slot }) => slot === 'head');
  let scalpFrame: ScalpFrame | undefined;
  if (head && !continuous && body.headRecipe) {
    const fitted = fitAnimeHeadToBounds(head.geometry, body.headRecipe);
    head.geometry.dispose();
    head.geometry = fitted.geometry;
    scalpFrame = fitted.frame;
    prepareNormals(head.geometry);
  } else if (head && body.hair === 'authored' && body.hairRecipe) {
    const fitted = fitScalpHeadGeometry(head.geometry);
    head.geometry.dispose();
    head.geometry = fitted.geometry;
    scalpFrame = fitted.frame;
    prepareNormals(head.geometry);
  }

  for (const output of outputs) {
    const { geometry } = output;
    const positions = geometry.getAttribute('position');
    if (continuous && body.correction) {
      const { baseId, offsets } = body.correction;
      if (offsets.length === positions.count * 3 && baseId === proceduralBaseId(geometry)) {
        for (let i = 0; i < positions.count; i++) {
          positions.setXYZ(i, positions.getX(i) + offsets[i * 3],
            positions.getY(i) + offsets[i * 3 + 1], positions.getZ(i) + offsets[i * 3 + 2]);
        }
        geometry.computeVertexNormals();
        prepareNormals(geometry);
        geometry.userData.referenceCorrection = 'applied';
      } else {
        geometry.userData.referenceCorrection = 'base_mismatch';
      }
    }
    if (!continuous && output.skinIndices && output.skinWeights) {
      geometry.setAttribute('skinIndex', new THREE.BufferAttribute(output.skinIndices, 4));
      geometry.setAttribute('skinWeight', new THREE.BufferAttribute(output.skinWeights, 4));
      continue;
    }
    const indices = new Uint16Array(positions.count * 4);
    const weights = new Float32Array(positions.count * 4);
    const scores = new Float64Array(CANONICAL_BONES.length);
    for (let i = 0; i < positions.count; i++) {
      if (!continuous) {
        indices[i * 4] = CANONICAL_BONES.indexOf(output.bone!);
        weights[i * 4] = 1;
        continue;
      }
      scores.fill(-Infinity);
      for (const region of regions) {
        const bone = CANONICAL_BONES.indexOf(region.bone);
        const score = -regionDistance(region, positions.getX(i), positions.getY(i), positions.getZ(i));
        scores[bone] = Math.max(scores[bone], score);
      }
      const ranked = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a] || a - b).slice(0, 4);
      let total = 0;
      for (let k = 0; k < 4; k++) {
        const weight = Math.exp((scores[ranked[k]] - scores[ranked[0]]) / 0.023);
        indices[i * 4 + k] = ranked[k];
        weights[i * 4 + k] = weight;
        total += weight;
      }
      for (let k = 0; k < 4; k++) weights[i * 4 + k] /= total;
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  }
  return outputs.map(({ slot, geometry, regionId, layerId, pieceId, materialRole, hasInteriorGroup, motif }) => ({
    slot,
    geometry,
    scalpFrame: slot === 'head' ? scalpFrame : undefined,
    regionId,
    layerId,
    pieceId,
    materialRole,
    hasInteriorGroup,
    motif,
  }));
}

export function bindProceduralBody(output: ProceduralBodyMesh, rig: CanonicalRig): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(output.geometry);
  mesh.name = `procedural_${output.slot}`;
  mesh.frustumCulled = false;
  mesh.bind(rig.skeleton, rig.skinnedRoot.matrixWorld);
  return mesh;
}

export function getProceduralHeadScale(body: ProceduralBody, proportions: ProportionsConfig): number {
  return PROFILES[body.profile].head * proportions.headScale;
}
