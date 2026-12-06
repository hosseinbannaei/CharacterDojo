import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const glbCache = new Map<string, THREE.Group>();

export async function loadCachedGlb(fileUrl: string): Promise<THREE.Group> {
  const cached = glbCache.get(fileUrl);
  if (cached) return cached.clone(true);
  const gltf = await loader.loadAsync(fileUrl);
  glbCache.set(fileUrl, gltf.scene);
  return gltf.scene.clone(true);
}
