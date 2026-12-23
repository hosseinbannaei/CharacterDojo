import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { resolveBodyRegionFrames, type BodyRegionId } from '../engine/body/frames';
import {
  compileRingGarmentPart,
  resolveRingControlPointWorldPosition,
  worldPointToRingLocal,
} from '../engine/procedural/wardrobeRings';
import { updateRingPointInSpec, diagnoseGarmentRingSpec } from '../engine/procedural/wardrobeAuthoring';
import type {
  GarmentRingSpec,
  ProceduralBody,
  ProportionsConfig,
  WardrobeLayer,
} from '../engine/schema/characterSchema';

export type GarmentDragPlane = 'front' | 'side' | 'depth';

export interface GarmentRingHandlesSelection {
  layerId: string | null;
  ringId: string | null;
  pointId: string | null;
}

export interface GarmentRingHandlesOptions {
  domElement: HTMLCanvasElement;
  camera: THREE.Camera;
  controls: OrbitControls;
  getRootGroup: () => THREE.Object3D | null;
  getWardrobe: () => WardrobeLayer[] | undefined;
  getProportions: () => ProportionsConfig;
  getBody: () => ProceduralBody;
  getSelection: () => GarmentRingHandlesSelection;
  getDragPlane: () => GarmentDragPlane;
  onSelect: (sel: { layerId: string; ringId: string; pointId: string | null }) => void;
  onCommitWardrobe: (next: WardrobeLayer[]) => void;
}

interface HandleMeta {
  layerId: string;
  ringId: string;
  pointId: string;
}

const SELECTED_POINT_COLOR = 0xfbbf24; // amber
const ACTIVE_RING_POINT_COLOR = 0x34d399; // emerald
const INACTIVE_RING_POINT_COLOR = 0x94a3b8; // slate
const SEAM_POINT_COLOR = 0x22d3ee; // cyan
const INVALID_RING_COLOR = 0xef4444; // red

function computeStackOffset(
  wardrobe: readonly WardrobeLayer[],
  targetLayerId: string,
): Record<string, number> {
  const stack: Record<string, number> = {};
  for (const layer of wardrobe) {
    if (layer.id === targetLayerId) break;
    if (!layer.visible) continue;
    const delta = layer.fit.clearance + layer.fit.thickness;
    for (const anchor of layer.anchors) {
      stack[anchor] = (stack[anchor] ?? 0) + delta;
    }
  }
  return stack;
}

function findLayerMesh(root: THREE.Object3D | null, layerId: string): THREE.Mesh | null {
  if (!root) return null;
  const expectedName = `wardrobe_${layerId}`;
  const exactPieceName = `${layerId}.rings`;
  let found: THREE.Mesh | null = null;
  root.traverse((child) => {
    if (found || !(child instanceof THREE.Mesh)) return;
    if (
      child.name === expectedName ||
      child.name === exactPieceName ||
      child.userData?.layerId === layerId ||
      child.userData?.pieceId === exactPieceName
    ) {
      found = child;
    }
  });
  return found;
}

export function createGarmentRingHandles(opts: GarmentRingHandlesOptions) {
  const overlay = new THREE.Group();
  overlay.name = 'garment_ring_handles';
  overlay.renderOrder = 25;

  const selectedGeo = new THREE.SphereGeometry(0.022, 10, 10);
  const activeGeo = new THREE.SphereGeometry(0.016, 8, 8);
  const inactiveGeo = new THREE.SphereGeometry(0.011, 8, 8);

  const selectedMat = new THREE.MeshBasicMaterial({ color: SELECTED_POINT_COLOR, depthTest: false, transparent: true, opacity: 0.98 });
  const activeMat = new THREE.MeshBasicMaterial({ color: ACTIVE_RING_POINT_COLOR, depthTest: false, transparent: true, opacity: 0.95 });
  const inactiveMat = new THREE.MeshBasicMaterial({ color: INACTIVE_RING_POINT_COLOR, depthTest: false, transparent: true, opacity: 0.6 });
  const seamMat = new THREE.MeshBasicMaterial({ color: SEAM_POINT_COLOR, depthTest: false, transparent: true, opacity: 0.95 });
  const invalidMat = new THREE.MeshBasicMaterial({ color: INVALID_RING_COLOR, depthTest: false, transparent: true, opacity: 0.9 });

  const activeLineMat = new THREE.LineBasicMaterial({ color: ACTIVE_RING_POINT_COLOR, depthTest: false, transparent: true, opacity: 0.9 });
  const inactiveLineMat = new THREE.LineBasicMaterial({ color: INACTIVE_RING_POINT_COLOR, depthTest: false, transparent: true, opacity: 0.45 });
  const invalidLineMat = new THREE.LineBasicMaterial({ color: INVALID_RING_COLOR, depthTest: false, transparent: true, opacity: 0.9 });

  let attachedParent: THREE.Object3D | null = null;
  let lineObjs: THREE.LineLoop[] = [];
  let pickables: THREE.Mesh[] = [];
  let handleMeta = new WeakMap<THREE.Object3D, HandleMeta>();

  let cacheValid = false;
  let cachedParent: THREE.Object3D | null = null;
  let cachedWardrobe: WardrobeLayer[] | undefined;
  let cachedLayerId: string | null = null;
  let cachedRingId: string | null = null;
  let cachedPointId: string | null = null;
  let cachedProportions: ProportionsConfig | null = null;
  let cachedProfile: ProceduralBody['profile'] | null = null;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const hitWorld = new THREE.Vector3();
  const dragStartWorld = new THREE.Vector3();

  let activeDrag: {
    layerId: string;
    ringId: string;
    pointId: string;
    rootGroup: THREE.Object3D;
    snapshotWardrobe: WardrobeLayer[];
    previewLayer: WardrobeLayer;
    previewWardrobe: WardrobeLayer[];
    layerMesh: THREE.Mesh | null;
    originalGeometry: THREE.BufferGeometry | null;
    previewGeometry: THREE.BufferGeometry | null;
    stackOffset: Record<string, number>;
  } | null = null;

  function clearMeshes() {
    for (const l of lineObjs) {
      l.geometry.dispose();
      overlay.remove(l);
    }
    lineObjs = [];
    for (const m of pickables) {
      overlay.remove(m);
    }
    pickables = [];
    handleMeta = new WeakMap();
  }

  function clearPreviewGeometry(drag: NonNullable<typeof activeDrag>) {
    if (drag.layerMesh && drag.originalGeometry && drag.layerMesh.geometry === drag.previewGeometry) {
      drag.layerMesh.geometry = drag.originalGeometry;
    }
    if (drag.previewGeometry) {
      drag.previewGeometry.dispose();
      drag.previewGeometry = null;
    }
  }

  function applyPreviewGeometry(drag: NonNullable<typeof activeDrag>) {
    if (!drag.layerMesh) return;
    try {
      const frames = resolveBodyRegionFrames(opts.getProportions(), opts.getBody().profile);
      const compiled = compileRingGarmentPart(drag.previewLayer, frames, drag.stackOffset);
      const prev = drag.previewGeometry;
      drag.layerMesh.geometry = compiled.geometry;
      drag.previewGeometry = compiled.geometry;
      if (prev) prev.dispose();
    } catch {
      // Keep previous preview geometry if intermediate drag state is invalid.
    }
  }

  function detachOverlay() {
    if (lineObjs.length > 0 || pickables.length > 0) {
      clearMeshes();
    }
    if (overlay.parent) {
      overlay.removeFromParent();
    }
    attachedParent = null;
    cacheValid = true;
    cachedParent = null;
    cachedWardrobe = undefined;
    cachedLayerId = null;
    cachedRingId = null;
    cachedPointId = null;
    cachedProportions = null;
    cachedProfile = null;
  }

  function rebuild(wardrobeOverride?: WardrobeLayer[]) {
    const parent = opts.getRootGroup();
    const wardrobe = wardrobeOverride ?? opts.getWardrobe();
    const sel = opts.getSelection();
    if (!parent || !wardrobe || wardrobe.length === 0 || !sel.layerId) {
      detachOverlay();
      return;
    }

    const activeLayer = wardrobe.find((l) => l.id === sel.layerId && l.rings && l.visible);

    if (!activeLayer || !activeLayer.rings) {
      detachOverlay();
      return;
    }

    if (attachedParent !== parent) {
      parent.add(overlay);
      attachedParent = parent;
    }
    clearMeshes();

    const proportions = opts.getProportions();
    const profile = opts.getBody().profile;
    const frames = resolveBodyRegionFrames(proportions, profile);
    const stackOffset = computeStackOffset(wardrobe, activeLayer.id);
    const diag = diagnoseGarmentRingSpec(activeLayer.rings);
    const activeRingId =
      activeLayer.rings.rings.find((r) => r.id === sel.ringId)?.id ?? activeLayer.rings.rings[0]?.id;

    if (wardrobeOverride) {
      cacheValid = false;
    } else {
      cacheValid = true;
      cachedParent = parent;
      cachedWardrobe = wardrobe;
      cachedLayerId = sel.layerId;
      cachedRingId = sel.ringId;
      cachedPointId = sel.pointId;
      cachedProportions = proportions;
      cachedProfile = profile;
    }

    for (const ring of activeLayer.rings.rings) {
      const frame = frames[ring.anchor as BodyRegionId];
      if (!frame) continue;
      const isRingSelected = ring.id === activeRingId;
      const isRingInvalid =
        diag.crossingRings.some((c) => c.ringId === ring.id) ||
        diag.zeroAreaRings.includes(ring.id);
      const radialOutset = (stackOffset[ring.anchor] ?? 0) + activeLayer.fit.clearance + activeLayer.fit.thickness;

      const loopPts: THREE.Vector3[] = [];
      ring.points.forEach((pt, idx) => {
        const pos = resolveRingControlPointWorldPosition(ring, pt, frame, radialOutset);
        const vec = new THREE.Vector3(pos[0], pos[1], pos[2]);
        loopPts.push(vec);

        const isPointSelected = isRingSelected && sel.pointId === pt.id;
        const isSeam = idx === ring.seamOrigin;
        const geo = isPointSelected ? selectedGeo : isRingSelected ? activeGeo : inactiveGeo;
        const mat = isRingInvalid
          ? invalidMat
          : isPointSelected
            ? selectedMat
            : isSeam && isRingSelected
              ? seamMat
              : isRingSelected
                ? activeMat
                : inactiveMat;

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(vec);
        mesh.renderOrder = isPointSelected ? 28 : isRingSelected ? 27 : 26;
        overlay.add(mesh);
        pickables.push(mesh);
        handleMeta.set(mesh, { layerId: activeLayer.id, ringId: ring.id, pointId: pt.id });
      });

      if (loopPts.length >= 3) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
        const lineMat = isRingInvalid ? invalidLineMat : isRingSelected ? activeLineMat : inactiveLineMat;
        const loop = new THREE.LineLoop(lineGeo, lineMat);
        loop.renderOrder = isRingSelected ? 25 : 24;
        overlay.add(loop);
        lineObjs.push(loop);
      }
    }
  }

  function setPointerFromEvent(event: PointerEvent) {
    const rect = opts.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function planeNormalFor(mode: GarmentDragPlane): THREE.Vector3 {
    if (mode === 'side') return new THREE.Vector3(1, 0, 0);
    if (mode === 'depth') return new THREE.Vector3(0, 1, 0);
    return new THREE.Vector3(0, 0, 1);
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    const wardrobe = opts.getWardrobe();
    const parent = opts.getRootGroup();
    if (!wardrobe || !parent || pickables.length === 0) return;

    setPointerFromEvent(event);
    raycaster.setFromCamera(pointer, opts.camera);
    const hits = raycaster.intersectObjects(pickables, false);
    if (hits.length === 0) return;

    const hitMesh = hits[0].object as THREE.Mesh;
    const meta = handleMeta.get(hitMesh);
    if (!meta) return;

    event.stopPropagation();
    const sel = opts.getSelection();
    opts.onSelect({ layerId: meta.layerId, ringId: meta.ringId, pointId: meta.pointId });

    const layer = wardrobe.find((l) => l.id === meta.layerId);
    if (!layer || !layer.rings) return;

    // If clicking a point on a different ring, select it first before dragging.
    if (sel.ringId && meta.ringId !== sel.ringId) {
      rebuild();
      return;
    }

    const normal = planeNormalFor(opts.getDragPlane());
    hitMesh.getWorldPosition(dragStartWorld);
    dragPlane.setFromNormalAndCoplanarPoint(normal, dragStartWorld);

    const layerMesh = findLayerMesh(parent, layer.id);
    activeDrag = {
      layerId: meta.layerId,
      ringId: meta.ringId,
      pointId: meta.pointId,
      rootGroup: parent,
      snapshotWardrobe: wardrobe,
      previewLayer: layer,
      previewWardrobe: wardrobe,
      layerMesh,
      originalGeometry: layerMesh ? layerMesh.geometry : null,
      previewGeometry: null,
      stackOffset: computeStackOffset(wardrobe, layer.id),
    };
    opts.controls.enabled = false;
    opts.domElement.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent) {
    if (!activeDrag) return;
    const parent = opts.getRootGroup();
    if (!parent || parent !== activeDrag.rootGroup) {
      finishDrag(false, event.pointerId);
      return;
    }

    setPointerFromEvent(event);
    raycaster.setFromCamera(pointer, opts.camera);
    if (!raycaster.ray.intersectPlane(dragPlane, hitWorld)) return;

    const localTarget = parent.worldToLocal(hitWorld.clone());
    const ringSpec: GarmentRingSpec | undefined = activeDrag.snapshotWardrobe.find(
      (l) => l.id === activeDrag!.layerId,
    )?.rings;
    const ring = ringSpec?.rings.find((r) => r.id === activeDrag!.ringId);
    if (!ringSpec || !ring) return;

    const frames = resolveBodyRegionFrames(opts.getProportions(), opts.getBody().profile);
    const frame = frames[ring.anchor as BodyRegionId];
    if (!frame) return;

    const radialOutset =
      (activeDrag.stackOffset[ring.anchor] ?? 0) +
      activeDrag.previewLayer.fit.clearance +
      activeDrag.previewLayer.fit.thickness;

    const nextLocal = worldPointToRingLocal(
      [localTarget.x, localTarget.y, localTarget.z],
      ring,
      frame,
      radialOutset,
    );

    try {
      const nextSpec = updateRingPointInSpec(ringSpec, ring.id, activeDrag.pointId, {
        x: Number(nextLocal.x.toFixed(4)),
        y: Number(nextLocal.y.toFixed(4)),
      });
      const nextLayer: WardrobeLayer = {
        ...activeDrag.previewLayer,
        rings: nextSpec,
      };
      activeDrag.previewLayer = nextLayer;
      activeDrag.previewWardrobe = activeDrag.snapshotWardrobe.map((l) =>
        l.id === nextLayer.id ? nextLayer : l,
      );
      applyPreviewGeometry(activeDrag);
      rebuild(activeDrag.previewWardrobe);
    } catch {
      // Ignore invalid intermediate drag states.
    }
  }

  function finishDrag(commit: boolean, pointerId?: number) {
    if (!activeDrag) return;
    const drag = activeDrag;
    activeDrag = null;
    clearPreviewGeometry(drag);
    opts.controls.enabled = true;
    if (pointerId !== undefined) {
      try {
        opts.domElement.releasePointerCapture?.(pointerId);
      } catch {
        // Ignore if capture was already released.
      }
    }
    if (commit && drag.previewLayer.rings) {
      const diag = diagnoseGarmentRingSpec(drag.previewLayer.rings);
      if (diag.valid && drag.previewWardrobe !== drag.snapshotWardrobe) {
        opts.onCommitWardrobe(drag.previewWardrobe);
        return;
      }
    }
    rebuild(drag.snapshotWardrobe);
  }

  function onPointerUp(event: PointerEvent) {
    finishDrag(true, event.pointerId);
  }

  function onPointerCancel(event: PointerEvent) {
    finishDrag(false, event.pointerId);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && activeDrag) {
      event.preventDefault();
      finishDrag(false);
    }
  }

  opts.domElement.addEventListener('pointerdown', onPointerDown, true);
  opts.domElement.addEventListener('pointermove', onPointerMove);
  opts.domElement.addEventListener('pointerup', onPointerUp);
  opts.domElement.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('keydown', onKeyDown);

  return {
    sync() {
      if (activeDrag) return;
      const parent = opts.getRootGroup();
      const wardrobe = opts.getWardrobe();
      const sel = opts.getSelection();
      const proportions = opts.getProportions();
      const profile = opts.getBody().profile;
      if (
        cacheValid &&
        cachedParent === parent &&
        cachedWardrobe === wardrobe &&
        cachedLayerId === sel.layerId &&
        cachedRingId === sel.ringId &&
        cachedPointId === sel.pointId &&
        cachedProportions === proportions &&
        cachedProfile === profile
      ) {
        return;
      }
      rebuild();
    },
    cancelDrag() {
      finishDrag(false);
    },
    dispose() {
      finishDrag(false);
      opts.domElement.removeEventListener('pointerdown', onPointerDown, true);
      opts.domElement.removeEventListener('pointermove', onPointerMove);
      opts.domElement.removeEventListener('pointerup', onPointerUp);
      opts.domElement.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      clearMeshes();
      overlay.removeFromParent();
      selectedGeo.dispose();
      activeGeo.dispose();
      inactiveGeo.dispose();
      selectedMat.dispose();
      activeMat.dispose();
      inactiveMat.dispose();
      seamMat.dispose();
      invalidMat.dispose();
      activeLineMat.dispose();
      inactiveLineMat.dispose();
      invalidLineMat.dispose();
    },
  };
}
