import * as THREE from 'three';
import { buildProceduralFaceLayers } from '../face/illustratedFace';
import { DEFAULT_PROCEDURAL_FACE_CONFIG } from '../face/proceduralFaceSchema';
import { computeBoneRestWorldPositions } from '../rig/canonicalRig';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import { getProceduralHeadScale, type ProceduralBodyMesh } from './body';

const LEFT_EYE = [[-0.064, 0.102], [-0.019, 0.091], [-0.027, 0.077], [-0.059, 0.083]] as const;
const VISOR = [[-0.07, 0.099], [0, 0.086], [0.07, 0.099], [0.061, 0.079], [0, 0.068], [-0.061, 0.079]] as const;
type Polygon = ReadonlyArray<readonly [number, number]>;

function grinFeatures(eyes: Polygon[]) {
  const marks: Polygon[] = [];
  const brows: Polygon[] = [];
  for (const side of [-1, 1]) {
    const cx = side * 0.041;
    const cy = 0.091;
    marks.push([[cx - .010, cy - .008], [cx - .006, cy - .010], [cx + .010, cy + .008], [cx + .006, cy + .010]]);
    marks.push([[cx - .010, cy + .008], [cx - .006, cy + .010], [cx + .010, cy - .008], [cx + .006, cy - .010]]);
    brows.push([[side * .023, .119], [side * .058, .131], [side * .060, .123], [side * .026, .113]]);
  }
  const edge: Array<[number, number]> = [[-.054, .061], [-.030, .052], [0, .049], [.030, .052], [.054, .061]];
  for (let i = 8; i >= 0; i--) {
    const x = (i - 4) * .0135;
    edge.push([x, .028 + .022 * Math.pow(x / .054, 2) + (i % 2) * .010]);
  }
  return [
    ...eyes.map((polygon) => ({ polygon, ink: 'glow', depth: 0 })),
    ...brows.map((polygon) => ({ polygon, ink: 'ivory', depth: 0 })),
    ...marks.map((polygon) => ({ polygon, ink: 'ivory', depth: .0018 })),
    { polygon: [[-.058, .063], [0, .047], [.058, .063], [.045, .039], [.024, .022], [0, .018], [-.024, .022], [-.045, .039]] as Polygon, ink: 'ink', depth: 0 },
    { polygon: edge, ink: 'ivory', depth: .0016 },
  ];
}

function buildIllustratedFaceMeshes(
  group: THREE.Group,
  surface: THREE.Mesh,
  head: THREE.Vector3,
  scale: number,
  project: CharacterProjectV1,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
) {
  const config = project.faceMask;
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3(0, 0, -1);
  const rotation = THREE.MathUtils.degToRad(config.tilt);
  const cosR = Math.cos(rotation);
  const sinR = Math.sin(rotation);
  const center = 0.084;
  const faceConfig = project.proceduralBody.faceConfig ?? DEFAULT_PROCEDURAL_FACE_CONFIG;
  const layers = buildProceduralFaceLayers(faceConfig);

  // Group layers that share (part, color, depth, symbol tint, emissive) to minimize draw calls
  const buckets = new Map<
    string,
    {
      part: string;
      color: string;
      depth: number;
      useSymbolColor: boolean;
      emissiveScale: number;
      positions: number[];
    }
  >();

  for (const layer of layers) {
    const points = layer.polygon.map(([x, y]) => {
      const dy = y - center;
      return new THREE.Vector2(
        (x * cosR - dy * sinR) * config.scale * scale,
        (center + (x * sinR + dy * cosR) * config.scale + (config.offsetY - 0.01) * 0.25) * scale,
      );
    });
    if (points.length < 3) continue;

    const offset = (0.0018 + layer.depth * 0.00032) * scale;
    const cache = new Map<string, number[] | null>();
    const pointOnHead = ({ x, y }: THREE.Vector2): number[] | null => {
      const key = `${x.toFixed(6)},${y.toFixed(6)}`;
      const previous = cache.get(key);
      if (previous !== undefined) return previous;
      ray.set(new THREE.Vector3(head.x + x, head.y + y, head.z + 0.7), direction);
      const hit = ray.intersectObject(surface, false)[0];
      if (!hit) {
        cache.set(key, null);
        return null;
      }
      const nx = hit.face ? hit.face.normal.x : 0;
      const ny = hit.face ? hit.face.normal.y : 0;
      const nz = hit.face ? hit.face.normal.z : 1;
      const bx = nx * 0.70;
      const by = ny * 0.70;
      const bz = nz * 0.70 + 0.30;
      const blen = Math.hypot(bx, by, bz) || 1;
      const point = [
        x + (bx / blen) * offset,
        y + (by / blen) * offset,
        hit.point.z - head.z + (bz / blen) * offset,
      ];
      cache.set(key, point);
      return point;
    };

    const projected: number[] = [];
    const emit = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2, level: number) => {
      if (level <= 0) {
        const pa = pointOnHead(a);
        const pb = pointOnHead(b);
        const pc = pointOnHead(c);
        if (pa && pb && pc) projected.push(...pa, ...pb, ...pc);
        return;
      }
      const ab = a.clone().lerp(b, 0.5);
      const bc = b.clone().lerp(c, 0.5);
      const ca = c.clone().lerp(a, 0.5);
      emit(a, ab, ca, level - 1);
      emit(ab, b, bc, level - 1);
      emit(ca, bc, c, level - 1);
      emit(ab, bc, ca, level - 1);
    };

    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(points, [])) {
      emit(points[a], points[b], points[c], layer.subdivide);
    }
    if (!projected.length) continue;

    const useSymbolColor = Boolean(layer.useSymbolColor);
    const emissiveScale = layer.emissiveScale ?? 0;
    const bucketKey = `${layer.part}|${layer.color}|${layer.depth}|${useSymbolColor ? 1 : 0}|${emissiveScale}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        part: layer.part,
        color: layer.color,
        depth: layer.depth,
        useSymbolColor,
        emissiveScale,
        positions: [],
      };
      buckets.set(bucketKey, bucket);
    }
    bucket.positions.push(...projected);
  }

  const symbolColor = new THREE.Color(config.color);
  const glow = Math.max(0, config.emissiveIntensity);

  for (const bucket of buckets.values()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
    geometry.computeVertexNormals();
    geometries.push(geometry);

    const glowMultiplier = bucket.emissiveScale > 0 ? 1.0 + glow * bucket.emissiveScale : 1.0;
    let materialColor: THREE.Color;
    if (bucket.useSymbolColor && bucket.part === 'iris') {
      materialColor = symbolColor.clone().multiplyScalar(glowMultiplier);
    } else if (bucket.useSymbolColor && bucket.part === 'irisLower') {
      materialColor = symbolColor
        .clone()
        .lerp(new THREE.Color('#ffffff'), 0.28)
        .multiplyScalar(glowMultiplier);
    } else {
      materialColor = new THREE.Color(bucket.color).multiplyScalar(glowMultiplier);
    }

    const material = new THREE.MeshBasicMaterial({
      color: materialColor,
      toneMapped: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1 - bucket.depth * 0.5,
      polygonOffsetUnits: -1 - bucket.depth * 0.5,
    });
    materials.push(material);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `face_illustrated_${bucket.part}`;
    mesh.renderOrder = 10 + Math.round(bucket.depth * 2);
    group.add(mesh);
  }
}

/**
 * Draw numeric 2D vector features on the generated head by projecting each point
 * onto its rest surface. Tessellation keeps the face attached around curvature.
 */
export function createProceduralFace(
  meshes: ProceduralBodyMesh[],
  project: CharacterProjectV1,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'procedural_face';
  const headGeometry = meshes.find(({ slot }) => slot === 'head' || slot === 'body')?.geometry;
  if (project.proceduralBody.face === 'blank' || !headGeometry) return { group, dispose: () => {} };

  const config = project.faceMask;
  const head = computeBoneRestWorldPositions(project.proportions).head;
  const scale = getProceduralHeadScale(project.proceduralBody, project.proportions);
  const surfaceMaterial = new THREE.MeshBasicMaterial();
  const surface = new THREE.Mesh(headGeometry, surfaceMaterial);
  const geometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];

  if (project.proceduralBody.face === 'illustrated') {
    buildIllustratedFaceMeshes(group, surface, head, scale, project, geometries, extraMaterials);
    surfaceMaterial.dispose();
    return {
      group,
      dispose: () => {
        group.removeFromParent();
        for (const geometry of geometries) geometry.dispose();
        for (const material of extraMaterials) material.dispose();
      },
    };
  }

  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3(0, 0, -1);
  const color = new THREE.Color(config.color).multiplyScalar(Math.max(0.35, config.emissiveIntensity));
  const palette = new Map<string, THREE.MeshBasicMaterial>();
  const rotation = THREE.MathUtils.degToRad(config.tilt);
  const center = 0.090;
  const rightEye = [...LEFT_EYE].reverse().map(([x, y]) => [-x, y] as const);
  const features = project.proceduralBody.face === 'visor' ? [VISOR] : [LEFT_EYE, rightEye];
  const isGrin = project.proceduralBody.face === 'grin';
  const layers = isGrin ? grinFeatures(features) : features.map((polygon) => ({ polygon, ink: 'glow', depth: 0 }));

  for (const { polygon, ink, depth } of layers) {
    const points = polygon.map(([x, y]) => {
      const dy = y - center;
      return new THREE.Vector2(
        (x * Math.cos(rotation) - dy * Math.sin(rotation)) * config.scale * scale,
        (center + (x * Math.sin(rotation) + dy * Math.cos(rotation)) * config.scale
          + (config.offsetY - 0.02) * 0.25) * scale,
      );
    });
    const projected: number[] = [];
    const cache = new Map<string, number[] | null>();
    const pointOnHead = ({ x, y }: THREE.Vector2) => {
      const key = `${x},${y}`;
      const previous = cache.get(key);
      if (previous !== undefined) return previous;
      ray.set(new THREE.Vector3(head.x + x, head.y + y, 0.7), direction);
      const hit = ray.intersectObject(surface, false)[0];
      const point = hit ? [x, y, hit.point.z - head.z + 0.004 * scale + depth] : null;
      cache.set(key, point);
      return point;
    };
    const emit = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2, level: number) => {
      if (level === 0) {
        const triangle = [pointOnHead(a), pointOnHead(b), pointOnHead(c)];
        if (triangle.every((point) => point !== null)) projected.push(...triangle.flatMap((point) => point ?? []));
        return;
      }
      const ab = a.clone().lerp(b, 0.5);
      const bc = b.clone().lerp(c, 0.5);
      const ca = c.clone().lerp(a, 0.5);
      emit(a, ab, ca, level - 1);
      emit(ab, b, bc, level - 1);
      emit(ca, bc, c, level - 1);
      emit(ab, bc, ca, level - 1);
    };
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(points, [])) {
      emit(points[a], points[b], points[c], isGrin ? 1 : 2);
    }
    if (!projected.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(projected, 3));
    geometry.computeVertexNormals();
    geometries.push(geometry);
    let material = palette.get(ink);
    if (!material) {
      material = new THREE.MeshBasicMaterial({
        color: ink === 'glow' ? color : ink === 'ivory' ? '#f6ecff' : '#08060b',
        toneMapped: false, side: THREE.DoubleSide,
      });
      palette.set(ink, material);
    }
    const layer = new THREE.Mesh(geometry, material);
    layer.name = `face_${ink}`;
    group.add(layer);
  }
  surfaceMaterial.dispose();
  return {
    group,
    dispose: () => {
      group.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      for (const material of palette.values()) material.dispose();
    },
  };
}
