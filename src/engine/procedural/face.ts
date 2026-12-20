import * as THREE from 'three';
import {
  FaceExpressionController,
  NEUTRAL_FACE_EXPRESSION,
  shouldAnimateProceduralFace,
  type FaceExpressionState,
} from '../face/faceExpression';
import { HeadSurfaceMap } from '../face/faceSurfaceMap';
import { buildProceduralFaceLayers, type IllustratedFacePart } from '../face/illustratedFace';
import { DEFAULT_PROCEDURAL_FACE_CONFIG } from '../face/proceduralFaceSchema';
import { computeBoneRestWorldPositions } from '../rig/canonicalRig';
import type { CharacterProjectV1 } from '../schema/characterSchema';
import { getProceduralHeadScale, type ProceduralBodyMesh } from './body';

export interface ProceduralFaceOptions {
  /** Enable blink & gaze runtime animation (default false). */
  animate?: boolean;
  /** Explicit opt-in for symbolic presets (default false). */
  animateSymbolic?: boolean;
}

export interface ProceduralFaceStats {
  meshCount: number;
  lastUpdateMs: number;
  animated: boolean;
}

export interface ProceduralFaceHandle {
  group: THREE.Group;
  update?: (dt: number) => void;
  setExpression?: (state: Partial<FaceExpressionState>) => void;
  /** Non-destructive restrained expression channel [0, 1] that preserves auto-blink and gaze. */
  setExpressionWeight?: (weight: number) => void;
  resetExpression?: () => void;
  setPaused?: (paused: boolean) => void;
  setTime?: (timeSeconds: number) => void;
  getExpression?: () => Readonly<FaceExpressionState>;
  getStats?: () => ProceduralFaceStats;
  dispose: () => void;
}

const EYE_PARTS = new Set<IllustratedFacePart>([
  'sclera',
  'iris',
  'irisLower',
  'pupil',
  'highlight',
  'upperLid',
  'upperCrease',
  'lowerLid',
]);

const EXPRESSION_PARTS = new Set<IllustratedFacePart>([
  'brow',
  'lipUpper',
  'lipLower',
  'lipLine',
  'lipHighlight',
]);

const DYNAMIC_PARTS = new Set<IllustratedFacePart>([
  ...EYE_PARTS,
  ...EXPRESSION_PARTS,
]);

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

interface DynamicFaceBucket {
  key: string;
  part: string;
  depth: number;
  geometry: THREE.BufferGeometry;
  posAttr: THREE.BufferAttribute;
  buffer: Float32Array;
  cursor: number;
}

function projectTriangleIntoBucket(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  level: number,
  offset: number,
  surfaceMap: HeadSurfaceMap,
  bucket: DynamicFaceBucket,
): void {
  if (level <= 0) {
    if (bucket.cursor + 9 > bucket.buffer.length) return;
    const c0 = bucket.cursor;
    if (!surfaceMap.sampleInto(ax, ay, offset, bucket.buffer, c0)) return;
    if (!surfaceMap.sampleInto(bx, by, offset, bucket.buffer, c0 + 3)) return;
    if (!surfaceMap.sampleInto(cx, cy, offset, bucket.buffer, c0 + 6)) return;
    bucket.cursor = c0 + 9;
    return;
  }
  const abx = (ax + bx) * 0.5;
  const aby = (ay + by) * 0.5;
  const bcx = (bx + cx) * 0.5;
  const bcy = (by + cy) * 0.5;
  const cax = (cx + ax) * 0.5;
  const cay = (cy + ay) * 0.5;
  const next = level - 1;
  projectTriangleIntoBucket(ax, ay, abx, aby, cax, cay, next, offset, surfaceMap, bucket);
  projectTriangleIntoBucket(abx, aby, bx, by, bcx, bcy, next, offset, surfaceMap, bucket);
  projectTriangleIntoBucket(cax, cay, bcx, bcy, cx, cy, next, offset, surfaceMap, bucket);
  projectTriangleIntoBucket(abx, aby, bcx, bcy, cax, cay, next, offset, surfaceMap, bucket);
}

function buildIllustratedFaceMeshes(
  group: THREE.Group,
  surface: THREE.Mesh,
  head: THREE.Vector3,
  scale: number,
  project: CharacterProjectV1,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  options: ProceduralFaceOptions = {},
): Omit<ProceduralFaceHandle, 'group' | 'dispose'> {
  const config = project.faceMask;
  const rotation = THREE.MathUtils.degToRad(config.tilt);
  const cosR = Math.cos(rotation);
  const sinR = Math.sin(rotation);
  const center = 0.084;
  const faceConfig = project.proceduralBody.faceConfig ?? DEFAULT_PROCEDURAL_FACE_CONFIG;
  const animated = Boolean(
    options.animate && shouldAnimateProceduralFace(faceConfig, options.animateSymbolic),
  );
  const layers = buildProceduralFaceLayers(faceConfig, NEUTRAL_FACE_EXPRESSION);

  if (!animated) {
    const ray = new THREE.Raycaster();
    const direction = new THREE.Vector3(0, 0, -1);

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

    const meshCount = buckets.size;
    return {
      getStats: () => ({ meshCount, lastUpdateMs: 0, animated: false }),
    };
  }

  // Animated path: bake HeadSurfaceMap once, keep static buckets static, and pre-allocate
  // dynamic eye buckets for zero-raycast, zero-rebuild in-place vertex updates.
  const surfaceMap = HeadSurfaceMap.bake(surface, head, scale, 32);
  const symbolColor = new THREE.Color(config.color);
  const glow = Math.max(0, config.emissiveIntensity);

  const staticBuckets = new Map<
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

  const dynamicBuckets = new Map<string, DynamicFaceBucket>();

  const makeMaterial = (
    part: string,
    color: string,
    depth: number,
    useSymbolColor: boolean,
    emissiveScale: number,
  ) => {
    const glowMultiplier = emissiveScale > 0 ? 1.0 + glow * emissiveScale : 1.0;
    let materialColor: THREE.Color;
    if (useSymbolColor && part === 'iris') {
      materialColor = symbolColor.clone().multiplyScalar(glowMultiplier);
    } else if (useSymbolColor && part === 'irisLower') {
      materialColor = symbolColor
        .clone()
        .lerp(new THREE.Color('#ffffff'), 0.28)
        .multiplyScalar(glowMultiplier);
    } else {
      materialColor = new THREE.Color(color).multiplyScalar(glowMultiplier);
    }
    const material = new THREE.MeshBasicMaterial({
      color: materialColor,
      toneMapped: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1 - depth * 0.5,
      polygonOffsetUnits: -1 - depth * 0.5,
    });
    materials.push(material);
    return material;
  };

  // First pass: create static buckets and size/create dynamic buckets from neutral pose
  const tempPos = [0, 0, 0];
  for (const layer of layers) {
    const points = layer.polygon.map(([x, y]) => {
      const dy = y - center;
      return new THREE.Vector2(
        (x * cosR - dy * sinR) * config.scale * scale,
        (center + (x * sinR + dy * cosR) * config.scale + (config.offsetY - 0.01) * 0.25) * scale,
      );
    });
    if (points.length < 3) continue;

    const useSymbolColor = Boolean(layer.useSymbolColor);
    const emissiveScale = layer.emissiveScale ?? 0;
    const bucketKey = `${layer.part}|${layer.color}|${layer.depth}|${useSymbolColor ? 1 : 0}|${emissiveScale}`;
    const offset = (0.0018 + layer.depth * 0.00032) * scale;
    const tris = THREE.ShapeUtils.triangulateShape(points, []);

    if (DYNAMIC_PARTS.has(layer.part)) {
      let db = dynamicBuckets.get(bucketKey);
      if (!db) {
        const estimatedFloats = Math.max(tris.length * (1 << (layer.subdivide * 2)) * 9 * 3, 768 * 3);
        const buffer = new Float32Array(estimatedFloats);
        const geometry = new THREE.BufferGeometry();
        const posAttr = new THREE.BufferAttribute(buffer, 3);
        posAttr.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('position', posAttr);
        geometries.push(geometry);

        const material = makeMaterial(
          layer.part,
          layer.color,
          layer.depth,
          useSymbolColor,
          emissiveScale,
        );
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = `face_illustrated_${layer.part}`;
        mesh.renderOrder = 10 + Math.round(layer.depth * 2);
        mesh.frustumCulled = false;
        group.add(mesh);

        db = {
          key: bucketKey,
          part: layer.part,
          depth: layer.depth,
          geometry,
          posAttr,
          buffer,
          cursor: 0,
        };
        dynamicBuckets.set(bucketKey, db);
      }
      for (const [a, b, c] of tris) {
        projectTriangleIntoBucket(
          points[a].x,
          points[a].y,
          points[b].x,
          points[b].y,
          points[c].x,
          points[c].y,
          layer.subdivide,
          offset,
          surfaceMap,
          db,
        );
      }
    } else {
      let sb = staticBuckets.get(bucketKey);
      if (!sb) {
        sb = {
          part: layer.part,
          color: layer.color,
          depth: layer.depth,
          useSymbolColor,
          emissiveScale,
          positions: [],
        };
        staticBuckets.set(bucketKey, sb);
      }
      const emitStatic = (
        ax: number,
        ay: number,
        bx: number,
        by: number,
        cx: number,
        cy: number,
        level: number,
      ) => {
        if (level <= 0) {
          if (!surfaceMap.sampleInto(ax, ay, offset, tempPos, 0)) return;
          const x0 = tempPos[0], y0 = tempPos[1], z0 = tempPos[2];
          if (!surfaceMap.sampleInto(bx, by, offset, tempPos, 0)) return;
          const x1 = tempPos[0], y1 = tempPos[1], z1 = tempPos[2];
          if (!surfaceMap.sampleInto(cx, cy, offset, tempPos, 0)) return;
          sb!.positions.push(x0, y0, z0, x1, y1, z1, tempPos[0], tempPos[1], tempPos[2]);
          return;
        }
        const abx = (ax + bx) * 0.5;
        const aby = (ay + by) * 0.5;
        const bcx = (bx + cx) * 0.5;
        const bcy = (by + cy) * 0.5;
        const cax = (cx + ax) * 0.5;
        const cay = (cy + ay) * 0.5;
        const next = level - 1;
        emitStatic(ax, ay, abx, aby, cax, cay, next);
        emitStatic(abx, aby, bx, by, bcx, bcy, next);
        emitStatic(cax, cay, bcx, bcy, cx, cy, next);
        emitStatic(abx, aby, bcx, bcy, cax, cay, next);
      };
      for (const [a, b, c] of tris) {
        emitStatic(
          points[a].x,
          points[a].y,
          points[b].x,
          points[b].y,
          points[c].x,
          points[c].y,
          layer.subdivide,
        );
      }
    }
  }

  for (const db of dynamicBuckets.values()) {
    db.posAttr.needsUpdate = true;
    db.geometry.setDrawRange(0, db.cursor / 3);
    db.geometry.computeBoundingSphere();
  }

  for (const sb of staticBuckets.values()) {
    if (!sb.positions.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(sb.positions, 3));
    geometry.computeVertexNormals();
    geometries.push(geometry);
    const material = makeMaterial(sb.part, sb.color, sb.depth, sb.useSymbolColor, sb.emissiveScale);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `face_illustrated_${sb.part}`;
    mesh.renderOrder = 10 + Math.round(sb.depth * 2);
    group.add(mesh);
  }

  const controller = new FaceExpressionController();
  controller.consumeDirty(); // neutral already baked above
  let lastUpdateMs = 0;
  let appliedState: FaceExpressionState = { ...NEUTRAL_FACE_EXPRESSION };
  const ptsByLen = new Map<number, THREE.Vector2[]>();

  const applyExpressionToBuffers = (expression: FaceExpressionState) => {
    const updateEyes =
      Math.abs(expression.blinkL - appliedState.blinkL) > 1e-6 ||
      Math.abs(expression.blinkR - appliedState.blinkR) > 1e-6 ||
      Math.abs(expression.gazeX - appliedState.gazeX) > 1e-6 ||
      Math.abs(expression.gazeY - appliedState.gazeY) > 1e-6;
    const updateBrowLip =
      Math.abs((expression.expression ?? 0) - (appliedState.expression ?? 0)) > 1e-6;
    if (!updateEyes && !updateBrowLip) return;

    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    for (const db of dynamicBuckets.values()) {
      const part = db.part as IllustratedFacePart;
      if ((updateEyes && EYE_PARTS.has(part)) || (updateBrowLip && EXPRESSION_PARTS.has(part))) {
        db.cursor = 0;
      }
    }

    const nextLayers = buildProceduralFaceLayers(faceConfig, expression);
    for (const layer of nextLayers) {
      const shouldUpdate =
        (updateEyes && EYE_PARTS.has(layer.part)) ||
        (updateBrowLip && EXPRESSION_PARTS.has(layer.part));
      if (!shouldUpdate) continue;
      const useSymbolColor = Boolean(layer.useSymbolColor);
      const emissiveScale = layer.emissiveScale ?? 0;
      const bucketKey = `${layer.part}|${layer.color}|${layer.depth}|${useSymbolColor ? 1 : 0}|${emissiveScale}`;
      const db = dynamicBuckets.get(bucketKey);
      if (!db) continue;

      const n = layer.polygon.length;
      if (n < 3) continue;
      let pts = ptsByLen.get(n);
      if (!pts) {
        pts = Array.from({ length: n }, () => new THREE.Vector2());
        ptsByLen.set(n, pts);
      }
      for (let i = 0; i < n; i++) {
        const [x, y] = layer.polygon[i];
        const dy = y - center;
        pts[i].set(
          (x * cosR - dy * sinR) * config.scale * scale,
          (center + (x * sinR + dy * cosR) * config.scale + (config.offsetY - 0.01) * 0.25) * scale,
        );
      }

      const offset = (0.0018 + layer.depth * 0.00032) * scale;
      const tris = THREE.ShapeUtils.triangulateShape(pts, []);
      for (const [a, b, c] of tris) {
        projectTriangleIntoBucket(
          pts[a].x,
          pts[a].y,
          pts[b].x,
          pts[b].y,
          pts[c].x,
          pts[c].y,
          layer.subdivide,
          offset,
          surfaceMap,
          db,
        );
      }
    }

    for (const db of dynamicBuckets.values()) {
      const part = db.part as IllustratedFacePart;
      if ((updateEyes && EYE_PARTS.has(part)) || (updateBrowLip && EXPRESSION_PARTS.has(part))) {
        db.posAttr.needsUpdate = true;
        db.geometry.setDrawRange(0, db.cursor / 3);
      }
    }
    appliedState = {
      blinkL: expression.blinkL,
      blinkR: expression.blinkR,
      gazeX: expression.gazeX,
      gazeY: expression.gazeY,
      expression: expression.expression ?? 0,
    };
    lastUpdateMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  };

  const meshCount = dynamicBuckets.size + staticBuckets.size;

  return {
    update: (dt: number) => {
      if (controller.step(dt)) {
        applyExpressionToBuffers(controller.getState());
      }
    },
    setExpression: (state: Partial<FaceExpressionState>) => {
      controller.setExpression(state);
      if (controller.consumeDirty()) {
        applyExpressionToBuffers(controller.getState());
      }
    },
    setExpressionWeight: (weight: number) => {
      controller.setExpressionWeight(weight);
      if (controller.consumeDirty()) {
        applyExpressionToBuffers(controller.getState());
      }
    },
    resetExpression: () => {
      controller.reset();
      if (controller.consumeDirty()) {
        applyExpressionToBuffers(controller.getState());
      }
    },
    setPaused: (paused: boolean) => {
      controller.setPaused(paused);
    },
    setTime: (timeSeconds: number) => {
      controller.setTime(timeSeconds);
      if (controller.consumeDirty()) {
        applyExpressionToBuffers(controller.getState());
      }
    },
    getExpression: () => controller.getState(),
    getStats: () => ({ meshCount, lastUpdateMs, animated: true }),
  };
}

/**
 * Draw numeric 2D vector features on the generated head by projecting each point
 * onto its rest surface. Tessellation keeps the face attached around curvature.
 */
export function createProceduralFace(
  meshes: ProceduralBodyMesh[],
  project: CharacterProjectV1,
  options: ProceduralFaceOptions = {},
): ProceduralFaceHandle {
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
    const runtime = buildIllustratedFaceMeshes(
      group,
      surface,
      head,
      scale,
      project,
      geometries,
      extraMaterials,
      options,
    );
    surfaceMaterial.dispose();
    return {
      group,
      ...runtime,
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
