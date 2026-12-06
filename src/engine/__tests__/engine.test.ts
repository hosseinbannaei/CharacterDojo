import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyProportions, createCanonicalRig, CANONICAL_BONE_DEFS } from '../rig/canonicalRig';
import { evaluateProceduralMotion } from '../motion/proceduralMotion';
import { CharacterProjectV1Schema, MaterialStyleSchema, ProceduralMotionSchema, ProportionsSchema } from '../schema/characterSchema';
import { buildPartsFromSilhouetteSlices, extractSilhouetteSlices } from '../silhouette/silhouetteTo3D';
import { autoAlignPartToSlot } from '../parts/autoAlign';
import { buildCapsuleSkinnedPart } from '../rig/autoSkinner';
import { createStylizedMaterialBundle } from '../shaders/noirToonMaterial';

describe('Canonical 19-bone Rig & Procedural Motion', () => {
  it('creates exact canonical bone hierarchy with zero face/finger bones', () => {
    const rig = createCanonicalRig();
    expect(Object.keys(rig.bones).length).toBe(CANONICAL_BONE_DEFS.length);
    expect(rig.bones['head']).toBeDefined();
    expect(rig.bones['hand.L']).toBeDefined();
    expect(rig.bones['foot.R']).toBeDefined();
  });

  it('evaluates all 6 motion states without NaN or rotational drift', () => {
    const rig = createCanonicalRig();
    const states = ['idle', 'walk', 'run', 'melee', 'cast', 'ranged'] as const;

    for (const activeState of states) {
      const cfg = ProceduralMotionSchema.parse({ activeState, quantizeHz: 24 });
      evaluateProceduralMotion(rig, cfg, 1.25);

      for (const bone of Object.values(rig.bones)) {
        expect(Number.isFinite(bone.quaternion.x)).toBe(true);
        expect(Number.isFinite(bone.quaternion.y)).toBe(true);
        expect(Number.isFinite(bone.quaternion.z)).toBe(true);
        expect(Number.isFinite(bone.quaternion.w)).toBe(true);
        expect(Math.abs(bone.quaternion.length() - 1)).toBeLessThan(1e-4);
      }
    }
  });
});

describe('CharacterProjectV1Schema', () => {
  it('parses and validates default project config', () => {
    const project = CharacterProjectV1Schema.parse({});
    expect(project.skeleton).toBe('canonical_19_v1');
    expect(project.behavior.abilities.length).toBeGreaterThan(0);
  });
});

describe('2D Silhouette-to-3D Reconstructor', () => {
  it('extracts slices and builds rigged 3D low-poly parts from a synthetic silhouette', () => {
    const width = 64;
    const height = 64;
    const data = new Uint8ClampedArray(width * height * 4);

    // White background
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }

    // Draw dark humanoid silhouette in center
    const fillRect = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const idx = (y * width + x) * 4;
          data[idx] = 10;
          data[idx + 1] = 10;
          data[idx + 2] = 10;
        }
      }
    };
    fillRect(28, 4, 36, 12);  // head
    fillRect(22, 14, 42, 34); // torso
    fillRect(14, 16, 20, 32); // arm R
    fillRect(44, 16, 50, 32); // arm L
    fillRect(23, 35, 30, 58); // leg R
    fillRect(34, 35, 41, 58); // leg L

    const imgData = { width, height, data } as unknown as ImageData;
    const slices = extractSilhouetteSlices(imgData, 20);
    expect(slices.length).toBe(20);

    const parts = buildPartsFromSilhouetteSlices(slices);
    expect(parts.head.getAttribute('position').count).toBeGreaterThan(12);
    expect(parts.torso.getAttribute('position').count).toBeGreaterThan(12);
    expect(parts.upperLegL.getAttribute('position').count).toBeGreaterThan(12);
  });
});

describe('Decoupled Rig Proportions, Auto-Align & Capsule Auto-Skinning', () => {
  it('decouples rig bone lengths from part thickness', () => {
    const rig = createCanonicalRig();
    const p = ProportionsSchema.parse({
      legLength: 1.3,
      armLength: 1.25,
      armThickness: 1.6,
      legThickness: 0.7,
    });
    applyProportions(rig, p);
    expect(rig.bones['lowerArm.L'].position.y).toBeCloseTo(-0.26 * 1.25, 4);
    expect(rig.bones['lowerLeg.L'].position.y).toBeCloseTo(-0.46 * 1.3, 4);
    expect(rig.bones.hips.position.y).toBeCloseTo(0.09 + 0.87 * 1.3, 4);
    expect(rig.sockets['upperArm.L'].scale.x).toBeCloseTo(1.6, 4);
    expect(rig.sockets['upperArm.L'].scale.y).toBeCloseTo(1.25, 4);
  });

  it('aligns a horizontal limb box onto the vertical lowerArm bone line', () => {
    const geo = new THREE.BoxGeometry(0.8, 0.12, 0.12);
    const mesh = new THREE.Mesh(geo);
    const grp = new THREE.Group();
    grp.add(mesh);

    const tr = autoAlignPartToSlot(grp, 'lowerArm');
    expect(tr.scale[0]).toBeCloseTo(0.23 / 0.8, 2);

    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(...tr.position),
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          THREE.MathUtils.degToRad(tr.rotation[0]),
          THREE.MathUtils.degToRad(tr.rotation[1]),
          THREE.MathUtils.degToRad(tr.rotation[2]),
          'XYZ',
        ),
      ),
      new THREE.Vector3(...tr.scale),
    );
    const box = new THREE.Box3().setFromObject(new THREE.Mesh(geo.clone().applyMatrix4(mat)));
    const size = new THREE.Vector3();
    box.getSize(size);
    expect(size.y).toBeCloseTo(0.23, 2);
  });

  it('skins a full two-bone leg mesh cleanly across upperLeg and lowerLeg', () => {
    const rig = createCanonicalRig();
    const matBundle = createStylizedMaterialBundle(MaterialStyleSchema.parse({}));
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.87, 0.1, 1, 8, 1));
    const entry = {
      id: 'upperLeg/Leg_01',
      name: 'Leg_01',
      slot: 'upperLeg',
      file: '',
      verts: 100,
      faces: 50,
      coversSlots: ['lowerLeg'],
      skinMode: 'auto' as const,
      defaultTransform: {
        position: [0, -0.205, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
    };

    const group = buildCapsuleSkinnedPart(
      mesh,
      'upperLeg',
      'L',
      entry,
      rig,
      ProportionsSchema.parse({}),
      matBundle,
      MaterialStyleSchema.parse({}),
      false,
      new THREE.Matrix4(),
    );

    const skinned = group.children[0];
    expect(skinned).toBeInstanceOf(THREE.SkinnedMesh);
    const sk = skinned as THREE.SkinnedMesh;
    const upperIdx = rig.skeleton.bones.findIndex((b) => b.name === 'upperLeg.L');
    const lowerIdx = rig.skeleton.bones.findIndex((b) => b.name === 'lowerLeg.L');
    const idxAttr = sk.geometry.attributes.skinIndex;
    const wAttr = sk.geometry.attributes.skinWeight;

    let hasUpper = false;
    let hasLower = false;
    for (let i = 0; i < idxAttr.count; i++) {
      for (let k = 0; k < 4; k++) {
        const b = idxAttr.getComponent(i, k);
        const w = wAttr.getComponent(i, k);
        if (b === upperIdx && w > 0.4) hasUpper = true;
        if (b === lowerIdx && w > 0.4) hasLower = true;
      }
    }
    expect(hasUpper).toBe(true);
    expect(hasLower).toBe(true);
    matBundle.dispose();
  });
});
