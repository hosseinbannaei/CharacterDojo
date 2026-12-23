import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createRegularHumanPreset } from '../body/starters';
import { WEAPON_PRESETS } from '../parts/proceduralWeapons';
import { createMidnightDuchessProject } from './midnightDuchessProject';
import {
  createGothicGunwomanProject,
  createLowPolyMidnightDuchessProject,
} from './lowPolyProjects';
import {
  createProceduralActor,
  makeCharacterDocument,
  readCharacterDocument,
} from './runtime';

function expectFiniteActorMeshes(root: THREE.Object3D): number {
  let meshCount = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount++;
    const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    expect(pos, `missing position on ${obj.name}`).toBeDefined();
    if (!pos) return;
    for (let i = 0; i < pos.array.length; i++) {
      expect(Number.isFinite(pos.array[i]), `${obj.name} position[${i}] not finite`).toBe(true);
    }
  });
  return meshCount;
}

describe('low-poly target presets', () => {
  it('round-trips both target documents without mutating legacy Midnight Duchess or Regular Human', () => {
    const legacyDuchessBefore = JSON.stringify(createMidnightDuchessProject());
    const regularBefore = JSON.stringify(createRegularHumanPreset());

    const lpDuchess = createLowPolyMidnightDuchessProject();
    const gunwoman = createGothicGunwomanProject();

    expect(lpDuchess.proceduralBody.hairRecipe?.id).toBe('duchess_target_bob_v1');
    expect(gunwoman.proceduralBody.hairRecipe?.id).toBe('gunwoman_hair_v1');
    expect(lpDuchess.proceduralBody.wardrobe.some((w) => Boolean(w.rings))).toBe(true);
    expect(gunwoman.proceduralBody.wardrobe.some((w) => Boolean(w.rings))).toBe(true);

    const duchessDoc = makeCharacterDocument(lpDuchess);
    const gunwomanDoc = makeCharacterDocument(gunwoman);
    expect(readCharacterDocument(JSON.parse(JSON.stringify(duchessDoc))).project).toEqual(
      JSON.parse(JSON.stringify(lpDuchess)),
    );
    expect(readCharacterDocument(JSON.parse(JSON.stringify(gunwomanDoc))).project).toEqual(
      JSON.parse(JSON.stringify(gunwoman)),
    );

    expect(JSON.stringify(createMidnightDuchessProject())).toBe(legacyDuchessBefore);
    expect(JSON.stringify(createRegularHumanPreset())).toBe(regularBefore);
  });

  it('builds finite body and skinned clothing meshes and updates motion for both presets', () => {
    for (const project of [createLowPolyMidnightDuchessProject(), createGothicGunwomanProject()]) {
      const actor = createProceduralActor(makeCharacterDocument(project));
      try {
        const meshes = expectFiniteActorMeshes(actor.object);
        expect(meshes).toBeGreaterThan(0);
        actor.update(0.016, 'idle');
        actor.update(0.016, 'walk');
        expectFiniteActorMeshes(actor.object);
      } finally {
        actor.dispose();
      }
    }
  });

  it('registers procedural pistol preset and equips it on Gothic Gunwoman', () => {
    const pistol = WEAPON_PRESETS.find((w) => w.id === 'weapon/pistol');
    expect(pistol).toBeDefined();
    const geom = pistol!.createGeometry();
    try {
      const pos = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
      expect(pos).toBeDefined();
      expect(pos!.count).toBeGreaterThan(0);
      for (let i = 0; i < pos!.array.length; i++) {
        expect(Number.isFinite(pos!.array[i])).toBe(true);
      }
    } finally {
      geom.dispose();
    }
    expect(createGothicGunwomanProject().parts.weapon).toBe('weapon/pistol');
    expect(createLowPolyMidnightDuchessProject().parts.weapon).toBe('weapon/none');
  });

  it('compiles visible ring garment sleeves and collars and toggleable hand/foot overlays', () => {
    const duchess = createLowPolyMidnightDuchessProject();
    const gunwoman = createGothicGunwomanProject();

    const collectVisibleIds = (project: ReturnType<typeof createGothicGunwomanProject>) => {
      const actor = createProceduralActor(makeCharacterDocument(project));
      try {
        const layerIds: string[] = [];
        const wardrobeIds: string[] = [];
        const baseRegions: string[] = [];
        const footSkinPositions: number[] = [];
        let footWeightVertexCount = 0;
        actor.object.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
          if (typeof obj.userData.layerId === 'string') {
            layerIds.push(obj.userData.layerId);
            if (obj.userData.layerId === 'base' && typeof obj.userData.regionId === 'string') {
              baseRegions.push(obj.userData.regionId);
            }
          }
          if (typeof obj.userData.wardrobeLayerId === 'string') {
            wardrobeIds.push(obj.userData.wardrobeLayerId);
          }
          if (obj instanceof THREE.SkinnedMesh && obj.userData.layerId === 'base') {
            const footBone = actor.rig.bones['foot.L'];
            const footBoneIndex = footBone
              ? obj.skeleton.bones.indexOf(footBone)
              : obj.skeleton.bones.findIndex((b) => b.name === 'foot.L');
            const skinIndex = obj.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
            const skinWeight = obj.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
            const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
            if (footBoneIndex >= 0 && skinIndex && skinWeight && pos) {
              for (let i = 0; i < skinIndex.count; i++) {
                let hasFootWeight = false;
                for (let c = 0; c < 4; c++) {
                  if (skinIndex.getComponent(i, c) === footBoneIndex && skinWeight.getComponent(i, c) > 0) {
                    hasFootWeight = true;
                    break;
                  }
                }
                if (hasFootWeight) {
                  footWeightVertexCount++;
                  footSkinPositions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
                }
              }
            }
          }
        });
        return { layerIds, wardrobeIds, baseRegions, footWeightVertexCount, footSkinPositions };
      } finally {
        actor.dispose();
      }
    };

    const duchessIds = collectVisibleIds(duchess);
    expect(duchessIds.wardrobeIds).toContain('lp_duchess_collar_ring');
    expect(duchessIds.layerIds).toContain('lp_duchess_glove_hand_L');
    expect(duchessIds.layerIds).toContain('lp_duchess_boot_foot_L');

    const gunwomanIds = collectVisibleIds(gunwoman);
    expect(gunwomanIds.wardrobeIds).toContain('gw_choker_ring');
    expect(gunwomanIds.wardrobeIds).toContain('gw_puff_sleeve_L');
    expect(gunwomanIds.wardrobeIds).toContain('gw_puff_sleeve_R');
    expect(gunwomanIds.layerIds).toContain('gw_glove_hand_L');
    expect(gunwomanIds.layerIds).toContain('gw_boot_foot_L');

    // Toggling hand/foot overlays off leaves base skin meshes intact
    const gwNoOverlays = createGothicGunwomanProject();
    gwNoOverlays.proceduralBody.guideRecipe!.regions['hand.L']!.overlays = [];
    gwNoOverlays.proceduralBody.guideRecipe!.regions['foot.L']!.overlays = [];
    const gwNoOverlayIds = collectVisibleIds(gwNoOverlays);
    expect(gwNoOverlayIds.layerIds).not.toContain('gw_glove_hand_L');
    expect(gwNoOverlayIds.layerIds).not.toContain('gw_boot_foot_L');
    expect(gwNoOverlayIds.baseRegions).toContain('hand.L');
    expect(gwNoOverlayIds.footWeightVertexCount).toBeGreaterThan(0);
    expect(gwNoOverlayIds.footSkinPositions).toEqual(gunwomanIds.footSkinPositions);
  });

  it('applies distinct face configs, warm peach midtones, raised waist rings, and removes duplicate Duchess collar overlay', () => {
    const duchess = createLowPolyMidnightDuchessProject();
    const gunwoman = createGothicGunwomanProject();

    expect(duchess.material.primaryColor).toBe('#d8ae94');
    expect(gunwoman.material.primaryColor).toBe('#d6a78c');
    expect(duchess.proceduralBody.faceConfig?.presetId).toBe('duchess_lowpoly_crimson');
    expect(gunwoman.proceduralBody.faceConfig?.presetId).toBe('gunwoman_lowpoly_crimson');
    expect(duchess.proceduralBody.faceConfig?.eyes[0].opening).toBeLessThan(
      gunwoman.proceduralBody.faceConfig!.eyes[0].opening,
    );

    const neckOverlays = duchess.proceduralBody.guideRecipe?.regions.neck?.overlays ?? [];
    expect(neckOverlays.some((o) => o.id === 'lp_duchess_high_collar')).toBe(false);

    const dSkirt = duchess.proceduralBody.wardrobe.find((w) => w.id === 'lp_duchess_pleated_skirt');
    const gSkirt = gunwoman.proceduralBody.wardrobe.find((w) => w.id === 'gw_flared_mini_skirt');
    expect(dSkirt?.rings?.rings[0].distance).toBeCloseTo(0.45);
    expect(dSkirt?.rings?.rings[2].distance).toBeCloseTo(-0.5);
    expect(gSkirt?.rings?.rings[0].distance).toBeCloseTo(0.45);
    expect(gSkirt?.rings?.rings[2].distance).toBeCloseTo(-0.5);
    expect(gSkirt?.style.motifScale).toBe(5);
  });
});
