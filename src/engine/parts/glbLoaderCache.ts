import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const glbCache = new Map<string, THREE.Group>();

/**
 * GLTFExporter prefixes custom attributes with `_` and GLTFLoader lowercases
 * unknown semantics. Normalise them back so PartKit-authored meshes keep the
 * exact names their shaders expect (`_outlineNormal`, `zone`).
 */
function normalizeCustomAttributes(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    const geo = child.geometry;
    const renames: Array<[string, string]> = [
      ['__outlinenormal', '_outlineNormal'],
      ['_outlinenormal', '_outlineNormal'],
      ['outlinenormal', '_outlineNormal'],
      ['_zone', 'zone'],
    ];
    for (const [from, to] of renames) {
      const attr = geo.getAttribute(from);
      if (attr && !geo.getAttribute(to)) {
        geo.deleteAttribute(from);
        geo.setAttribute(to, attr);
      }
    }
  });
}

export async function loadCachedGlb(fileUrl: string): Promise<THREE.Group> {
  const cached = glbCache.get(fileUrl);
  if (cached) return cached.clone(true);
  const gltf = await loader.loadAsync(fileUrl);
  normalizeCustomAttributes(gltf.scene);
  glbCache.set(fileUrl, gltf.scene);
  return gltf.scene.clone(true);
}
