import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import { makeCharacterDocument } from '../procedural/document';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportCharacterJson(project: CharacterProjectV1): void {
  const json = JSON.stringify(makeCharacterDocument(project));
  const blob = new Blob([json], { type: 'application/json' });
  triggerDownload(blob, `${project.id || 'character'}.character.json`);
}

/**
 * Exports the assembled character hierarchy (canonical 19-bone rig + modular/silhouette meshes + SVG mask)
 * as a standard binary .glb file. Converts custom ShaderMaterials to MeshStandardMaterial copies
 * during export so Godot/Unity/Unreal/Blender import colors cleanly.
 */
export async function exportCharacterGlb(
  rootGroup: THREE.Group,
  project: CharacterProjectV1,
): Promise<void> {
  const exporter = new GLTFExporter();

  // Clone hierarchy cleanly with SkeletonUtils so SkinnedMeshes re-bind to cloned bones
  const exportRoot = SkeletonUtils.clone(rootGroup) as THREE.Group;
  const primaryCol = new THREE.Color(project.material.primaryColor);
  const secondaryCol = new THREE.Color(project.material.secondaryColor);
  const accentCol = new THREE.Color(project.material.accentColor);

  exportRoot.traverse((obj) => {
    if (obj.userData.nativeOnly) obj.visible = false;
    if (obj instanceof THREE.SkeletonHelper) {
      obj.visible = false;
    }
    if (obj instanceof THREE.Mesh) {
      if (obj.userData.isOutline) {
        obj.visible = false;
        return;
      }
      if (obj.material instanceof THREE.ShaderMaterial) {
        const col = obj.name.includes('weapon')
          ? accentCol
          : obj.name.includes('torso') || obj.name.includes('pelvis')
            ? secondaryCol
            : primaryCol;
        obj.material = new THREE.MeshStandardMaterial({
          color: col,
          roughness: 0.78,
          metalness: 0.15,
          flatShading: project.material.flatShading,
          side: THREE.DoubleSide,
        });
      }
    }
  });

  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      exportRoot,
      (res) => resolve(res as ArrayBuffer),
      (err) => reject(err),
      { binary: true },
    );
  });

  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  triggerDownload(blob, `${project.id || 'character'}.glb`);
}
