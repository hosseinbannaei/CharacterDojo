import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { scalpRoot } from '../engine/hair/scalp';
import { compileHairRecipe, type HairDetail } from '../engine/hair/compiler';
import { getGuideAdjustment, resolveGuideWithFit, setGuideAdjustment } from '../engine/hair/fitting';
import { updateGuideRoot } from '../engine/hair/authoring';
import { hairRecipeSchema, type HairRecipe } from '../engine/hair/recipe';

export type HairDragPlane = 'front' | 'side' | 'depth';

export interface HairGuideHandlesOptions {
  domElement: HTMLCanvasElement;
  camera: THREE.Camera;
  controls: OrbitControls;
  getHairGroup: () => THREE.Object3D | null;
  getRecipe: () => HairRecipe | undefined;
  getSelectedGuideId: () => string | null;
  getDragPlane: () => HairDragPlane;
  getHeadWidth?: () => number;
  onSelectGuide: (guideId: string) => void;
  onCommitRecipe: (recipe: HairRecipe) => void;
}

interface HandleMeta {
  guideId: string;
  pointIndex: number; // -1 for root, 0..n-1 for control points
}

const ROOT_COLOR = 0xf59e0b; // amber
const BEND_COLOR = 0x22d3ee; // cyan
const TIP_COLOR = 0xa78bfa; // violet
const INACTIVE_ROOT_COLOR = 0x94a3b8;

export function createHairGuideHandles(opts: HairGuideHandlesOptions) {
  const overlay = new THREE.Group();
  overlay.name = 'hair_guide_handles';
  overlay.renderOrder = 20;

  const sphereGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const smallSphereGeo = new THREE.SphereGeometry(0.032, 8, 8);
  const rootMat = new THREE.MeshBasicMaterial({ color: ROOT_COLOR, depthTest: false, transparent: true, opacity: 0.95 });
  const bendMat = new THREE.MeshBasicMaterial({ color: BEND_COLOR, depthTest: false, transparent: true, opacity: 0.95 });
  const tipMat = new THREE.MeshBasicMaterial({ color: TIP_COLOR, depthTest: false, transparent: true, opacity: 0.95 });
  const inactiveRootMat = new THREE.MeshBasicMaterial({ color: INACTIVE_ROOT_COLOR, depthTest: false, transparent: true, opacity: 0.55 });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, depthTest: false, transparent: true, opacity: 0.8 });

  let attachedParent: THREE.Object3D | null = null;
  let lineObj: THREE.Line | null = null;
  let pickables: THREE.Mesh[] = [];
  let handleMeta = new WeakMap<THREE.Object3D, HandleMeta>();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const hitWorld = new THREE.Vector3();
  const dragStartWorld = new THREE.Vector3();
  const dragStartLocal = new THREE.Vector3();

  let activeDrag: {
    guideId: string;
    pointIndex: number;
    snapshot: HairRecipe;
    preview: HairRecipe;
    mesh: THREE.Mesh;
    hairMesh: THREE.Mesh | null;
    originalGeometry: THREE.BufferGeometry | null;
    previewGeometry: THREE.BufferGeometry | null;
    detail: HairDetail;
    headWidth: number;
  } | null = null;

  function findHairMesh(parent: THREE.Object3D | null): THREE.Mesh | null {
    if (!parent) return null;
    let found: THREE.Mesh | null = null;
    parent.traverse((child) => {
      if (!found && child instanceof THREE.Mesh && child.parent !== overlay) {
        found = child;
      }
    });
    return found;
  }

  function clearPreviewGeometry(drag: NonNullable<typeof activeDrag>) {
    if (drag.hairMesh && drag.originalGeometry && drag.hairMesh.geometry === drag.previewGeometry) {
      drag.hairMesh.geometry = drag.originalGeometry;
    }
    if (drag.previewGeometry) {
      drag.previewGeometry.dispose();
      drag.previewGeometry = null;
    }
  }

  function applyPreviewGeometry(drag: NonNullable<typeof activeDrag>) {
    if (!drag.hairMesh) return;
    try {
      const compiled = compileHairRecipe(drag.preview, drag.detail, { headWidth: drag.headWidth });
      const nextGeo = new THREE.BufferGeometry();
      nextGeo.setAttribute('position', new THREE.BufferAttribute(compiled.position, 3));
      nextGeo.setAttribute('hairTint', new THREE.BufferAttribute(compiled.tint, 3));
      nextGeo.setAttribute('uv', new THREE.BufferAttribute(compiled.uv, 2));
      nextGeo.setAttribute('hairTangent', new THREE.BufferAttribute(compiled.tangent, 3));
      nextGeo.setIndex(new THREE.BufferAttribute(compiled.index, 1));
      nextGeo.computeVertexNormals();
      const prev = drag.previewGeometry;
      drag.hairMesh.geometry = nextGeo;
      drag.previewGeometry = nextGeo;
      if (prev) prev.dispose();
    } catch {
      // Ignore invalid intermediate preview states.
    }
  }

  function clearMeshes() {
    if (lineObj) {
      lineObj.geometry.dispose();
      overlay.remove(lineObj);
      lineObj = null;
    }
    for (const m of pickables) {
      overlay.remove(m);
    }
    pickables = [];
    handleMeta = new WeakMap();
  }

  function computeRoot(
    recipe: HairRecipe,
    azimuth: number,
    elevation: number,
    rootOffset?: [number, number, number],
  ): THREE.Vector3 {
    const r = scalpRoot(azimuth, elevation, recipe.coverage.enabled ? recipe.coverage.volume : undefined);
    const ox = rootOffset?.[0] ?? 0;
    const oy = rootOffset?.[1] ?? 0;
    const oz = rootOffset?.[2] ?? 0;
    return new THREE.Vector3(r[0] + ox, r[1] + oy, r[2] + oz);
  }

  function rebuild(recipe: HairRecipe | undefined, selectedId: string | null) {
    const parent = opts.getHairGroup();
    if (!parent || !recipe) {
      clearMeshes();
      if (overlay.parent) overlay.removeFromParent();
      attachedParent = null;
      return;
    }
    if (attachedParent !== parent) {
      parent.add(overlay);
      attachedParent = parent;
    }
    clearMeshes();

    const activeGuide = recipe.guides.find((g) => g.id === selectedId) ?? recipe.guides[0];
    const headWidth = opts.getHeadWidth?.() ?? 1;

    for (const guide of recipe.guides) {
      if (!guide.visible) continue;
      const adj = getGuideAdjustment(recipe, guide.id);
      const resolved = resolveGuideWithFit(guide, adj, headWidth);
      const rootPos = computeRoot(recipe, guide.root.azimuth, guide.root.elevation, resolved.rootOffset);
      const isSelected = activeGuide?.id === guide.id;

      const rootMesh = new THREE.Mesh(
        isSelected ? sphereGeo : smallSphereGeo,
        isSelected ? rootMat : inactiveRootMat,
      );
      rootMesh.position.copy(rootPos);
      rootMesh.renderOrder = 21;
      overlay.add(rootMesh);
      pickables.push(rootMesh);
      handleMeta.set(rootMesh, { guideId: guide.id, pointIndex: -1 });

      if (isSelected) {
        const linePts: THREE.Vector3[] = [rootPos.clone()];
        resolved.points.forEach((pt, idx) => {
          const isTip = idx === resolved.points.length - 1;
          const worldLocal = new THREE.Vector3(rootPos.x + pt[0], rootPos.y + pt[1], rootPos.z + pt[2]);
          linePts.push(worldLocal.clone());
          const handle = new THREE.Mesh(sphereGeo, isTip ? tipMat : bendMat);
          handle.position.copy(worldLocal);
          handle.renderOrder = 22;
          overlay.add(handle);
          pickables.push(handle);
          handleMeta.set(handle, { guideId: guide.id, pointIndex: idx });
        });
        const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
        lineObj = new THREE.Line(lineGeo, lineMat);
        lineObj.renderOrder = 20;
        overlay.add(lineObj);
      }
    }
  }

  function setPointerFromEvent(event: PointerEvent) {
    const rect = opts.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function planeNormalFor(mode: HairDragPlane): THREE.Vector3 {
    if (mode === 'side') return new THREE.Vector3(1, 0, 0);
    if (mode === 'depth') return new THREE.Vector3(0, 1, 0);
    return new THREE.Vector3(0, 0, 1);
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    const recipe = opts.getRecipe();
    const parent = opts.getHairGroup();
    if (!recipe || !parent || pickables.length === 0) return;

    setPointerFromEvent(event);
    raycaster.setFromCamera(pointer, opts.camera);
    const hits = raycaster.intersectObjects(pickables, false);
    if (hits.length === 0) return;

    const hitMesh = hits[0].object as THREE.Mesh;
    const meta = handleMeta.get(hitMesh);
    if (!meta) return;

    event.stopPropagation();
    opts.onSelectGuide(meta.guideId);

    // If clicking an inactive root dot, select it first without dragging.
    if (meta.guideId !== opts.getSelectedGuideId() && meta.pointIndex === -1) {
      rebuild(recipe, meta.guideId);
      return;
    }

    const normal = planeNormalFor(opts.getDragPlane());
    hitMesh.getWorldPosition(dragStartWorld);
    dragPlane.setFromNormalAndCoplanarPoint(normal, dragStartWorld);
    dragStartLocal.copy(hitMesh.position);

    const hairMesh = findHairMesh(parent);
    const detail: HairDetail = parent.userData.hairDetail === 'low' ? 'low' : 'high';
    activeDrag = {
      guideId: meta.guideId,
      pointIndex: meta.pointIndex,
      snapshot: recipe,
      preview: recipe,
      mesh: hitMesh,
      hairMesh,
      originalGeometry: hairMesh ? hairMesh.geometry : null,
      previewGeometry: null,
      detail,
      headWidth: opts.getHeadWidth?.() ?? 1,
    };
    opts.controls.enabled = false;
    opts.domElement.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent) {
    if (!activeDrag) return;
    const parent = opts.getHairGroup();
    if (!parent) return;

    setPointerFromEvent(event);
    raycaster.setFromCamera(pointer, opts.camera);
    if (!raycaster.ray.intersectPlane(dragPlane, hitWorld)) return;

    const localTarget = parent.worldToLocal(hitWorld.clone());
    const guide = activeDrag.snapshot.guides.find((g) => g.id === activeDrag!.guideId);
    if (!guide) return;

    if (activeDrag.pointIndex === -1) {
      // Slide root on scalp via azimuth/elevation from local direction.
      const len = localTarget.length();
      if (len < 1e-4) return;
      const az = (Math.atan2(localTarget.x, localTarget.z) * 180) / Math.PI;
      const el = (Math.asin(THREE.MathUtils.clamp(localTarget.y / len, -1, 1)) * 180) / Math.PI;
      activeDrag.preview = updateGuideRoot(activeDrag.snapshot, guide.id, { azimuth: az, elevation: el });
    } else {
      const existingAdj = getGuideAdjustment(activeDrag.snapshot, guide.id);
      const rootPos = computeRoot(
        activeDrag.snapshot,
        guide.root.azimuth,
        guide.root.elevation,
        existingAdj?.rootOffset,
      );
      const scaleX = Number.isFinite(activeDrag.headWidth) && activeDrag.headWidth > 0 ? activeDrag.headWidth : 1;
      const basePt = guide.points[activeDrag.pointIndex];
      const nextPointOffsets: [number, number, number][] = guide.points.map((_, i) => {
        const prev = existingAdj?.pointOffsets[i];
        return prev ? ([prev[0], prev[1], prev[2]] as [number, number, number]) : [0, 0, 0];
      });
      nextPointOffsets[activeDrag.pointIndex] = [
        Number((localTarget.x - rootPos.x - basePt[0] * scaleX).toFixed(4)),
        Number((localTarget.y - rootPos.y - basePt[1]).toFixed(4)),
        Number((localTarget.z - rootPos.z - basePt[2]).toFixed(4)),
      ];
      activeDrag.preview = setGuideAdjustment(activeDrag.snapshot, guide.id, {
        rootOffset: existingAdj?.rootOffset,
        pointOffsets: nextPointOffsets,
      });
    }

    // Transient hair-only mesh + handle preview: no whole-body rebuild during drag.
    applyPreviewGeometry(activeDrag);
    rebuild(activeDrag.preview, activeDrag.guideId);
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
    if (commit) {
      const parsed = hairRecipeSchema.safeParse(drag.preview);
      if (parsed.success) {
        opts.onCommitRecipe(parsed.data);
      } else {
        rebuild(drag.snapshot, drag.guideId);
      }
    } else {
      rebuild(drag.snapshot, drag.guideId);
    }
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
      rebuild(opts.getRecipe(), opts.getSelectedGuideId());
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
      sphereGeo.dispose();
      smallSphereGeo.dispose();
      rootMat.dispose();
      bendMat.dispose();
      tipMat.dispose();
      inactiveRootMat.dispose();
      lineMat.dispose();
    },
  };
}
