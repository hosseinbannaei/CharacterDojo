import * as THREE from 'three';
import { resetRigToRest } from '../motion/proceduralMotion';
import { WEAPON_PRESETS } from '../parts/proceduralWeapons';
import { applyProportions, type CanonicalRig } from '../rig/canonicalRig';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import { applyStylizedMaterialToObject, type StylizedMaterialBundle } from '../shaders/noirToonMaterial';
import { createProceduralAttachments } from './attachments';
import { bindProceduralBody, compileProceduralBody, getProceduralHeadScale } from './body';
import { createProceduralFace } from './face';
import { createFittedArmor } from './fittedWardrobe';

/** Build the same procedural character in the editor and game scene. Owns generated resources. */
export function assembleProceduralCharacter(
  rig: CanonicalRig,
  project: CharacterProjectV1,
  bundle: StylizedMaterialBundle,
  silhouetteMode = false,
) {
  applyProportions(rig, project.proportions);
  resetRigToRest(rig);
  rig.rootGroup.updateMatrixWorld(true);
  rig.skeleton.calculateInverses();

  const batch = compileProceduralBody(project.proceduralBody, project.proportions);
  const meshes: THREE.Mesh[] = batch.map((part) => {
    const mesh = bindProceduralBody(part, rig);
    rig.skinnedRoot.add(mesh);
    applyStylizedMaterialToObject(mesh, part.slot, bundle, project.material, silhouetteMode);
    return mesh;
  });

  const face = createProceduralFace(batch, project);
  rig.bones.head.add(face.group);
  const attachments = createProceduralAttachments(rig, {
    hair: project.proceduralBody.hair,
    cape: project.proceduralBody.cape,
    color: project.material.secondaryColor,
    headScale: getProceduralHeadScale(project.proceduralBody, project.proportions),
  });
  if (project.proceduralBody.armor) {
    const armor = createFittedArmor(batch, project);
    rig.bones.chest.add(armor);
    applyStylizedMaterialToObject(armor, 'accessory', bundle, project.material, silhouetteMode);
    meshes.push(armor);
  }
  const equipment = WEAPON_PRESETS.find(({ id }) => id === project.parts.weapon && id !== 'weapon/none');
  if (equipment) {
    const mesh = new THREE.Mesh(equipment.createGeometry(), bundle.accent);
    mesh.name = 'procedural_weapon';
    applyStylizedMaterialToObject(mesh, 'weapon', bundle, project.material, silhouetteMode);
    rig.sockets['weapon.R'].add(mesh);
    meshes.push(mesh);
  }
  return {
    update: attachments.update,
    dispose() {
      face.dispose();
      attachments.dispose();
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
    },
  };
}
