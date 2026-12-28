import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowLeft, Pause, Play, RotateCcw } from 'lucide-react';
import { GameShell } from 'wrench-gui';
import type { CharacterProjectV1 } from '../engine/schema/characterSchema';
import {
  createProceduralActor,
  RECOMMENDED_BODY_OPTIONS,
  RECOMMENDED_HAIR_SHADING,
} from '../engine/procedural/runtime';
import { getCachedAnatomyPack, loadAnatomyPack } from '../engine/anatomy/anatomyData';
import { getCachedAnatomyLodPack, loadAnatomyLodPack } from '../engine/anatomy/anatomyLod';
import {
  getCachedBlenderHeadPack,
  getCachedShibuHairTemplate,
  loadBlenderHeadPack,
  loadShibuHairTemplate,
} from '../engine/head/blenderHeadRuntime';
import { RECOMMENDED_MATERIAL_ENHANCEMENTS } from '../engine/shaders/noirToonMaterial';
import {
  ISOMETRIC_CAMERA_OFFSET,
  ISOMETRIC_TARGET_HEIGHT,
  ISOMETRIC_VIEW_HEIGHT,
  THIRD_PERSON_CONFIG,
  computeCameraMovementBasis,
  computeCameraRelativeTravel,
  computeThirdPersonCameraPose,
  createThirdPersonOrbitState,
  orbitThirdPersonState,
  resolveThirdPersonCameraObstruction,
  type CameraObstacleSphere,
  type PlaytestCameraMode,
  type ThirdPersonOrbitState,
} from './playtestCamera';

export interface PlaytestProps {
  project: CharacterProjectV1;
  onExit: () => void;
  duchessPreview?: boolean;
  onToggleDuchessPreview?: () => void;
  expressionWeight?: number;
  onExpressionWeightChange?: (weight: number) => void;
}

/** Minimal playable arena with isometric and third-person cameras. Every generated Three resource is released on unmount. */
export const Playtest: React.FC<PlaytestProps> = ({
  project,
  onExit,
  duchessPreview = false,
  onToggleDuchessPreview,
  expressionWeight = 0,
  onExpressionWeightChange,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [cameraMode, setCameraMode] = useState<PlaytestCameraMode>('isometric');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const pauseRef = useRef(false);
  const cameraModeRef = useRef<PlaytestCameraMode>('isometric');
  const orbitRef = useRef<ThirdPersonOrbitState>(createThirdPersonOrbitState(0));
  const rigRef = useRef<{ rootGroup: THREE.Object3D } | null>(null);
  const faceRef = useRef<{ setExpressionWeight?: (weight: number) => void } | null>(null);
  const expressionWeightRef = useRef(expressionWeight);
  expressionWeightRef.current = expressionWeight;
  const movement = useRef({ x: 0, z: 0, forward: false, back: false, left: false, right: false });

  const isDoll = Boolean(project.proceduralBody.guideRecipe?.dollArms);

  useEffect(() => { pauseRef.current = paused; }, [paused]);

  const selectCameraMode = (nextMode: PlaytestCameraMode) => {
    if (nextMode === 'third-person' && cameraModeRef.current !== 'third-person') {
      const facing = rigRef.current?.rootGroup.rotation.y ?? 0;
      orbitRef.current = createThirdPersonOrbitState(facing);
    }
    cameraModeRef.current = nextMode;
    setCameraMode(nextMode);
  };

  const resetThirdPersonCamera = () => {
    const facing = rigRef.current?.rootGroup.rotation.y ?? 0;
    orbitRef.current = createThirdPersonOrbitState(facing);
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#10151b');
    scene.fog = new THREE.Fog('#10151b', 11, 27);
    const orthoCamera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 60);
    const perspCamera = new THREE.PerspectiveCamera(
      THIRD_PERSON_CONFIG.fov,
      1,
      THIRD_PERSON_CONFIG.near,
      THIRD_PERSON_CONFIG.far,
    );
    const cameraOffset = new THREE.Vector3(
      ISOMETRIC_CAMERA_OFFSET.x,
      ISOMETRIC_CAMERA_OFFSET.y,
      ISOMETRIC_CAMERA_OFFSET.z,
    );
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xc8ddff, 0x26302e, 1.35);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffd7a5, 3.1);
    key.position.set(-3, 8, 5); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -8; key.shadow.camera.right = 8; key.shadow.camera.top = 8; key.shadow.camera.bottom = -8;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fbce8, 0.85); fill.position.set(5, 4, -4); scene.add(fill);

    const resources: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }> = [];
    const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, position: [number, number, number], cast = true) => {
      const mesh = new THREE.Mesh(geometry, material); mesh.position.set(...position); mesh.castShadow = cast; mesh.receiveShadow = true; scene.add(mesh);
      resources.push({ geometry, material }); return mesh;
    };
    const floorMat = new THREE.MeshStandardMaterial({ color: '#293438', roughness: 1 });
    addMesh(new THREE.PlaneGeometry(48, 48), floorMat, [0, -0.035, 0], false).rotation.x = -Math.PI / 2;
    const diskMat = new THREE.MeshStandardMaterial({ color: '#394344', roughness: 1, flatShading: true });
    addMesh(new THREE.CylinderGeometry(3.5, 3.7, 0.12, 12), diskMat, [0, 0.005, 0], false);
    // Radial stone seams and a slim path create a readable arena without imported textures.
    const seamMat = new THREE.MeshStandardMaterial({ color: '#252d30', roughness: 1 });
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const seam = addMesh(new THREE.BoxGeometry(0.018, 0.006, 3.3), seamMat, [0, 0.069, 0], false);
      seam.rotation.y = a;
    }
    const pathMat = new THREE.MeshStandardMaterial({ color: '#4b4b40', roughness: 1 });
    addMesh(new THREE.BoxGeometry(1.6, 0.012, 12), pathMat, [0, 0.074, -7], false);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffc45c', transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const ring = addMesh(new THREE.RingGeometry(0.43, 0.48, 32), ringMat, [0, 0.083, 0], false);
    ring.rotation.x = -Math.PI / 2;

    const rockMat = new THREE.MeshStandardMaterial({ color: '#424b45', roughness: 1, flatShading: true });
    const crystalMat = new THREE.MeshStandardMaterial({ color: '#51b8ad', emissive: '#1a736a', emissiveIntensity: 0.45, roughness: 0.52, flatShading: true });
    const cameraObstacles: CameraObstacleSphere[] = [];
    for (let i = 0; i < 8; i++) {
      // Offset ring by PI/8 so rocks frame the -Z stone path symmetrically instead of blocking spawn sightlines.
      const a = Math.PI * 2 * (i + 0.5) / 8;
      const x = Math.cos(a) * 3.15, z = Math.sin(a) * 3.15;
      const rockRadius = 0.42 + (i % 3) * 0.08;
      const rock = addMesh(new THREE.DodecahedronGeometry(rockRadius, 0), rockMat, [x, 0.40, z]);
      rock.scale.set(1.2, 0.85 + (i % 2) * 0.25, 0.95);
      cameraObstacles.push({ x, y: 0.45, z, radius: rockRadius * 1.2 });
      if (i % 2 === 0) {
        const cx = x * 0.86, cz = z * 0.86;
        const crystal = addMesh(new THREE.OctahedronGeometry(0.23, 0), crystalMat, [cx, 0.92, cz]);
        crystal.scale.y = 1.7;
        cameraObstacles.push({ x: cx, y: 0.92, z: cz, radius: 0.44 });
      }
    }
    const grassMat = new THREE.MeshStandardMaterial({ color: '#586854', roughness: 1, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.39996, r = 4.2 + (i % 4) * 0.36;
      const tuft = addMesh(new THREE.ConeGeometry(0.11 + (i % 2) * 0.035, 0.42 + (i % 3) * 0.12, 4), grassMat, [Math.cos(a) * r, 0.22, Math.sin(a) * r]);
      tuft.rotation.z = (i % 3 - 1) * 0.18;
    }

    const previewOptions = duchessPreview
      ? {
          face: { animate: true },
          body: RECOMMENDED_BODY_OPTIONS,
          materialEnhancements: RECOMMENDED_MATERIAL_ENHANCEMENTS,
          hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
        }
      : undefined;

    let cancelled = false;
    let character: ReturnType<typeof createProceduralActor> | null = null;
    let rig: THREE.Object3D & { position: THREE.Vector3; rotation: THREE.Euler } = {
      position: new THREE.Vector3(),
      rotation: new THREE.Euler(),
    } as unknown as THREE.Object3D & { position: THREE.Vector3; rotation: THREE.Euler };
    let characterRoot: THREE.Object3D | null = null;

    const mountCharacter = async () => {
      if (project.anatomy?.enabled) {
        const needsLoad =
          !getCachedAnatomyPack() ||
          !getCachedAnatomyLodPack() ||
          !getCachedBlenderHeadPack() ||
          !getCachedShibuHairTemplate();
        if (needsLoad) {
          setLoadingAssets(true);
          setLoadError(null);
          try {
            const [p] = await Promise.all([
              loadAnatomyPack(),
              loadAnatomyLodPack(),
              loadBlenderHeadPack(),
              loadShibuHairTemplate(),
            ]);
            if (cancelled) return;
            if (!p) throw new Error('Could not load anatomy assets for Playtest.');
            setLoadingAssets(false);
          } catch (err) {
            if (cancelled) return;
            setLoadingAssets(false);
            setLoadError(err instanceof Error ? err.message : 'Failed to load character assets.');
            return;
          }
        }
      }
      if (cancelled) return;
      setLoadingAssets(false);
      setLoadError(null);
      character = createProceduralActor(project, 'sunlit_field', previewOptions);
      if (project.anatomy?.dynamicFace?.defaultExpression && 'setExpressionPreset' in character.face) {
        character.face.setExpressionPreset(project.anatomy.dynamicFace.defaultExpression, true);
      } else {
        character.face.setExpressionWeight?.(duchessPreview ? expressionWeightRef.current : 0);
      }
      faceRef.current = character.face;
      rig = character.rig.rootGroup;
      characterRoot = character.rig.rootGroup;
      rigRef.current = character.rig;
      orbitRef.current = createThirdPersonOrbitState(rig.rotation.y);
      scene.add(character.object);
    };
    void mountCharacter();

    const dollAction = project.motion.activeState === 'melee' || project.motion.activeState === 'cast' ||
      project.motion.activeState === 'ranged' || project.motion.activeState === 'twitch'
      ? project.motion.activeState : 'ranged';
    let actionTime = 0;
    let activePointerId: number | null = null;
    let lastPointerX = 0;
    let lastPointerY = 0;
    const keys = movement.current;
    const setKey = (event: KeyboardEvent, down: boolean) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement | null)?.tagName ?? '')) return;
      const keyName = event.key.toLowerCase();
      if (['w', 'arrowup'].includes(keyName)) keys.forward = down;
      else if (['s', 'arrowdown'].includes(keyName)) keys.back = down;
      else if (['a', 'arrowleft'].includes(keyName)) keys.left = down;
      else if (['d', 'arrowright'].includes(keyName)) keys.right = down;
      else if (keyName === 'f' && isDoll && down && !event.repeat) {
        actionTime = 1 / project.motion.attack.speed;
        character?.restartMotion();
      }
      else if (keyName === 'escape' && down && !event.repeat) setPaused(value => !value);
      else return;
      event.preventDefault();
    };
    const onDown = (event: KeyboardEvent) => setKey(event, true);
    const onUp = (event: KeyboardEvent) => setKey(event, false);
    const clearKeys = () => {
      keys.forward = keys.back = keys.left = keys.right = false;
      activePointerId = null;
    };
    const canvas = renderer.domElement;
    const onPointerDown = (event: PointerEvent) => {
      if (cameraModeRef.current !== 'third-person' || event.button !== 0) return;
      activePointerId = event.pointerId;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      canvas.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (activePointerId !== event.pointerId || cameraModeRef.current !== 'third-person') return;
      const dx = event.clientX - lastPointerX;
      const dy = event.clientY - lastPointerY;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      orbitRef.current = orbitThirdPersonState(
        orbitRef.current,
        -dx * THIRD_PERSON_CONFIG.pointerYawSpeed,
        dy * THIRD_PERSON_CONFIG.pointerPitchSpeed,
      );
    };
    const onPointerEnd = (event: PointerEvent) => {
      if (activePointerId !== event.pointerId) return;
      activePointerId = null;
      if (canvas.hasPointerCapture?.(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    };
    const onWheel = (event: WheelEvent) => {
      if (cameraModeRef.current !== 'third-person') return;
      event.preventDefault();
      orbitRef.current = orbitThirdPersonState(
        orbitRef.current,
        0,
        0,
        event.deltaY * THIRD_PERSON_CONFIG.wheelZoomSpeed,
      );
    };
    const onDoubleClick = () => {
      if (cameraModeRef.current !== 'third-person') return;
      orbitRef.current = createThirdPersonOrbitState(rig.rotation.y);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', clearKeys);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDoubleClick);

    let width = 1, height = 1, raf = 0, previous = 0;
    const resize = () => {
      const rect = host.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      renderer.setSize(width, height, false);
      const aspect = width / height;
      const view = ISOMETRIC_VIEW_HEIGHT;
      orthoCamera.left = -view * aspect;
      orthoCamera.right = view * aspect;
      orthoCamera.top = view;
      orthoCamera.bottom = -view;
      orthoCamera.updateProjectionMatrix();
      perspCamera.aspect = aspect;
      perspCamera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize); observer.observe(host); resize();
    let previousPause = false;
    let previousReset = false;
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, previous ? (now - previous) / 1000 : 0); previous = now;
      const gamepad = Array.from(navigator.getGamepads?.() ?? []).find((pad) => pad?.mapping === 'standard');
      const gamepadPause = gamepad?.buttons[9]?.pressed ?? false;
      if (gamepadPause && !previousPause) setPaused((value) => !value);
      previousPause = gamepadPause;
      const gamepadReset = gamepad?.buttons[11]?.pressed ?? false;
      if (gamepadReset && !previousReset && cameraModeRef.current === 'third-person') {
        orbitRef.current = createThirdPersonOrbitState(rig.rotation.y);
      }
      previousReset = gamepadReset;
      if (cameraModeRef.current === 'third-person' && gamepad) {
        const rightStickX = gamepad.axes[2] ?? 0;
        const rightStickY = gamepad.axes[3] ?? 0;
        const orbitX = Math.abs(rightStickX) > 0.17 ? rightStickX : 0;
        const orbitY = Math.abs(rightStickY) > 0.17 ? rightStickY : 0;
        if (orbitX !== 0 || orbitY !== 0) {
          orbitRef.current = orbitThirdPersonState(
            orbitRef.current,
            -orbitX * THIRD_PERSON_CONFIG.gamepadOrbitSpeed * dt,
            orbitY * THIRD_PERSON_CONFIG.gamepadOrbitSpeed * dt,
          );
        }
      }
      if (!pauseRef.current && character && characterRoot) {
        const stickX = gamepad?.axes[0] ?? 0;
        const stickY = gamepad?.axes[1] ?? 0;
        const dx = Number(keys.right) - Number(keys.left) + (Math.abs(stickX) > 0.17 ? stickX : 0);
        const dz = Number(keys.back) - Number(keys.forward) + (Math.abs(stickY) > 0.17 ? stickY : 0);
        const basis = computeCameraMovementBasis(cameraModeRef.current, orbitRef.current.yaw);
        const travel = computeCameraRelativeTravel({ right: dx, back: dz }, basis);
        const moving = travel.x * travel.x + travel.z * travel.z > 0;
        if (moving) {
          characterRoot.position.x += travel.x * 2.65 * dt;
          characterRoot.position.z += travel.z * 2.65 * dt;
          const angle = Math.atan2(travel.x, travel.z);
          const difference = angle - characterRoot.rotation.y;
          characterRoot.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-10 * dt));
        }
        const motion = actionTime > 0 ? dollAction : moving ? 'walk' : 'idle';
        character.update(dt, motion);
        actionTime = Math.max(0, actionTime - dt);
      }
      const target = characterRoot ? characterRoot.position : rig.position;
      ring.position.x = target.x;
      ring.position.z = target.z;
      if (cameraModeRef.current === 'third-person') {
        const rawPose = computeThirdPersonCameraPose(target, orbitRef.current);
        const pose = resolveThirdPersonCameraObstruction(rawPose, cameraObstacles);
        perspCamera.position.set(pose.position.x, pose.position.y, pose.position.z);
        perspCamera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
        renderer.render(scene, perspCamera);
      } else {
        orthoCamera.position.copy(target).add(cameraOffset);
        orthoCamera.lookAt(target.x, target.y + ISOMETRIC_TARGET_HEIGHT, target.z);
        renderer.render(scene, orthoCamera);
      }
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf); observer.disconnect();
      rigRef.current = null;
      faceRef.current = null;
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', clearKeys);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDoubleClick);
      character?.dispose();
      for (const { geometry, material } of resources) { geometry.dispose(); if (Array.isArray(material)) material.forEach(m => m.dispose()); else material.dispose(); }
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [isDoll, project, duchessPreview, retryNonce]);

  useEffect(() => {
    faceRef.current?.setExpressionWeight?.(duchessPreview ? expressionWeight : 0);
  }, [duchessPreview, expressionWeight]);

  const basePrompts = isDoll
    ? 'WASD, arrows or left stick · F plays the Doll action · Esc / Start pauses'
    : 'WASD, arrows or left stick · Esc / Start pauses';
  const prompts = cameraMode === 'third-person'
    ? `${basePrompts} · Drag or right stick orbits · Double-click or Reset frames behind`
    : basePrompts;

  return (
    <GameShell className="fixed inset-0 z-50" worldLabel="Playable character scene"
      status={paused ? 'Paused' : project.name}
      prompts={prompts}
      objective={<div className="flex w-full items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onExit} aria-label="Exit playtest" className="rounded-lg p-2 text-zinc-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"><ArrowLeft size={18}/></button>
          <div>
            <h1 className="text-sm font-bold tracking-wide">Playtest</h1>
            <p className="text-[11px] text-zinc-400">{project.name} · {cameraMode === 'third-person' ? 'Third-person preview' : 'Isometric arena'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <p className="hidden text-xs text-zinc-400 lg:block">Move with <kbd className="rounded border border-white/15 px-1.5 py-0.5 text-zinc-200">W A S D</kbd> or arrow keys</p>
          {onToggleDuchessPreview && (
            <button
              id="playtest-duchess-preview"
              type="button"
              onClick={onToggleDuchessPreview}
              aria-pressed={duchessPreview}
              title="Opt-in 12C preview: continuous knees & elbows, sculpted feet, blink/gaze, restrained expression, skin/cloth polish, and layered bob hair with root depth & anisotropic highlights"
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${
                duchessPreview
                  ? 'border-amber-300/60 bg-amber-400 text-zinc-950'
                  : 'border-white/15 bg-zinc-950/70 text-zinc-300 hover:text-white'
              }`}
            >
              Enhanced preview
            </button>
          )}
          {duchessPreview && onExpressionWeightChange && project.proceduralBody.face === 'illustrated' && (
            <div
              role="group"
              aria-label="Temporary expression weight"
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950/70 px-2 py-1 text-xs text-zinc-200"
            >
              <label htmlFor="playtest-expression-weight" className="text-[11px] font-medium text-zinc-300">
                Expression
              </label>
              <input
                id="playtest-expression-weight"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={expressionWeight}
                onChange={(e) => onExpressionWeightChange(parseFloat(e.target.value))}
                aria-valuemin={0}
                aria-valuemax={1}
                aria-valuenow={expressionWeight}
                className="w-16 accent-amber-400"
              />
              <span className="w-8 text-right font-mono text-[10px] text-zinc-400">
                {Math.round(expressionWeight * 100)}%
              </span>
              {expressionWeight > 0 && (
                <button
                  type="button"
                  onClick={() => onExpressionWeightChange(0)}
                  aria-label="Reset expression to neutral"
                  className="rounded px-1 text-[10px] font-semibold text-amber-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  Neutral
                </button>
              )}
            </div>
          )}
          <div role="group" aria-label="Camera mode" className="flex items-center rounded-lg border border-white/15 bg-zinc-950/70 p-0.5">
            <button
              type="button"
              onClick={() => selectCameraMode('isometric')}
              aria-pressed={cameraMode === 'isometric'}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${
                cameraMode === 'isometric' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-300 hover:text-white'
              }`}
            >
              Isometric
            </button>
            <button
              type="button"
              onClick={() => selectCameraMode('third-person')}
              aria-pressed={cameraMode === 'third-person'}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${
                cameraMode === 'third-person' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-300 hover:text-white'
              }`}
            >
              Third-person
            </button>
          </div>
          {cameraMode === 'third-person' && (
            <button
              type="button"
              onClick={resetThirdPersonCamera}
              aria-label="Reset third-person camera"
              className="flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RotateCcw size={14} /> Reset
            </button>
          )}
          <button type="button" onClick={() => setPaused(value => !value)} aria-pressed={paused} className="flex items-center gap-2 rounded-lg border border-amber-300/30 bg-amber-400 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
            {paused ? <Play size={15}/> : <Pause size={15}/>} {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" onClick={onExit} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400">Exit</button>
        </div>
      </div>}>
      <div ref={hostRef} className={`absolute inset-0 ${cameraMode === 'third-person' ? 'cursor-grab active:cursor-grabbing' : ''}`}>
        {loadingAssets && !loadError && (
          <div role="status" className="absolute inset-0 z-10 grid place-items-center bg-zinc-950/65 p-4">
            <div className="rounded-xl border border-zinc-700 bg-zinc-900/95 px-5 py-3 text-xs font-medium text-zinc-200 shadow-xl">
              Loading anatomy, head &amp; hair assets…
            </div>
          </div>
        )}
        {loadError && (
          <div role="alert" className="absolute inset-0 z-10 grid place-items-center bg-zinc-950/80 p-4">
            <div className="max-w-sm space-y-2.5 rounded-xl border border-rose-500/50 bg-zinc-900 p-4 text-xs text-rose-100 shadow-xl">
              <div className="font-semibold text-rose-300">Could not launch Playtest</div>
              <p className="text-zinc-300">{loadError}</p>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="rounded-md bg-rose-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-rose-400"
              >
                Retry loading
              </button>
            </div>
          </div>
        )}
        {paused && <div className="pointer-events-none absolute inset-0 z-[1] grid place-items-center bg-black/25"><span className="rounded-xl border border-white/15 bg-zinc-950/80 px-6 py-3 text-lg font-bold tracking-widest shadow-xl">PAUSED</span></div>}
      </div>
    </GameShell>
  );
};
