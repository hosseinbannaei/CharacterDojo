import * as THREE from 'three';
import { createHeadStudyShader } from '../shaders/noirToonMaterial';
import { createScalpHeadGeometry } from './scalpGeometry';

export { headProfile, headSection, headFrontDepth } from './scalp';

/** Faceted blank study head. +Z is forward. */
export function createHairPreviewHead() {
  const group = new THREE.Group();
  const material = createHeadStudyShader();
  group.add(new THREE.Mesh(createScalpHeadGeometry(), material));
  const neck = new THREE.CylinderGeometry(.32,.43,.73,8);
  const neckMesh = new THREE.Mesh(neck,material);
  neckMesh.position.set(0,-1.32,-.13); group.add(neckMesh);
  return { group, dispose() {
    group.removeFromParent();
    group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    material.dispose();
  }};
}


