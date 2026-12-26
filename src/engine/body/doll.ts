import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';
import { ProportionsSchema, type ProportionsConfig } from '../schema/characterSchema';
import { resolveBodyRegionFrames, type BodyRegionId, type RegionFrame } from './frames';
import {
  bodyGuideRecipeSchema,
  type BodyGuideRecipe,
  type BodyOverlay,
  type DollArmSideConfig,
  type DollArmsConfig,
} from './recipe';
import { createJointedDollRecipe } from './starters';

export const DOLL_HIDDEN_ARM_REGION_IDS: readonly BodyRegionId[] = [
  'upperArm.L',
  'upperArm.R',
  'lowerArm.L',
  'lowerArm.R',
  'hand.L',
  'hand.R',
] as const;

const DEFAULT_DOLL_ARM_SIDE: DollArmSideConfig = {
  kind: 'round',
  gap: 0.06,
  angleDeg: 0,
};

export interface CreateDollBodyRecipeOptions {
  dollArms?: {
    L?: Partial<DollArmSideConfig>;
    R?: Partial<DollArmSideConfig>;
  };
}

/**
 * Create the Doll body recipe from the jointed doll starter:
 * flared dark dress, narrow waist, articulated shoulders, refined calf taper, and boots.
 */
export function createDollBodyRecipe(options?: CreateDollBodyRecipeOptions): BodyGuideRecipe {
  const doll = structuredClone(createJointedDollRecipe());
  doll.id = 'doll_body_v1';
  doll.starter = 'doll';
  doll.footMode = 'boot';
  doll.seed = 204;

  // Narrow waist & dark dress bodice
  const waist = doll.regions.waist!;
  waist.creaseAngleDeg = 24;
  waist.sections[0].widthRatio = Math.max(0.55, waist.sections[0].widthRatio * 0.9);
  waist.sections[1].widthRatio = Math.max(0.45, waist.sections[1].widthRatio * 0.78);
  waist.sections[1].depthRatio = Math.max(0.48, waist.sections[1].depthRatio * 0.84);

  const dressBodiceWaist: BodyOverlay = {
    id: 'doll_dress_bodice_waist',
    type: 'shell',
    visible: true,
    tStart: 0.02,
    tEnd: 0.98,
    clearance: 0.008,
    thickness: 0.012,
    motif: 'solid',
    valueA: '#161822',
    valueB: '#2b2e3d',
    motifScale: 4,
    seed: 204,
    addonShape: 'collar',
    angleDeg: 0,
    curl: 0.2,
    taper: 0.6,
  };
  waist.overlays.push(dressBodiceWaist);

  const chest = doll.regions.chest!;
  chest.creaseAngleDeg = 22;
  chest.overlays.push({
    ...dressBodiceWaist,
    id: 'doll_dress_bodice_chest',
    tStart: 0.02,
    tEnd: 0.94,
    clearance: 0.009,
    thickness: 0.013,
  });

  // The skirt continues below the pelvis loft as its own garment.
  doll.dollSkirt = { length: 0.44, flare: 0.36 };

  // Articulated shoulders with recessed socket end
  for (const sid of ['shoulder.L', 'shoulder.R'] as const) {
    const sh = doll.regions[sid]!;
    sh.profileId = 'doll';
    sh.creaseAngleDeg = 20;
    sh.capEnd = 'recessed';
  }

  // Refined calf taper & dark boots
  for (const legId of ['lowerLeg.L', 'lowerLeg.R'] as const) {
    const leg = doll.regions[legId]!;
    leg.creaseAngleDeg = 22;
    const n = leg.sections.length;
    for (let i = 0; i < n; i++) {
      const t = leg.sections[i].t;
      const taperFactor = 1.0 - 0.18 * t;
      leg.sections[i].widthRatio = Math.max(0.45, leg.sections[i].widthRatio * taperFactor);
      leg.sections[i].depthRatio = Math.max(0.45, leg.sections[i].depthRatio * taperFactor);
    }
    leg.overlays = leg.overlays.filter((ov) => ov.id !== 'doll_gaiter_cuff');
    leg.overlays.push({
      id: 'doll_boot_cuff',
      type: 'cuff',
      visible: true,
      tStart: 0.68,
      tEnd: 0.98,
      clearance: 0.008,
      thickness: 0.014,
      motif: 'solid',
      valueA: '#151720',
      valueB: '#323646',
      motifScale: 4,
      seed: 204,
      addonShape: 'collar',
      angleDeg: 0,
      curl: 0.3,
      taper: 0.5,
    });
  }

  for (const footId of ['foot.L', 'foot.R'] as const) {
    const foot = doll.regions[footId]!;
    foot.profileId = 'doll';
    foot.creaseAngleDeg = 22;
  }

  const dollArms: DollArmsConfig = {
    L: { ...DEFAULT_DOLL_ARM_SIDE, ...options?.dollArms?.L },
    R: { ...DEFAULT_DOLL_ARM_SIDE, ...options?.dollArms?.R },
  };
  doll.dollArms = dollArms;

  return bodyGuideRecipeSchema.parse(doll);
}

export interface DollArmModuleResult {
  group: THREE.Group;
  /** Original body arm regions that the integrator should hide when mounting Doll floating arms. */
  hiddenRegionIds: readonly BodyRegionId[];
  dispose: () => void;
}

function buildFrameBasisMatrix(frame: RegionFrame): THREE.Matrix4 {
  const across = new THREE.Vector3(...frame.across).normalize();
  const along = new THREE.Vector3(...frame.along).normalize();
  const forward = new THREE.Vector3(...frame.forward).normalize();
  return new THREE.Matrix4().makeBasis(across, along, forward);
}

/**
 * Generate Doll visible shoulder socket rims and interchangeable floating arms (`empty` | `round` | `angular`)
 * using canonical shoulder frames. No imported assets; empty sockets remain visible.
 */
export function createDollArmModules(
  recipe: BodyGuideRecipe,
  proportions?: Partial<ProportionsConfig>,
  rig?: CanonicalRig,
): DollArmModuleResult {
  const parsedProportions = ProportionsSchema.parse(proportions ?? {});
  const frames = resolveBodyRegionFrames(parsedProportions);
  const group = new THREE.Group();
  group.name = 'doll_arm_modules';

  if (rig) {
    rig.rootGroup.updateMatrixWorld(true);
  }

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const mountedNodes: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const greyBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8c929e,
      roughness: 0.55,
      metalness: 0.15,
    }),
  );
  const darkRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161822,
      roughness: 0.45,
      metalness: 0.25,
    }),
  );
  const pinkHighlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd96b8a,
      roughness: 0.38,
      metalness: 0.2,
    }),
  );
  const socketRimMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xa7a2a9, roughness: 0.42, metalness: 0.24,
  }));
  const socketVoidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0c0d12,
      roughness: 0.85,
      metalness: 0.05,
    }),
  );

  const sides: Array<{
    side: 'L' | 'R';
    shoulderId: 'shoulder.L' | 'shoulder.R';
    upperArmId: 'upperArm.L' | 'upperArm.R';
  }> = [
    { side: 'L', shoulderId: 'shoulder.L', upperArmId: 'upperArm.L' },
    { side: 'R', shoulderId: 'shoulder.R', upperArmId: 'upperArm.R' },
  ];

  for (const { side, shoulderId, upperArmId } of sides) {
    const config: DollArmSideConfig = recipe.dollArms?.[side] ?? DEFAULT_DOLL_ARM_SIDE;
    const shoulderFrame = frames[shoulderId];
    const upperArmFrame = frames[upperArmId];

    const sideGroup = new THREE.Group();
    sideGroup.name = `doll_side_${side}`;
    sideGroup.position.set(...shoulderFrame.end);
    sideGroup.quaternion.setFromRotationMatrix(buildFrameBasisMatrix(shoulderFrame));

    // Visible shoulder socket rim (always present, even when kind === 'empty')
    const socketGroup = new THREE.Group();
    socketGroup.name = `socket.${side}`;
    const socketRadius = Math.max(0.025, shoulderFrame.neutralHalfWidthEnd * 0.92);

    const rimGeo = trackGeo(new THREE.TorusGeometry(socketRadius, socketRadius * 0.22, 10, 20));
    rimGeo.rotateX(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeo, socketRimMat);
    rimMesh.name = `socket_rim.${side}`;
    socketGroup.add(rimMesh);

    const capGeo = trackGeo(new THREE.CylinderGeometry(socketRadius * 0.86, socketRadius * 0.86, 0.012, 16));
    const capMesh = new THREE.Mesh(capGeo, socketVoidMat);
    capMesh.name = `socket_cap.${side}`;
    socketGroup.add(capMesh);

    if (rig) {
      socketGroup.position.set(...shoulderFrame.end);
      socketGroup.quaternion.setFromRotationMatrix(buildFrameBasisMatrix(shoulderFrame));
      rig.bones[shoulderId].attach(socketGroup);
      mountedNodes.push(socketGroup);
    } else {
      sideGroup.add(socketGroup);
    }

    if (config.kind !== 'empty') {
      const armGroup = new THREE.Group();
      armGroup.name = `arm.${side}`;

      const armLen = Math.max(0.35, (upperArmFrame.length + frames['lowerArm.' + side as BodyRegionId].length) * 0.80);
      const radialSegments = config.kind === 'round' ? 14 : 6;
      const baseRadius = Math.max(0.022, upperArmFrame.neutralHalfWidthStart * 0.78);

      // Upper arm segment
      const upperGeo = trackGeo(
        new THREE.CylinderGeometry(baseRadius * 0.82, baseRadius, armLen * 0.48, radialSegments),
      );
      upperGeo.translate(0, armLen * 0.24, 0);
      const upperMesh = new THREE.Mesh(upperGeo, darkRingMat);
      upperMesh.name = `arm_upper.${side}`;
      armGroup.add(upperMesh);

      // Elbow ring / joint
      const elbowGeo = trackGeo(
        config.kind === 'round'
          ? new THREE.SphereGeometry(baseRadius * 0.78, 12, 10)
          : new THREE.OctahedronGeometry(baseRadius * 0.85, 0),
      );
      elbowGeo.translate(0, armLen * 0.5, 0);
      const elbowMesh = new THREE.Mesh(elbowGeo, pinkHighlightMat);
      elbowMesh.name = `arm_elbow.${side}`;
      armGroup.add(elbowMesh);

      // Forearm segment
      const foreGeo = trackGeo(
        new THREE.CylinderGeometry(baseRadius * 0.62, baseRadius * 0.8, armLen * 0.44, radialSegments),
      );
      foreGeo.translate(0, armLen * 0.74, 0);
      const foreMesh = new THREE.Mesh(foreGeo, greyBodyMat);
      foreMesh.name = `arm_forearm.${side}`;
      armGroup.add(foreMesh);

      // A rounded collar with a contrasting inset or a faceted housing.
      const endHousing = new THREE.Mesh(trackGeo(config.kind === 'round'
        ? new THREE.SphereGeometry(baseRadius * 1.18, 12, 10)
        : new THREE.DodecahedronGeometry(baseRadius * 1.22)), darkRingMat);
      endHousing.name = 'arm_hand.' + side;
      endHousing.position.y = armLen * 0.98;
      armGroup.add(endHousing);
      const frontRim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(baseRadius * 0.83, baseRadius * 0.18, 6, radialSegments)),
        pinkHighlightMat,
      );
      frontRim.position.set(0, armLen * 0.98, baseRadius * 0.8);
      armGroup.add(frontRim);

      if (rig) {
        const alongVec = new THREE.Vector3(...upperArmFrame.along).normalize();
        const origin = new THREE.Vector3(...shoulderFrame.end).addScaledVector(alongVec, config.gap);
        armGroup.position.copy(origin);
        const basisQuat = new THREE.Quaternion().setFromRotationMatrix(buildFrameBasisMatrix(upperArmFrame));
        const angleQuat = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          THREE.MathUtils.degToRad(config.angleDeg),
        );
        armGroup.quaternion.copy(basisQuat).multiply(angleQuat);
        rig.bones[upperArmId].attach(armGroup);
        mountedNodes.push(armGroup);
      } else {
        // Offset along local +Y (shoulderFrame.along) by gap meters, then rotate by angleDeg
        armGroup.position.set(0, config.gap, 0);
        armGroup.rotation.z = THREE.MathUtils.degToRad(config.angleDeg);
        sideGroup.add(armGroup);
      }
    }

    if (!rig) {
      group.add(sideGroup);
    }
  }

  return {
    group,
    hiddenRegionIds: DOLL_HIDDEN_ARM_REGION_IDS,
    dispose: () => {
      for (const node of mountedNodes) node.removeFromParent();
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/** Build the same fitted skirt from the stored profile at either preview detail. */
export function makeDollSkirtGeometry(
  skirt: NonNullable<BodyGuideRecipe['dollSkirt']>,
  proportions: ProportionsConfig,
  closeup: boolean,
): THREE.BufferGeometry {
  const length = skirt.length * proportions.height * proportions.legLength;
  const hem = skirt.flare * proportions.hipWidth;
  const waist = 0.142 * proportions.torsoBulk * proportions.bulk;
  const top = 0.094 * proportions.torsoLength;
  const profile = [
    [hem, top - length],
    [hem * 0.89, top - length * 0.80],
    [hem * 0.65, top - length * 0.52],
    [Math.max(waist * 1.08, hem * 0.49), top - length * 0.24],
    [waist, top],
  ];
  const path = profile.map(([radius, y]) => new THREE.Vector2(radius, y));
  const inner = profile.slice().reverse().map(([radius, y]) => new THREE.Vector2(radius - 0.007, y));
  const geometry = new THREE.LatheGeometry([...path, ...inner, path[0]], closeup ? 40 : 16);
  geometry.scale(1, 1, 0.82);
  geometry.setAttribute('_outlineNormal', geometry.getAttribute('normal').clone());
  return geometry;
}
