import * as THREE from 'three';
import {
  computeBoneRestWorldPositions,
  SLOT_BONE_TARGETS,
  type CanonicalRig,
} from './canonicalRig';
import type { CanonicalBoneName, MaterialStyleConfig, ProportionsConfig } from '../schema/characterSchema';
import type { PartEntry } from '../../store/useCharacterStore';
import { applyStylizedMaterialToObject, type StylizedMaterialBundle } from '../shaders/noirToonMaterial';

interface ChainSegment {
  boneName: CanonicalBoneName;
  boneIndex: number;
  baseA: THREE.Vector3;
  baseB: THREE.Vector3;
  propA: THREE.Vector3;
  propB: THREE.Vector3;
  thickness: number;
}

function pointToSegmentDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): { distSq: number; tClamped: number; tUnclamped: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-8) {
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const dz = p.z - a.z;
    return { distSq: dx * dx + dy * dy + dz * dz, tClamped: 0, tUnclamped: 0 };
  }
  const tUnclamped = ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq;
  const tClamped = Math.max(0, Math.min(1, tUnclamped));
  const cx = a.x + abx * tClamped;
  const cy = a.y + aby * tClamped;
  const cz = a.z + abz * tClamped;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dz = p.z - cz;
  return { distSq: dx * dx + dy * dy + dz * dz, tClamped, tUnclamped };
}

function getSegmentsForSlot(
  slot: string,
  side: 'L' | 'R' | 'C',
  rig: CanonicalRig,
  proportions: ProportionsConfig,
): ChainSegment[] {
  const basePos = computeBoneRestWorldPositions();
  const propPos = computeBoneRestWorldPositions(proportions);
  const idxOf = (name: CanonicalBoneName): number =>
    Math.max(0, rig.skeleton.bones.findIndex((b) => b.name === name));

  const seg = (
    boneName: CanonicalBoneName,
    from: CanonicalBoneName,
    to: CanonicalBoneName | THREE.Vector3,
    thickness: number,
    propEndOffset?: THREE.Vector3,
  ): ChainSegment => {
    const baseA = basePos[from].clone();
    const baseB = to instanceof THREE.Vector3 ? baseA.clone().add(to) : basePos[to].clone();
    const propA = propPos[from].clone();
    const propB =
      to instanceof THREE.Vector3
        ? propA.clone().add(propEndOffset ?? to)
        : propPos[to].clone();
    return {
      boneName,
      boneIndex: idxOf(boneName),
      baseA,
      baseB,
      propA,
      propB,
      thickness,
    };
  };

  if (slot === 'upperArm' || slot === 'lowerArm') {
    const sfx = side === 'R' ? 'R' : 'L';
    const thick = proportions.bulk * proportions.armThickness;
    const upperName = `upperArm.${sfx}` as CanonicalBoneName;
    const lowerName = `lowerArm.${sfx}` as CanonicalBoneName;
    const handName = `hand.${sfx}` as CanonicalBoneName;
    return [
      seg(upperName, upperName, lowerName, thick),
      seg(lowerName, lowerName, handName, thick),
    ];
  }

  if (slot === 'upperLeg' || slot === 'lowerLeg') {
    const sfx = side === 'R' ? 'R' : 'L';
    const thick = proportions.bulk * proportions.legThickness;
    const upperName = `upperLeg.${sfx}` as CanonicalBoneName;
    const lowerName = `lowerLeg.${sfx}` as CanonicalBoneName;
    const footName = `foot.${sfx}` as CanonicalBoneName;
    return [
      seg(upperName, upperName, lowerName, thick),
      seg(lowerName, lowerName, footName, thick),
    ];
  }

  // Axial core slots (torso / pelvis)
  const torsoThick = proportions.bulk * proportions.torsoBulk;
  return [
    seg('hips', 'hips', 'spine', torsoThick),
    seg('spine', 'spine', 'chest', torsoThick),
    seg('chest', 'chest', 'neck', torsoThick),
    seg('neck', 'neck', 'head', proportions.headScale),
  ];
}

function getCanonicalSocketMatrix(slot: string): THREE.Matrix4 {
  const basePos = computeBoneRestWorldPositions();
  const mat = new THREE.Matrix4();

  // Base bone & rest Z-rotation for socket (left side for paired parts)
  let boneName: CanonicalBoneName = 'chest';
  let socketOffset = new THREE.Vector3(0, 0, 0);
  let rotZ = 0;

  switch (slot) {
    case 'pelvis':
      boneName = 'hips';
      socketOffset.set(0, 0, 0);
      break;
    case 'torso':
      boneName = 'chest';
      socketOffset.set(0, 0.02, 0);
      break;
    case 'upperArm':
      boneName = 'upperArm.L';
      socketOffset.set(0, -0.13, 0);
      rotZ = 0.24;
      break;
    case 'lowerArm':
      boneName = 'lowerArm.L';
      socketOffset.set(0, -0.11, 0);
      rotZ = 0.24;
      break;
    case 'upperLeg':
      boneName = 'upperLeg.L';
      socketOffset.set(0, -0.23, 0);
      break;
    case 'lowerLeg':
      boneName = 'lowerLeg.L';
      socketOffset.set(0, -0.2, 0);
      break;
    default:
      boneName = 'chest';
      break;
  }

  const boneQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rotZ);
  const worldPos = socketOffset.clone().applyQuaternion(boneQuat).add(basePos[boneName]);
  mat.compose(worldPos, boneQuat, new THREE.Vector3(1, 1, 1));
  return mat;
}

export function shouldUseAutoSkin(slot: string, entry?: PartEntry): boolean {
  if (entry?.skinMode === 'rigid') return false;
  if (entry?.skinMode === 'auto') return true;
  if (entry?.coversSlots && entry.coversSlots.length > 0) return true;
  return (SLOT_BONE_TARGETS[slot]?.defaultSkinMode ?? 'rigid') === 'auto';
}

/**
 * Converts a loaded modular GLB scene into one or more capsule-skinned SkinnedMeshes
 * aligned in proportioned rest space and bound directly to `rig.skeleton`.
 */
export function buildCapsuleSkinnedPart(
  loadedScene: THREE.Object3D,
  slot: string,
  side: 'L' | 'R' | 'C',
  entry: PartEntry,
  rig: CanonicalRig,
  proportions: ProportionsConfig,
  matBundle: StylizedMaterialBundle,
  matCfg: MaterialStyleConfig,
  silhouetteMode: boolean,
  bindMatrix: THREE.Matrix4,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `skinned_${slot}_${side}`;

  const socketMat = getCanonicalSocketMatrix(slot);
  const dt = entry.defaultTransform ?? {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  };
  const dtMat = new THREE.Matrix4().compose(
    new THREE.Vector3(...dt.position),
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(dt.rotation[0]),
        THREE.MathUtils.degToRad(dt.rotation[1]),
        THREE.MathUtils.degToRad(dt.rotation[2]),
        'XYZ',
      ),
    ),
    new THREE.Vector3(...dt.scale),
  );

  const mirrorX = side === 'R';
  const mirrorMat = new THREE.Matrix4().makeScale(mirrorX ? -1 : 1, 1, 1);
  const combinedPrefixMat = new THREE.Matrix4()
    .multiplyMatrices(mirrorMat, socketMat)
    .multiply(dtMat);

  const segments = getSegmentsForSlot(slot, side, rig, proportions);
  const falloff = Math.max(0.025, entry.jointBlend ?? 0.085);

  loadedScene.updateMatrixWorld(true);
  const invRoot = loadedScene.matrixWorld.clone().invert();

  loadedScene.traverse((child) => {
    if (child.userData.isOutline || !(child instanceof THREE.Mesh) || !child.geometry) return;

    const childRelMat = new THREE.Matrix4().multiplyMatrices(invRoot, child.matrixWorld);
    const fullToRootMat = new THREE.Matrix4().multiplyMatrices(combinedPrefixMat, childRelMat);

    // Clone & ensure non-indexed if flatShading or easy winding reversal when mirroring
    let geo = child.geometry.clone();
    if (geo.index) {
      const nonIdx = geo.toNonIndexed();
      geo.dispose();
      geo = nonIdx;
    }

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const count = posAttr.count;
    const v = new THREE.Vector3();

    // Swap triangle winding when mirrored across X so front-facing & lighting match .L.
    // Every per-vertex attribute must follow the same corner permutation, otherwise
    // baked crease normals and outline normals end up on the wrong vertices.
    if (mirrorX) {
      const attrs = Object.values(geo.attributes) as THREE.BufferAttribute[];
      for (let i = 0; i + 2 < count; i += 3) {
        for (const attr of attrs) {
          const size = attr.itemSize;
          const arr = attr.array as Float32Array | Uint16Array | Uint32Array;
          const tmp = new Float32Array(size);
          for (let k = 0; k < size; k++) tmp[k] = arr[(i + 1) * size + k];
          for (let k = 0; k < size; k++) arr[(i + 1) * size + k] = arr[(i + 2) * size + k];
          for (let k = 0; k < size; k++) arr[(i + 2) * size + k] = tmp[k];
          attr.needsUpdate = true;
        }
      }
    }

    const skinIndices = new Uint16Array(count * 4);
    const skinWeights = new Float32Array(count * 4);
    const axisDir = new THREE.Vector3();
    const baseProjPt = new THREE.Vector3();
    const propProjPt = new THREE.Vector3();
    const radial = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(fullToRootMat);

      // 1. Find closest canonical segment and remap to proportioned bone position + thickness
      let bestSeg = segments[0];
      let bestDistSq = Infinity;
      let bestTUnclamped = 0;
      for (const s of segments) {
        const res = pointToSegmentDist(v, s.baseA, s.baseB);
        if (res.distSq < bestDistSq) {
          bestDistSq = res.distSq;
          bestSeg = s;
          bestTUnclamped = res.tUnclamped;
        }
      }

      axisDir.subVectors(bestSeg.baseB, bestSeg.baseA);
      baseProjPt.copy(bestSeg.baseA).addScaledVector(axisDir, bestTUnclamped);
      radial.subVectors(v, baseProjPt).multiplyScalar(bestSeg.thickness);

      axisDir.subVectors(bestSeg.propB, bestSeg.propA);
      propProjPt.copy(bestSeg.propA).addScaledVector(axisDir, bestTUnclamped);
      v.copy(propProjPt).add(radial);
      posAttr.setXYZ(i, v.x, v.y, v.z);

      // 2. Compute smooth capsule blend weights on proportioned skeleton segments
      const boneWeightMap = new Map<number, number>();
      for (const s of segments) {
        const { distSq } = pointToSegmentDist(v, s.propA, s.propB);
        const w = Math.exp(-distSq / (falloff * falloff));
        boneWeightMap.set(s.boneIndex, (boneWeightMap.get(s.boneIndex) ?? 0) + w);
      }

      const sorted = Array.from(boneWeightMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);

      let wSum = 0;
      for (const [, w] of sorted) wSum += w;
      if (wSum < 1e-8) {
        sorted[0] = [segments[0].boneIndex, 1];
        wSum = 1;
      }

      for (let k = 0; k < 4; k++) {
        if (k < sorted.length) {
          skinIndices[i * 4 + k] = sorted[k][0];
          skinWeights[i * 4 + k] = sorted[k][1] / wSum;
        } else {
          skinIndices[i * 4 + k] = 0;
          skinWeights[i * 4 + k] = 0;
        }
      }
    }

    posAttr.needsUpdate = true;

    const outlineAttr = geo.getAttribute('_outlineNormal') as THREE.BufferAttribute | undefined;
    if (outlineAttr) {
      // PartKit meshes carry baked crease normals + welded outline normals.
      // Preserve them by transforming with the inverse-transpose (normal)
      // matrix instead of recomputing flat normals, which would crack the hull.
      const normalMat = new THREE.Matrix3().getNormalMatrix(fullToRootMat);
      const n = new THREE.Vector3();
      for (const name of ['normal', '_outlineNormal']) {
        const attr = geo.getAttribute(name) as THREE.BufferAttribute | undefined;
        if (!attr) continue;
        for (let i = 0; i < attr.count; i++) {
          n.fromBufferAttribute(attr, i).applyMatrix3(normalMat).normalize();
          attr.setXYZ(i, n.x, n.y, n.z);
        }
        attr.needsUpdate = true;
      }
    } else {
      geo.computeVertexNormals();
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const skinnedMesh = new THREE.SkinnedMesh(geo, matBundle.primary);
    skinnedMesh.name = `${slot}_${side}_${child.name || 'mesh'}`;
    skinnedMesh.userData.flatConverted = true;
    skinnedMesh.bind(rig.skeleton, bindMatrix.clone());
    applyStylizedMaterialToObject(skinnedMesh, slot, matBundle, matCfg, silhouetteMode);
    group.add(skinnedMesh);
  });

  return group;
}
