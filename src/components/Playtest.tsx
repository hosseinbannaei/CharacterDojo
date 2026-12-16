import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowLeft, Pause, Play } from 'lucide-react';
import { GameShell } from 'wrench-gui';
import type { CharacterProjectV1 } from '../engine/schema/characterSchema';
import { createProceduralActor } from '../engine/procedural/runtime';

export interface PlaytestProps { project: CharacterProjectV1; onExit: () => void; }

/** Minimal playable isometric preview. Every generated Three resource is released on unmount. */
export const Playtest: React.FC<PlaytestProps> = ({ project, onExit }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [paused, setPaused] = useState(false);
  const pauseRef = useRef(false);
  const movement = useRef({ x: 0, z: 0, forward: false, back: false, left: false, right: false });

  const isDoll = Boolean(project.proceduralBody.guideRecipe?.dollArms);

  useEffect(() => { pauseRef.current = paused; }, [paused]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#10151b');
    scene.fog = new THREE.Fog('#10151b', 11, 27);
    const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 60);
    const cameraOffset = new THREE.Vector3(6, 7, 7);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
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
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * 2 * i / 8;
      const x = Math.cos(a) * 3.05, z = Math.sin(a) * 3.05;
      const rock = addMesh(new THREE.DodecahedronGeometry(0.42 + (i % 3) * 0.08, 0), rockMat, [x, 0.40, z]);
      rock.scale.set(1.2, 0.85 + (i % 2) * 0.25, 0.95);
      if (i % 2 === 0) {
        const crystal = addMesh(new THREE.OctahedronGeometry(0.23, 0), crystalMat, [x * 0.84, 0.92, z * 0.84]);
        crystal.scale.y = 1.7;
      }
    }
    const grassMat = new THREE.MeshStandardMaterial({ color: '#586854', roughness: 1, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.39996, r = 4.2 + (i % 4) * 0.36;
      const tuft = addMesh(new THREE.ConeGeometry(0.11 + (i % 2) * 0.035, 0.42 + (i % 3) * 0.12, 4), grassMat, [Math.cos(a) * r, 0.22, Math.sin(a) * r]);
      tuft.rotation.z = (i % 3 - 1) * 0.18;
    }

    const character = createProceduralActor(project, 'sunlit_field');
    const rig = character.rig;
    scene.add(character.object);

    const dollAction = project.motion.activeState === 'melee' || project.motion.activeState === 'cast' ||
      project.motion.activeState === 'ranged' || project.motion.activeState === 'twitch'
      ? project.motion.activeState : 'ranged';
    let actionTime = 0;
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
        character.restartMotion();
      }
      else if (keyName === 'escape' && down && !event.repeat) setPaused(value => !value);
      else return;
      event.preventDefault();
    };
    const onDown = (event: KeyboardEvent) => setKey(event, true);
    const onUp = (event: KeyboardEvent) => setKey(event, false);
    const clearKeys = () => { keys.forward = keys.back = keys.left = keys.right = false; };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp); window.addEventListener('blur', clearKeys);

    let width = 1, height = 1, raf = 0, previous = 0;
    const resize = () => {
      const rect = host.getBoundingClientRect(); width = Math.max(1, rect.width); height = Math.max(1, rect.height);
      renderer.setSize(width, height, false);
      const aspect = width / height, view = 4.5;
      camera.left = -view * aspect; camera.right = view * aspect; camera.top = view; camera.bottom = -view;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize); observer.observe(host); resize();
    const screenRight = new THREE.Vector3(cameraOffset.z, 0, -cameraOffset.x).normalize();
    const screenBack = new THREE.Vector3(cameraOffset.x, 0, cameraOffset.z).normalize();
    const travel = new THREE.Vector3();
    let previousPause = false;
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, previous ? (now - previous) / 1000 : 0); previous = now;
      const gamepad = Array.from(navigator.getGamepads?.() ?? []).find((pad) => pad?.mapping === 'standard');
      const gamepadPause = gamepad?.buttons[9]?.pressed ?? false;
      if (gamepadPause && !previousPause) setPaused((value) => !value);
      previousPause = gamepadPause;
      if (!pauseRef.current) {
        const stickX = gamepad?.axes[0] ?? 0;
        const stickY = gamepad?.axes[1] ?? 0;
        const dx = Number(keys.right) - Number(keys.left) + (Math.abs(stickX) > 0.17 ? stickX : 0);
        const dz = Number(keys.back) - Number(keys.forward) + (Math.abs(stickY) > 0.17 ? stickY : 0);
        travel.copy(screenRight).multiplyScalar(dx).addScaledVector(screenBack, dz);
        const moving = travel.lengthSq() > 0;
        if (moving) {
          travel.clampLength(0, 1);
          rig.rootGroup.position.addScaledVector(travel, 2.65 * dt);
          const angle = Math.atan2(travel.x, travel.z);
          const difference = angle - rig.rootGroup.rotation.y;
          rig.rootGroup.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-10 * dt));
        }
        const motion = actionTime > 0 ? dollAction : moving ? 'walk' : 'idle';
        character.update(dt, motion);
        actionTime = Math.max(0, actionTime - dt);
      }
      const target = rig.rootGroup.position;
      ring.position.x = target.x;
      ring.position.z = target.z;
      camera.position.copy(target).add(cameraOffset);
      camera.lookAt(target.x, target.y + 0.95, target.z);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf); observer.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', clearKeys);
      character.dispose();
      for (const { geometry, material } of resources) { geometry.dispose(); if (Array.isArray(material)) material.forEach(m => m.dispose()); else material.dispose(); }
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [isDoll, project]);

  return (
    <GameShell className="fixed inset-0 z-50" worldLabel="Playable character scene"
      status={paused ? 'Paused' : project.name}
      prompts={isDoll ? 'WASD, arrows or left stick · F plays the Doll action · Esc / Start pauses' : 'WASD, arrows or left stick · Esc / Start pauses'}
      objective={<div className="flex w-full items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onExit} aria-label="Exit playtest" className="rounded-lg p-2 text-zinc-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"><ArrowLeft size={18}/></button>
          <div><h1 className="text-sm font-bold tracking-wide">Playtest</h1><p className="text-[11px] text-zinc-400">{project.name} · Isometric arena</p></div>
        </div>
        <div className="flex items-center gap-3">
          <p className="hidden text-xs text-zinc-400 sm:block">Move with <kbd className="rounded border border-white/15 px-1.5 py-0.5 text-zinc-200">W A S D</kbd> or arrow keys</p>
          <button type="button" onClick={() => setPaused(value => !value)} aria-pressed={paused} className="flex items-center gap-2 rounded-lg border border-amber-300/30 bg-amber-400 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
            {paused ? <Play size={15}/> : <Pause size={15}/>} {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" onClick={onExit} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400">Exit</button>
        </div>
      </div>}>
      <div ref={hostRef} className="absolute inset-0">
        {paused && <div className="pointer-events-none absolute inset-0 z-[1] grid place-items-center bg-black/25"><span className="rounded-xl border border-white/15 bg-zinc-950/80 px-6 py-3 text-lg font-bold tracking-widest shadow-xl">PAUSED</span></div>}
      </div>
    </GameShell>
  );
};
