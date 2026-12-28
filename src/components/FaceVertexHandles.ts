import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { AnatomyCharacterHandle } from '../engine/anatomy/anatomyRuntime';
import { AnatomyHeadParamsSchema, type AnatomyConfig, type AnatomyHeadParams } from '../engine/anatomy/anatomySchema';
import {
  applySoftVertexDelta,
  FACE_REGION_META,
  type FaceRegionId,
} from '../engine/head/faceCageTopology';
import {
  createDefaultFaceShapeConfig,
  FACE_SHAPE_VERSION,
  type FaceShapeConfig,
  type FaceVertexDelta,
} from '../engine/head/faceShapeSchema';

export type FaceVertexDragAxis = 'view' | 'x' | 'y' | 'z';

export interface FaceVertexEditorUIState {
  enabled: boolean;
  showWireframe: boolean;
  regionFilter: FaceRegionId | 'all';
  selectedVertexIds: number[];
  dragAxis: FaceVertexDragAxis;
  softRadiusMm: number;
}

export interface FaceVertexHandlesOptions {
  domElement: HTMLCanvasElement;
  camera: THREE.Camera;
  controls: OrbitControls;
  getAnatomyHandle: () => AnatomyCharacterHandle | null;
  getAnatomyConfig: () => AnatomyConfig | undefined;
  getState: () => FaceVertexEditorUIState;
  onSelectVertices: (ids: number[]) => void;
  onCommitAnatomy: (next: AnatomyConfig, recordUndo?: boolean) => void;
}

const SELECTED_COLOR = new THREE.Color('#fbbf24'); // bright amber
const MIRROR_COLOR = new THREE.Color('#22d3ee'); // cyan partner
const LOCKED_COLOR = new THREE.Color('#ef4444'); // muted red safety boundary

/**
 * Interactive head-local 3D base-cage vertex selector and dragger.
 *
 * Mounts directly under `headMesh` so all vertex coordinates, drag deltas,
 * wireframe edges, and axis gizmos operate identically in head-local meters
 * across orbit, zoom, head mode (generic/planar), and subdivision level.
 */
export function createFaceVertexHandles(opts: FaceVertexHandlesOptions) {
  const overlay = new THREE.Group();
  overlay.name = 'face_cage_vertex_overlay';
  overlay.renderOrder = 140;

  const sphereGeo = new THREE.SphereGeometry(0.0022, 10, 8);
  const selectedGeo = new THREE.SphereGeometry(0.0031, 12, 10);
  const pickableMatCache = new Map<string, THREE.MeshBasicMaterial>();
  const wireMat = new THREE.LineBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.45,
    depthTest: true,
  });
  const selectedMat = new THREE.MeshBasicMaterial({
    color: SELECTED_COLOR,
    depthTest: false,
    transparent: true,
    opacity: 0.96,
  });
  const mirrorMat = new THREE.MeshBasicMaterial({
    color: MIRROR_COLOR,
    depthTest: false,
    transparent: true,
    opacity: 0.85,
  });

  const getRegionMat = (color: string, locked: boolean) => {
    const key = `${color}|${locked ? 1 : 0}`;
    let mat = pickableMatCache.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color: locked ? LOCKED_COLOR : new THREE.Color(color),
        depthTest: false,
        transparent: true,
        opacity: locked ? 0.45 : 0.82,
      });
      pickableMatCache.set(key, mat);
    }
    return mat;
  };

  let attachedHead: THREE.Mesh | null = null;
  let wireLines: THREE.LineSegments | null = null;
  let axisGroup: THREE.Group | null = null;
  let pickables: THREE.Mesh[] = [];
  let meshToVertexId = new WeakMap<THREE.Object3D, number>();
  let lastBuildSig = '';

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const hitWorld = new THREE.Vector3();
  const startHitLocal = new THREE.Vector3();
  const headInvMat = new THREE.Matrix4();
  const tmpVec = new THREE.Vector3();

  let activeDrag: {
    pointerId: number;
    snapshotConfig: AnatomyConfig;
    snapshotHead: AnatomyHeadParams;
    baseDeltas: FaceVertexDelta[];
    latestConfig: AnatomyConfig | null;
    selectedIds: number[];
    dragAxis: FaceVertexDragAxis;
    symmetry: boolean;
    softRadiusMeters: number;
    startPositions: Float32Array;
    handle: AnatomyCharacterHandle;
  } | null = null;

  function clearOverlayMeshes() {
    if (wireLines) {
      wireLines.geometry.dispose();
      overlay.remove(wireLines);
      wireLines = null;
    }
    if (axisGroup) {
      axisGroup.traverse((o) => {
        if (o instanceof THREE.Line) {
          o.geometry.dispose();
          if (o.material instanceof THREE.Material) o.material.dispose();
        }
      });
      overlay.remove(axisGroup);
      axisGroup = null;
    }
    for (const m of pickables) {
      overlay.remove(m);
    }
    pickables = [];
    meshToVertexId = new WeakMap();
  }

  function buildAxisGizmo(pos: THREE.Vector3, activeAxis: FaceVertexDragAxis) {
    const g = new THREE.Group();
    g.position.copy(pos);
    g.renderOrder = 160;
    const len = 0.022;
    const axes: Array<[FaceVertexDragAxis, THREE.Vector3, number]> = [
      ['x', new THREE.Vector3(len, 0, 0), 0xef4444],
      ['y', new THREE.Vector3(0, len, 0), 0x22c55e],
      ['z', new THREE.Vector3(0, 0, len), 0x3b82f6],
    ];
    for (const [id, dir, col] of axes) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        dir.clone().multiplyScalar(-0.35),
        dir,
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: col,
        depthTest: false,
        transparent: true,
        opacity: activeAxis === 'view' || activeAxis === id ? 1.0 : 0.35,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 161;
      g.add(line);
    }
    return g;
  }

  function rebuildOverlay(force = false) {
    const state = opts.getState();
    const handle = opts.getAnatomyHandle();
    const headMesh = handle?.headMesh ?? null;
    const cage = handle?.getHeadCageState() ?? null;

    if (!state.enabled || !headMesh || !cage) {
      if (pickables.length > 0 || wireLines) {
        clearOverlayMeshes();
        lastBuildSig = '';
      }
      if (overlay.parent) overlay.removeFromParent();
      attachedHead = null;
      return;
    }

    if (attachedHead !== headMesh) {
      headMesh.add(overlay);
      attachedHead = headMesh;
      force = true;
    }

    // Build compact signature of cage positions & UI selection to skip redundant rebuilds
    const pos = cage.cagePositions;
    const pHash =
      pos[0] + pos[42] + pos[277 * 3 + 2] + pos[286 * 3 + 1] + pos[39 * 3 + 1] + pos[55 * 3 + 2];
    const sig = `${cage.topologyInfo.topologySignature}|${state.regionFilter}|${state.showWireframe ? 1 : 0}|${state.dragAxis}|${state.selectedVertexIds.join(',')}|${pHash.toFixed(6)}`;
    if (!force && sig === lastBuildSig) return;
    lastBuildSig = sig;

    clearOverlayMeshes();

    const info = cage.topologyInfo;
    const cfg = opts.getAnatomyConfig();
    const symmetry = cfg?.head?.faceShape?.symmetry ?? true;

    // 1. Base 318-vert / 316-quad wireframe aligned to deformed cage
    if (state.showWireframe) {
      const edgeVerts: number[] = [];
      const seen = new Set<number>();
      const quads = info.baseQuads;
      for (let f = 0; f < quads.length; f += 4) {
        const q0 = quads[f], q1 = quads[f + 1], q2 = quads[f + 2], q3 = quads[f + 3];
        for (const [a, b] of [[q0, q1], [q1, q2], [q2, q3], [q3, q0]]) {
          const lo = a < b ? a : b;
          const hi = a < b ? b : a;
          const key = lo * 1024 + hi;
          if (seen.has(key)) continue;
          seen.add(key);
          edgeVerts.push(
            pos[lo * 3], pos[lo * 3 + 1], pos[lo * 3 + 2],
            pos[hi * 3], pos[hi * 3 + 1], pos[hi * 3 + 2],
          );
        }
      }
      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgeVerts, 3));
      wireLines = new THREE.LineSegments(wireGeo, wireMat);
      wireLines.renderOrder = 141;
      overlay.add(wireLines);
    }

    // 2. Selectable vertex spheres
    const selectedSet = new Set(state.selectedVertexIds);
    const mirrorSet = new Set<number>();
    if (symmetry) {
      for (const sid of state.selectedVertexIds) {
        if (sid >= 0 && sid < info.vertCount && !info.isCenterline[sid]) {
          const partner = info.mirrorPartner[sid];
          if (!selectedSet.has(partner)) mirrorSet.add(partner);
        }
      }
    }

    for (let i = 0; i < info.vertCount; i++) {
      const region = info.regionByVertex[i];
      const isSelected = selectedSet.has(i);
      const isMirror = mirrorSet.has(i);
      const inFilter = state.regionFilter === 'all' || region === state.regionFilter;
      if (!inFilter && !isSelected && !isMirror) continue;

      const locked = info.lockedBoundary[i] === 1;
      const meta = FACE_REGION_META[region];
      const mat = isSelected
        ? selectedMat
        : isMirror
          ? mirrorMat
          : getRegionMat(meta.color, locked);
      const mesh = new THREE.Mesh(isSelected || isMirror ? selectedGeo : sphereGeo, mat);
      mesh.position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      mesh.renderOrder = isSelected ? 155 : isMirror ? 152 : 145;
      overlay.add(mesh);
      pickables.push(mesh);
      meshToVertexId.set(mesh, i);
    }

    // 3. Axis gizmo on primary selected vertex
    const primary = state.selectedVertexIds[0];
    if (primary !== undefined && primary >= 0 && primary < info.vertCount) {
      axisGroup = buildAxisGizmo(
        new THREE.Vector3(pos[primary * 3], pos[primary * 3 + 1], pos[primary * 3 + 2]),
        state.dragAxis,
      );
      overlay.add(axisGroup);
    }
  }

  function setPointer(event: PointerEvent) {
    const rect = opts.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function makeUpdatedConfig(
    snapshotConfig: AnatomyConfig,
    snapshotHead: AnatomyHeadParams,
    mode: 'generic' | 'planar' | 'stylized',
    signature: string,
    nextDeltas: FaceVertexDelta[],
    symmetry: boolean,
  ): AnatomyConfig {
    const baseShape: FaceShapeConfig = snapshotHead.faceShape
      ? structuredClone(snapshotHead.faceShape)
      : createDefaultFaceShapeConfig();
    baseShape.symmetry = symmetry;
    baseShape.vertexEdits = {
      ...(baseShape.vertexEdits ?? {}),
      [mode]: {
        version: FACE_SHAPE_VERSION,
        mode,
        topologySignature: signature,
        units: 'meters',
        space: 'head_local',
        deltas: nextDeltas,
      },
    };
    return {
      ...snapshotConfig,
      head: {
        ...snapshotHead,
        faceShape: baseShape,
      },
    };
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    const state = opts.getState();
    const handle = opts.getAnatomyHandle();
    const headMesh = handle?.headMesh;
    const cage = handle?.getHeadCageState();
    const cfg = opts.getAnatomyConfig();
    if (!state.enabled || !handle || !headMesh || !cage || !cfg || pickables.length === 0) return;

    setPointer(event);
    raycaster.setFromCamera(pointer, opts.camera);
    const hits = raycaster.intersectObjects(pickables, false);
    if (hits.length === 0) return;

    const hitMesh = hits[0].object;
    const vertexId = meshToVertexId.get(hitMesh);
    if (vertexId === undefined) return;

    event.stopPropagation();

    // Update selection (Shift+click toggles multi-select)
    let nextSelected: number[];
    if (event.shiftKey) {
      const set = new Set(state.selectedVertexIds);
      if (set.has(vertexId)) set.delete(vertexId);
      else set.add(vertexId);
      nextSelected = Array.from(set);
      if (nextSelected.length === 0) nextSelected = [vertexId];
    } else if (state.selectedVertexIds.includes(vertexId) && state.selectedVertexIds.length > 1) {
      nextSelected = state.selectedVertexIds;
    } else {
      nextSelected = [vertexId];
    }
    opts.onSelectVertices(nextSelected);

    // Locked boundary vertices can be selected (so the user sees why) but never dragged
    if (cage.topologyInfo.lockedBoundary[vertexId]) {
      rebuildOverlay(true);
      return;
    }

    const headObj = headMesh;
    headObj.updateMatrixWorld(true);
    headInvMat.copy(headObj.matrixWorld).invert();

    // Plane facing the active camera through the clicked vertex in world space
    const camDir = new THREE.Vector3();
    opts.camera.getWorldDirection(camDir).negate().normalize();
    const hitWorldPt = new THREE.Vector3();
    hitMesh.getWorldPosition(hitWorldPt);
    dragPlane.setFromNormalAndCoplanarPoint(camDir, hitWorldPt);

    if (!raycaster.ray.intersectPlane(dragPlane, hitWorld)) return;
    startHitLocal.copy(hitWorld).applyMatrix4(headInvMat);

    const snapshotHead = cfg.head ?? AnatomyHeadParamsSchema.parse({ mode: cage.mode });
    const existingEdits = snapshotHead.faceShape?.vertexEdits?.[cage.mode];
    const baseDeltas =
      existingEdits && existingEdits.topologySignature === cage.topologyInfo.topologySignature
        ? existingEdits.deltas.map((d) => ({ ...d }))
        : [];
    const symmetry = snapshotHead.faceShape?.symmetry ?? true;

    activeDrag = {
      pointerId: event.pointerId,
      snapshotConfig: structuredClone(cfg),
      snapshotHead: structuredClone(snapshotHead),
      baseDeltas,
      latestConfig: null,
      selectedIds: nextSelected.filter((id) => !cage.topologyInfo.lockedBoundary[id]),
      dragAxis: state.dragAxis,
      symmetry,
      softRadiusMeters: Math.max(0, state.softRadiusMm * 0.001),
      startPositions: new Float32Array(cage.cagePositions),
      handle,
    };

    opts.controls.enabled = false;
    opts.domElement.setPointerCapture?.(event.pointerId);
    rebuildOverlay(true);
  }

  function onPointerMove(event: PointerEvent) {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
    const headMesh = activeDrag.handle.headMesh;
    const cage = activeDrag.handle.getHeadCageState();
    if (!headMesh || !cage) return;

    event.stopPropagation();
    setPointer(event);
    raycaster.setFromCamera(pointer, opts.camera);
    if (!raycaster.ray.intersectPlane(dragPlane, hitWorld)) return;

    headInvMat.copy(headMesh.matrixWorld).invert();
    tmpVec.copy(hitWorld).applyMatrix4(headInvMat).sub(startHitLocal);

    const dx = activeDrag.dragAxis === 'view' || activeDrag.dragAxis === 'x' ? tmpVec.x : 0;
    const dy = activeDrag.dragAxis === 'view' || activeDrag.dragAxis === 'y' ? tmpVec.y : 0;
    const dz = activeDrag.dragAxis === 'view' || activeDrag.dragAxis === 'z' ? tmpVec.z : 0;

    const nextDeltas = applySoftVertexDelta(
      activeDrag.baseDeltas,
      activeDrag.selectedIds,
      { dx, dy, dz },
      {
        info: cage.topologyInfo,
        currentPositions: activeDrag.startPositions,
        symmetry: activeDrag.symmetry,
        softRadiusMeters: activeDrag.softRadiusMeters,
      },
    );

    const nextCfg = makeUpdatedConfig(
      activeDrag.snapshotConfig,
      activeDrag.snapshotHead,
      cage.mode,
      cage.topologyInfo.topologySignature,
      nextDeltas,
      activeDrag.symmetry,
    );
    activeDrag.latestConfig = nextCfg;

    // Fast live preview — updates ONLY head geometry, 2D face & proxy (ZERO body rebuild!)
    if (nextCfg.head) {
      activeDrag.handle.updateHeadShape(nextCfg.head);
    }
    rebuildOverlay(true);
  }

  function finishDrag(commit: boolean) {
    if (!activeDrag) return;
    const drag = activeDrag;
    activeDrag = null;
    opts.controls.enabled = true;
    try {
      if (opts.domElement.hasPointerCapture?.(drag.pointerId)) {
        opts.domElement.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // ignore
    }

    if (commit && drag.latestConfig) {
      // Commit EXACTLY one undo entry for the whole drag gesture
      opts.onCommitAnatomy(drag.latestConfig, true);
    } else if (drag.snapshotHead) {
      // Esc / cancel restores pre-drag geometry cleanly
      drag.handle.updateHeadShape(drag.snapshotHead);
      rebuildOverlay(true);
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
    event.stopPropagation();
    finishDrag(true);
  }

  function onPointerCancel(event: PointerEvent) {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
    finishDrag(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && activeDrag) {
      event.preventDefault();
      finishDrag(false);
    }
  }

  opts.domElement.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointermove', onPointerMove, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerCancel, true);
  window.addEventListener('keydown', onKeyDown);

  return {
    sync: () => rebuildOverlay(false),
    dispose: () => {
      if (activeDrag) finishDrag(false);
      opts.domElement.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerCancel, true);
      window.removeEventListener('keydown', onKeyDown);
      clearOverlayMeshes();
      sphereGeo.dispose();
      selectedGeo.dispose();
      wireMat.dispose();
      selectedMat.dispose();
      mirrorMat.dispose();
      for (const m of pickableMatCache.values()) m.dispose();
      pickableMatCache.clear();
      overlay.removeFromParent();
    },
  };
}
