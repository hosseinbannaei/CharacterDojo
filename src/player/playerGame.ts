import * as THREE from 'three';
import {
  type CameraSpringState,
  type PlaytestCameraMode,
  THIRD_PERSON_CONFIG,
  ISOMETRIC_CAMERA_OFFSET,
  ISOMETRIC_TARGET_HEIGHT,
  computeCameraMovementBasis,
  computeCameraRelativeTravel,
  computeThirdPersonCameraPose,
  createCameraSpringState,
  createThirdPersonOrbitState,
  orbitThirdPersonState,
  stepCameraSpring,
} from '../components/playtestCamera';
import { createCombatVfx, type CombatVfx } from './combatVfx';
import type { DamagePopup } from './PlayerCrosshair';
import { createSoundEngine, type SoundEngine } from '../engine/audio/soundEngine';
import {
  type DodgeStyle,
  type PersonalityId,
  PERSONALITY_PROFILES,
  createResponsiveMotionState,
  evaluateResponsiveMotion,
  type ResponsiveMotionAction,
  type ResponsiveMotionState,
} from '../engine/motion/responsiveMotion';
import { probeObstaclesProximity } from '../engine/motion/environmentReactivity';
import { createNetClient, type NetClient } from '../engine/net/netClient';
import {
  PROTOCOL_VERSION,
  type RoomMode,
} from '../engine/net/protocol';
import type {
  SaveDocument,
  Vec3,
  WrenchProjectDocument,
  ZoneDef,
} from '../engine/project/projectSchema';
import {
  createProceduralActor as createRealProceduralActor,
  makeCharacterDocument,
  RECOMMENDED_BODY_OPTIONS,
  RECOMMENDED_HAIR_SHADING,
} from '../engine/procedural/runtime';
import type { CharacterProjectV1, ProceduralMotionConfig } from '../engine/schema/characterSchema';
import {
  RECOMMENDED_MATERIAL_ENHANCEMENTS,
  type ViewportLightingMode,
} from '../engine/shaders/noirToonMaterial';
import {
  type CombatFighterState,
  type CombatSimState,
  type OpponentId,
  DEFAULT_ACTION_MOVES,
  createCombatSim,
  resetCombatSim,
  stepCombatSim,
  swapOpponent,
} from '../engine/sim/combatSim';
import {
  DEFAULT_RACE_COURSE,
  type RaceState,
  createRaceState,
  resetRaceState,
  stepRaceState,
  triggerSafeRespawn,
} from '../engine/sim/raceSim';
import { applyRuleEvent } from '../engine/sim/ruleEngine';
import {
  createCharacterPhysicsState,
  requestJump,
  stepCharacterPhysics,
  type CharacterPhysicsState,
} from '../engine/sim/physics';
import { createChunkStreamer, type ChunkStreamer } from '../engine/world/chunkStreamer';
import type { WorldZoneSpec } from '../engine/world/worldCompiler';
import {
  LIGHTING_PRESETS,
  type LightingPresetName,
  buildChunkMesh,
  buildTrackRibbon,
  buildVehicleMesh,
  buildZoneStaticProps,
  disposeObject3D,
  updateDoorMesh,
} from '../engine/world/worldRenderer';

export type QualityTier = 'standard' | 'low';

export type PlayerActionKind =
  | 'attack'
  | 'heavy'
  | 'shoot'
  | 'dodge'
  | 'guard'
  | 'counter'
  | 'interact'
  | 'reset'
  | 'pause';

export interface PlayerHudSnapshot {
  zoneId: string;
  zoneName: string;
  zoneKind: ZoneDef['kind'];
  cameraMode: PlaytestCameraMode;
  personality: PersonalityId;
  quality: QualityTier;
  paused: boolean;
  muted: boolean;
  reducedMotion: boolean;
  translucentHero: boolean;
  playerHp: number;
  playerMaxHp: number;
  playerStamina: number;
  playerAmmo: number;
  playerMaxAmmo: number;
  comboStep: number;
  softLockActive: boolean;
  pointerLocked: boolean;
  isFiring: boolean;
  isGrounded: boolean;
  damagePopups: DamagePopup[];
  enemyName: string | null;
  enemyHp: number;
  enemyMaxHp: number;
  enemyTelegraphing: boolean;
  duelOpponentId: OpponentId;
  combatPhase: CombatSimState['phase'] | null;
  combatOutcome: CombatSimState['outcome'] | null;
  round: number;
  raceActive: boolean;
  raceLap: number;
  raceTotalLaps: number;
  raceSpeed: number;
  raceCurrentLapMs: number;
  raceBestLapMs: number | null;
  raceFinished: boolean;
  inventory: Record<string, number>;
  questFlags: Record<string, boolean>;
  activeStorySceneId: string | null;
  notification: string | null;
  netStatus: string;
  remotePlayerCount: number;
  roomId: string | null;
}

export interface PlayerDiagnostics {
  zoneId: string;
  loadedChunks: number;
  pendingChunks: number;
  evictedChunks: number;
  compiledChunks: number;
  drawCalls: number;
  triangles: number;
  position: Vec3;
  fpsEstimate: number;
  disposed: boolean;
  netConnected: boolean;
}

export interface PlayerGameOptions {
  project: WrenchProjectDocument;
  save?: SaveDocument;
  characterId?: string;
  personality?: PersonalityId;
  enhancedPreview?: boolean;
  quality?: QualityTier;
  reducedMotion?: boolean;
  translucentHero?: boolean;
  wsUrl?: string;
  buildId?: string;
  onHudUpdate?: (hud: PlayerHudSnapshot) => void;
  onSaveChange?: (save: SaveDocument) => void;
  onExit?: () => void;
}

export interface PlayerGameHandle {
  setZone(zoneId: string): void;
  setCameraMode(mode: PlaytestCameraMode): void;
  setPersonality(id: PersonalityId): void;
  setQuality(tier: QualityTier): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  setReducedMotion(reduced: boolean): void;
  setTranslucentHero(enabled: boolean): void;
  swapDuelOpponent(id: OpponentId): void;
  triggerAction(kind: PlayerActionKind): void;
  skipStory(): void;
  resetCurrentZone(): void;
  respawnRace(): void;
  joinMultiplayer(mode: RoomMode, inviteCode?: string): void;
  toggleReady(): void;
  leaveMultiplayer(): void;
  getHudSnapshot(): PlayerHudSnapshot;
  getDiagnostics(): PlayerDiagnostics;
  dispose(): void;
}

type RealProceduralActor = ReturnType<typeof createRealProceduralActor>;

interface ProceduralActorHandle {
  actor: RealProceduralActor;
  rig: RealProceduralActor['rig'];
  rootGroup: THREE.Group;
  setLighting(mode: ViewportLightingMode): void;
  dispose(): void;
}

/**
 * Pure helper: creates a default SaveDocument for a project when none is provided.
 */
export function createDefaultSaveForProject(
  project: WrenchProjectDocument,
  buildId = 'local_build',
): SaveDocument {
  const startZone = project.zones.find((z) => z.id === project.startZoneId) ?? project.zones[0];
  const spawn = startZone?.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
  return {
    format: 'wrench.save',
    version: 1,
    buildId,
    generatorVersion: project.generatorVersion,
    zoneId: startZone?.id ?? project.startZoneId,
    position: { ...spawn },
    inventory: {},
    questFlags: {},
    unlockedDoorIds: [],
    claimedRewardIds: [],
    worldDeltas: {},
    bestLapMs: null,
    fighterRecord: { wins: 0, losses: 0 },
    migrationsApplied: [],
  };
}

/**
 * Pure helper: maps a zone kind to its procedural lighting preset.
 */
export function getLightingPresetForZone(kind: ZoneDef['kind']): LightingPresetName {
  switch (kind) {
    case 'crypt':
      return 'horror';
    case 'duel':
      return 'arena';
    case 'road':
      return 'dusk';
    case 'action':
    case 'circuit':
    case 'hub':
    default:
      return 'daylight';
  }
}

/**
 * Pure helper: builds an initial HUD snapshot from project, zone, and runtime state.
 */
export function buildInitialHudSnapshot(
  _project: WrenchProjectDocument,
  zone: ZoneDef | undefined,
  save: SaveDocument,
  overrides: Partial<PlayerHudSnapshot> = {},
): PlayerHudSnapshot {
  const activeStory =
    typeof save.worldDeltas.activeStorySceneId === 'string'
      ? save.worldDeltas.activeStorySceneId
      : null;
  return {
    zoneId: zone?.id ?? save.zoneId,
    zoneName: zone?.name ?? save.zoneId,
    zoneKind: zone?.kind ?? 'custom',
    cameraMode: 'third-person',
    personality: 'poised',
    quality: 'standard',
    paused: false,
    muted: true,
    reducedMotion: false,
    translucentHero: false,
    playerHp: 100,
    playerMaxHp: 100,
    playerStamina: 100,
    playerAmmo: 6,
    playerMaxAmmo: 6,
    comboStep: 0,
    softLockActive: false,
    pointerLocked: false,
    isFiring: false,
    isGrounded: true,
    damagePopups: [],
    enemyName: null,
    enemyHp: 0,
    enemyMaxHp: 0,
    enemyTelegraphing: false,
    duelOpponentId: 'sentinel',
    combatPhase: null,
    combatOutcome: null,
    round: 1,
    raceActive: zone?.kind === 'circuit',
    raceLap: 1,
    raceTotalLaps: DEFAULT_RACE_COURSE.laps,
    raceSpeed: 0,
    raceCurrentLapMs: 0,
    raceBestLapMs: save.bestLapMs,
    raceFinished: false,
    inventory: { ...save.inventory },
    questFlags: { ...save.questFlags },
    activeStorySceneId: activeStory,
    notification: null,
    netStatus: 'disconnected',
    remotePlayerCount: 0,
    roomId: null,
    ...overrides,
  };
}

function getViewportLightingForZone(kind: ZoneDef['kind']): ViewportLightingMode {
  switch (kind) {
    case 'crypt':
      return 'dungeon_torch';
    case 'duel':
      return 'dusk_arena';
    case 'road':
      return 'dusk_arena';
    case 'action':
    case 'circuit':
    case 'hub':
    default:
      return 'sunlit_field';
  }
}

/**
 * Wraps the real CharacterDojo procedural actor runtime (hair, face, clothes, materials).
 */
function createProceduralActor(
  character: CharacterProjectV1 | undefined,
  zoneKind: ZoneDef['kind'] = 'hub',
): ProceduralActorHandle {
  if (!character) {
    throw new Error('Cannot create procedural actor without a CharacterProjectV1.');
  }
  const actor = createRealProceduralActor(
    makeCharacterDocument(character),
    getViewportLightingForZone(zoneKind),
    {
      face: { animate: true },
      body: RECOMMENDED_BODY_OPTIONS,
      materialEnhancements: RECOMMENDED_MATERIAL_ENHANCEMENTS,
      hair: { useLayeredDuchessBob: true, shading: RECOMMENDED_HAIR_SHADING },
    },
  );
  return {
    actor,
    rig: actor.rig,
    rootGroup: actor.object,
    setLighting(mode: ViewportLightingMode): void {
      actor.setLighting(mode);
    },
    dispose(): void {
      actor.dispose();
    },
  };
}

function getDefaultMotionConfig(character: CharacterProjectV1 | undefined): ProceduralMotionConfig {
  if (character?.motion) return character.motion;
  return {
    activeState: 'idle',
    quantizeHz: 0,
    idle: { breathing: 1, sway: 0.7, stanceWidth: 1, armRelax: 0.8 },
    walk: { speed: 1, stride: 1, bounce: 1, armSwing: 1, lean: 0.08 },
    run: { speed: 1.4, stride: 1.2, forwardLean: 0.24, armPump: 1.2, armsBack: false },
    attack: { speed: 1.1, windup: 0.28, power: 1.1, torsoTwist: 1 },
  };
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function createPlayerGame(
  host: HTMLElement,
  options: PlayerGameOptions,
): PlayerGameHandle {
  const { project, onHudUpdate, onSaveChange } = options;

  let save: SaveDocument = options.save
    ? {
        ...options.save,
        position: { ...options.save.position },
        inventory: { ...options.save.inventory },
        questFlags: { ...options.save.questFlags },
        unlockedDoorIds: [...options.save.unlockedDoorIds],
        claimedRewardIds: [...options.save.claimedRewardIds],
        worldDeltas: { ...options.save.worldDeltas },
        fighterRecord: { ...options.save.fighterRecord },
        migrationsApplied: [...options.save.migrationsApplied],
      }
    : createDefaultSaveForProject(project, options.buildId);

  let cameraMode: PlaytestCameraMode = 'third-person';
  let personality: PersonalityId = options.personality ?? 'poised';
  let quality: QualityTier = options.quality ?? 'standard';
  let paused = false;
  let reducedMotion = Boolean(options.reducedMotion);
  let translucentHero = options.translucentHero ?? false;
  let disposed = false;
  let ready = false;
  let lastNotification: string | null = null;

  const sound: SoundEngine = createSoundEngine();
  sound.setMuted(true);

  const renderer = new THREE.WebGLRenderer({
    antialias: quality === 'standard',
    powerPreference: quality === 'low' ? 'low-power' : 'default',
  });
  renderer.setPixelRatio(quality === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(Math.max(1, host.clientWidth || 800), Math.max(1, host.clientHeight || 600));
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    THIRD_PERSON_CONFIG.fov,
    Math.max(1, host.clientWidth || 800) / Math.max(1, host.clientHeight || 600),
    THIRD_PERSON_CONFIG.near,
    THIRD_PERSON_CONFIG.far,
  );

  // Lights
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
  const hemiLight = new THREE.HemisphereLight(0xdbeeff, 0x6f7a62, 0.75);
  const keyLight = new THREE.DirectionalLight(0xfff3d6, 1.85);
  keyLight.position.set(24, 38, 18);
  const rimLight = new THREE.DirectionalLight(0x99c8ff, 0.4);
  rimLight.position.set(-18, 14, -18);
  const lanternLight = new THREE.PointLight(0xffb85c, 2.2, 16, 1.5);
  lanternLight.visible = false;
  scene.add(ambientLight, hemiLight, keyLight, rimLight, lanternLight);

  // Zone container groups
  const chunkGroup = new THREE.Group();
  const propsGroup = new THREE.Group();
  const actorGroup = new THREE.Group();
  const remoteGroup = new THREE.Group();
  scene.add(chunkGroup, propsGroup, actorGroup, remoteGroup);

  const chunkMeshes = new Map<string, THREE.Group>();
  let chunkStreamer: ChunkStreamer | null = null;
  let currentZone: ZoneDef | undefined =
    project.zones.find((z) => z.id === save.zoneId) ?? project.zones[0];

  const heroCharacter =
    project.characters.find((c) => c.id === options.characterId) ?? project.characters[0];
  const heroMotionCfg = getDefaultMotionConfig(heroCharacter);
  const heroActor = createProceduralActor(heroCharacter, currentZone?.kind ?? 'hub');
  const heroMotionState: ResponsiveMotionState = createResponsiveMotionState();
  actorGroup.add(heroActor.rootGroup);

  let heroPos: Vec3 = { ...save.position };
  let heroYaw = 0;
  let orbit = createThirdPersonOrbitState(heroYaw);
  let camSpring: CameraSpringState | null = null;

  // Combat, Race, Vehicle, Real Procedural Enemy state
  let combatSim: CombatSimState | null = null;
  let enemyActor: ProceduralActorHandle | null = null;
  let enemyMotionState: ResponsiveMotionState = createResponsiveMotionState();
  let enemyMotionCfg: ProceduralMotionConfig = getDefaultMotionConfig(heroCharacter);
  let enemyPersonality: PersonalityId = 'stoic';
  let raceState: RaceState | null = null;
  let vehicleMesh: THREE.Group | null = null;
  let trackRibbon: THREE.Group | null = null;
  let duelOpponentId: OpponentId = 'sentinel';
  const npcMeshes = new Map<string, ProceduralActorHandle>();
  const remoteActors = new Map<string, ProceduralActorHandle>();

  function buildRivalCharacter(opponentId: OpponentId): CharacterProjectV1 {
    const base =
      project.characters.find((c) => c.id !== heroCharacter?.id) ??
      heroCharacter!;
    const palettes: Record<OpponentId, { primary: string; secondary: string; accent: string; rim: string; name: string }> = {
      sentinel: { primary: '#2d1f26', secondary: '#5e2329', accent: '#f43f5e', rim: '#fda4af', name: 'Sentinel' },
      brawler: { primary: '#2f261e', secondary: '#6e4722', accent: '#f59e0b', rim: '#fde68a', name: 'Brawler' },
      duelist: { primary: '#1e1b2e', secondary: '#4c3575', accent: '#a855f7', rim: '#e9d5ff', name: 'Duelist' },
    };
    const pal = palettes[opponentId];
    return {
      ...base,
      id: `rival_${opponentId}`,
      name: pal.name,
      material: {
        ...base.material,
        primaryColor: pal.primary,
        secondaryColor: pal.secondary,
        accentColor: pal.accent,
        rimColor: pal.rim,
      },
      proportions: {
        ...base.proportions,
        height: opponentId === 'brawler' ? Math.max(1.06, base.proportions.height) : base.proportions.height,
        bulk: opponentId === 'brawler' ? Math.max(1.18, base.proportions.bulk) : base.proportions.bulk,
      },
    };
  }

  function spawnEnemyActor(opponentId: OpponentId, zoneKind: ZoneDef['kind']): void {
    if (enemyActor) {
      actorGroup.remove(enemyActor.rootGroup);
      enemyActor.dispose();
      enemyActor = null;
    }
    const rival = buildRivalCharacter(opponentId);
    enemyMotionCfg = getDefaultMotionConfig(rival);
    enemyMotionState = createResponsiveMotionState();
    enemyPersonality = opponentId === 'duelist' ? 'spry' : 'stoic';
    enemyActor = createProceduralActor(rival, zoneKind);
    actorGroup.add(enemyActor.rootGroup);
  }

  // Soft-lock target ring + bullet tracer FX (pure procedural Three meshes)
  const lockRingGeo = new THREE.RingGeometry(0.68, 0.86, 28);
  lockRingGeo.rotateX(-Math.PI / 2);
  const lockRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const lockRingMesh = new THREE.Mesh(lockRingGeo, lockRingMat);
  lockRingMesh.visible = false;
  scene.add(lockRingMesh);

  const tracerMat = new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95 });
  const tracerGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 1.3, 0),
    new THREE.Vector3(0, 1.3, 0),
  ]);
  const tracerLine = new THREE.Line(tracerGeo, tracerMat);
  tracerLine.visible = false;
  scene.add(tracerLine);

  const muzzleGeo = new THREE.OctahedronGeometry(0.18, 0);
  const muzzleMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const muzzleMesh = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzleMesh.visible = false;
  scene.add(muzzleMesh);

  const combatVfx: CombatVfx = createCombatVfx(scene);

  interface WorldDamagePopup {
    id: string;
    x: number;
    y: number;
    z: number;
    text: string;
    color: string;
    age: number;
    duration: number;
  }
  const worldDamagePopups: WorldDamagePopup[] = [];
  let nextPopupId = 1;
  const projVec = new THREE.Vector3();

  function spawnDamagePopup(x: number, y: number, z: number, text: string, color: string, duration = 0.85): void {
    const jitterX = (Math.random() - 0.5) * 0.45;
    worldDamagePopups.push({
      id: `dmg_${nextPopupId++}`,
      x: x + jitterX,
      y,
      z,
      text,
      color,
      age: 0,
      duration,
    });
    if (worldDamagePopups.length > 16) {
      worldDamagePopups.shift();
    }
  }

  function projectDamagePopups(): DamagePopup[] {
    if (worldDamagePopups.length === 0) return [];
    const out: DamagePopup[] = [];
    for (const p of worldDamagePopups) {
      projVec.set(p.x, p.y, p.z).project(camera);
      if (projVec.z < -1 || projVec.z > 1) continue;
      out.push({
        id: p.id,
        xPct: (projVec.x * 0.5 + 0.5) * 100,
        yPct: (-projVec.y * 0.5 + 0.5) * 100,
        text: p.text,
        color: p.color,
        ageRatio: Math.min(1, p.age / Math.max(0.001, p.duration)),
      });
    }
    return out;
  }

  function setActorOpacity(root: THREE.Object3D, opacity: number): void {
    const clamped = Math.max(0.1, Math.min(1, opacity));
    const isTrans = clamped < 0.99;
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          const m = mat as THREE.Material & {
            opacity?: number;
            transparent?: boolean;
            depthWrite?: boolean;
            uniforms?: Record<string, { value: unknown }>;
          };
          const isOutline = m.side === THREE.BackSide;
          const effOpacity = isTrans && isOutline ? clamped * 0.22 : clamped;
          m.transparent = isTrans;
          m.depthWrite = !isOutline;
          if (typeof m.opacity === 'number') m.opacity = effOpacity;
          if (m.uniforms && m.uniforms.uOpacity) {
            m.uniforms.uOpacity.value = effOpacity;
          }
          m.needsUpdate = true;
        }
      }
    });
  }

  function setActorHitFlash(root: THREE.Object3D, active: boolean): void {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          const m = mat as THREE.Material & {
            emissiveIntensity?: number;
            uniforms?: Record<string, { value: unknown }>;
          };
          if (m.uniforms && m.uniforms.uEmissive) {
            if (m.userData.__baseEmissive === undefined) {
              m.userData.__baseEmissive = Number(m.uniforms.uEmissive.value) || 0;
            }
            m.uniforms.uEmissive.value = active ? 0.95 : (m.userData.__baseEmissive as number);
          } else if (typeof m.emissiveIntensity === 'number') {
            if (m.userData.__baseEmissiveInt === undefined) {
              m.userData.__baseEmissiveInt = m.emissiveIntensity;
            }
            m.emissiveIntensity = active ? 1.2 : (m.userData.__baseEmissiveInt as number);
          }
        }
      }
    });
  }

  let tracerTimer = 0;
  let enemyHitFlashTimer = 0;
  let enemyWasFlashActive = false;
  let lastPlayerActiveMove: string | null = null;
  let enemyOrbCooldown = 2.6;
  let camShakeTimer = 0;
  let camShakeIntensity = 0;
  let aimingTimer = 0;
  const HUB_DASH_DURATION = 0.4;
  const HUB_DASH_SPEED = 13.0;
  let hubVelX = 0;
  let hubVelZ = 0;
  let hubDashDirX = 0;
  let hubDashDirZ = 1;
  let hubDashStyle: DodgeStyle = 'dive';
  let hubDodgeTimer = 0;
  let combatDodgeStyle: DodgeStyle = 'dive';
  let airJumpsRemaining = 1;
  let isFlippingJump = false;
  let flipJumpTimer = 0;
  let prevHeroVelX = 0;
  let prevHeroVelZ = 0;
  let landAnimTimer = 0;
  let heroTurnRate = 0;
  let heroPhysics: CharacterPhysicsState = createCharacterPhysicsState(0);

  function pickDodgeStyle(right: number, back: number): DodgeStyle {
    if (Math.abs(right) > Math.abs(back) + 0.15) {
      return right < 0 ? 'cartwheel-left' : 'cartwheel-right';
    }
    if (back > 0.2) return 'backflip';
    return 'dive';
  }

  function fighterToMotionIntent(
    fighter: CombatFighterState,
    lookTarget: Vec3,
    yaw: number,
    options?: { isEnemy?: boolean; aimTarget?: Vec3 | null; aiming?: boolean },
  ): {
    action: ResponsiveMotionAction;
    actionProgress?: number;
    comboStep?: 0 | 1 | 2 | 3;
    aiming?: boolean;
    aimTarget?: Vec3 | null;
    aimStrength?: number;
    moveSpeed: number;
    facingYaw: number;
    lookTarget: Vec3;
  } {
    const speed = Math.hypot(fighter.vx, fighter.vz);
    if (fighter.stunTicks > 0 || fighter.hitFlashTicks > 0) {
      return {
        action: 'hit',
        actionProgress: Math.min(1, (8 - Math.min(8, fighter.stunTicks + fighter.hitFlashTicks)) / 8),
        moveSpeed: speed,
        facingYaw: yaw,
        lookTarget,
      };
    }
    if (options?.isEnemy && combatSim?.aiState === 'telegraph') {
      return {
        action: 'telegraph',
        actionProgress: Math.min(1, (10 - Math.min(10, combatSim.aiTimerTicks)) / 10),
        moveSpeed: speed,
        facingYaw: yaw,
        lookTarget,
      };
    }
    if (fighter.activeMove) {
      const def = DEFAULT_ACTION_MOVES[fighter.activeMove];
      const total = Math.max(1, def.startupTicks + def.activeTicks + def.recoveryTicks);
      const progress = Math.min(0.999, fighter.moveTick / total);
      const mapped: ResponsiveMotionAction =
        fighter.activeMove === 'dodge'
          ? 'dodge'
          : fighter.activeMove === 'guard'
            ? 'guard'
            : fighter.activeMove === 'counter'
              ? 'counter'
              : 'melee';
      const step: 0 | 1 | 2 | 3 =
        fighter.activeMove === 'light'
          ? 1
          : fighter.activeMove === 'combo2'
            ? 2
            : fighter.activeMove === 'combo3' || fighter.activeMove === 'heavy'
              ? 3
              : fighter.comboStep;
      return {
        action: mapped,
        actionProgress: progress,
        comboStep: mapped === 'melee' ? step : undefined,
        aiming: mapped === 'dodge' ? options?.aiming : false,
        aimTarget: mapped === 'dodge' ? options?.aimTarget : null,
        moveSpeed: speed,
        facingYaw: yaw,
        lookTarget,
      };
    }
    if (fighter.guarding) {
      return { action: 'guard', moveSpeed: speed, facingYaw: yaw, lookTarget };
    }
    return {
      action: speed > 2.2 ? 'run' : speed > 0.15 ? 'walk' : 'idle',
      aiming: options?.aiming,
      aimTarget: options?.aimTarget,
      aimStrength: options?.aiming ? 0.95 : 0,
      moveSpeed: speed,
      facingYaw: yaw,
      lookTarget,
    };
  }

  // Net client (optional wsUrl)
  let netClient: NetClient | null = null;
  if (options.wsUrl) {
    netClient = createNetClient({
      url: options.wsUrl,
      handshake: {
        protocolVersion: PROTOCOL_VERSION,
        generatorVersion: project.generatorVersion,
        clientBuildId: options.buildId,
      },
      playerId: `player_${Math.random().toString(36).slice(2, 10)}`,
      displayName: heroCharacter?.name ?? 'Traveler',
    });
  }

  // Input state
  const keys = new Set<string>();
  let pendingAttack = false;
  let pendingHeavy = false;
  let pendingShoot = false;
  let pendingDodge = false;
  let pendingGuard = false;
  let pendingCounter = false;

  // Timing
  let rafId = 0;
  let lastFrameMs = 0;
  let fpsEstimate = 60;
  let hudThrottleTimer = 0;
  let combatAccum = 0;
  let prevSimPlayerX = 0;
  let prevSimPlayerZ = 0;
  let prevSimEnemyX = 0;
  let prevSimEnemyZ = 0;
  let simEnemyYaw = 0;
  let hasSimPrev = false;
  const COMBAT_TICK_HZ = 20;
  const COMBAT_TICK_DT = 1 / COMBAT_TICK_HZ;

  function emitSave(): void {
    onSaveChange?.({
      ...save,
      position: { ...save.position },
      inventory: { ...save.inventory },
      questFlags: { ...save.questFlags },
      unlockedDoorIds: [...save.unlockedDoorIds],
      claimedRewardIds: [...save.claimedRewardIds],
      worldDeltas: { ...save.worldDeltas },
      fighterRecord: { ...save.fighterRecord },
      migrationsApplied: [...save.migrationsApplied],
    });
  }

  function applyLighting(zoneKind: ZoneDef['kind']): void {
    const presetName = getLightingPresetForZone(zoneKind);
    const p = LIGHTING_PRESETS[presetName];
    scene.background = new THREE.Color(p.background);
    scene.fog = new THREE.Fog(p.fogColor, p.fogNear, p.fogFar);
    ambientLight.color.setHex(p.ambientColor);
    ambientLight.intensity = p.ambientIntensity;
    hemiLight.color.setHex(p.hemiSkyColor);
    hemiLight.groundColor.setHex(p.hemiGroundColor);
    hemiLight.intensity = p.hemiIntensity;
    keyLight.color.setHex(p.keyColor);
    keyLight.intensity = p.keyIntensity;
    keyLight.position.set(p.keyPosition[0], p.keyPosition[1], p.keyPosition[2]);
    rimLight.color.setHex(p.rimColor);
    rimLight.intensity = p.rimIntensity;
    lanternLight.visible = zoneKind === 'crypt';
    const viewportLighting = getViewportLightingForZone(zoneKind);
    heroActor.setLighting(viewportLighting);
    enemyActor?.setLighting(viewportLighting);
    for (const npc of npcMeshes.values()) {
      npc.setLighting(viewportLighting);
    }
    for (const remote of remoteActors.values()) {
      remote.setLighting(viewportLighting);
    }
  }

  function clearZoneObjects(): void {
    combatVfx.clear();
    worldDamagePopups.length = 0;
    enemyHitFlashTimer = 0;
    enemyWasFlashActive = false;
    lastPlayerActiveMove = null;
    enemyOrbCooldown = 2.6;
    hasSimPrev = false;
    combatAccum = 0;
    camSpring = null;
    for (const mesh of chunkMeshes.values()) {
      chunkGroup.remove(mesh);
      disposeObject3D(mesh);
    }
    chunkMeshes.clear();

    if (chunkStreamer) {
      chunkStreamer.dispose();
      chunkStreamer = null;
    }

    while (propsGroup.children.length > 0) {
      const child = propsGroup.children.pop()!;
      disposeObject3D(child);
    }

    for (const npc of npcMeshes.values()) {
      actorGroup.remove(npc.rootGroup);
      npc.dispose();
    }
    npcMeshes.clear();

    if (enemyActor) {
      actorGroup.remove(enemyActor.rootGroup);
      enemyActor.dispose();
      enemyActor = null;
    }
    if (vehicleMesh) {
      actorGroup.remove(vehicleMesh);
      disposeObject3D(vehicleMesh);
      vehicleMesh = null;
    }
    if (trackRibbon) {
      propsGroup.remove(trackRibbon);
      disposeObject3D(trackRibbon);
      trackRibbon = null;
    }

    combatSim = null;
    raceState = null;
  }

  function syncChunks(x: number, z: number): void {
    if (!chunkStreamer || !currentZone) return;
    const res = chunkStreamer.update(x, z);
    for (const evictedKey of res.evicted) {
      const existing = chunkMeshes.get(evictedKey);
      if (existing) {
        chunkGroup.remove(existing);
        disposeObject3D(existing);
        chunkMeshes.delete(evictedKey);
      }
    }
    for (const chunk of res.loaded) {
      const key = chunkKey(chunk.cx, chunk.cz);
      if (chunkMeshes.has(key)) continue;
      const mesh = buildChunkMesh(chunk, currentZone.kind);
      chunkMeshes.set(key, mesh);
      chunkGroup.add(mesh);
    }
  }

  function sampleFloor(x: number, z: number): { height: number; normal: { x: number; y: number; z: number } } {
    const chunkSize = 16;
    const sampleH = (wx: number, wz: number): number => {
      if (!chunkStreamer) return 0;
      const cx = Math.floor(wx / chunkSize);
      const cz = Math.floor(wz / chunkSize);
      const chunk = chunkStreamer.getChunk(cx, cz);
      if (!chunk) return 0;
      const stride = chunk.size + 1;
      const lx = Math.max(0, Math.min(chunk.size, wx - cx * chunk.size));
      const lz = Math.max(0, Math.min(chunk.size, wz - cz * chunk.size));
      const ix = Math.min(chunk.size - 1, Math.floor(lx));
      const iz = Math.min(chunk.size - 1, Math.floor(lz));
      const fx = lx - ix;
      const fz = lz - iz;
      const h00 = chunk.heightGrid[iz * stride + ix] ?? 0;
      const h10 = chunk.heightGrid[iz * stride + ix + 1] ?? h00;
      const h01 = chunk.heightGrid[(iz + 1) * stride + ix] ?? h00;
      const h11 = chunk.heightGrid[(iz + 1) * stride + ix + 1] ?? h00;
      const h0 = h00 + (h10 - h00) * fx;
      const h1 = h01 + (h11 - h01) * fx;
      return h0 + (h1 - h0) * fz;
    };
    const height = sampleH(x, z);
    const eps = 0.5;
    const hx = sampleH(x + eps, z) - sampleH(x - eps, z);
    const hz = sampleH(x, z + eps) - sampleH(x, z - eps);
    const nx = -hx / (2 * eps);
    const nz = -hz / (2 * eps);
    const ny = 1;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { height, normal: { x: nx / len, y: ny / len, z: nz / len } };
  }

  function loadZone(zoneId: string): void {
    const target = project.zones.find((z) => z.id === zoneId) ?? project.zones[0];
    if (!target) return;

    clearZoneObjects();
    currentZone = target;
    save.zoneId = target.id;

    const spawn = target.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
    heroPos = { ...spawn };
    heroYaw = target.spawns[0]?.rotationY ?? 0;
    heroPhysics = createCharacterPhysicsState(spawn.y ?? 0);
    landAnimTimer = 0;
    hubVelX = 0;
    hubVelZ = 0;
    orbit = createThirdPersonOrbitState(heroYaw);
    camSpring = null;
    save.position = { ...heroPos };

    applyLighting(target.kind);
    sound.startAmbient(target.kind === 'crypt' ? 'ambient_horror' : 'ambient_hub');

    const zoneSpec: WorldZoneSpec = {
      id: target.id,
      seed: project.seed,
      generatorVersion: project.generatorVersion,
      terrainAmplitude: target.kind === 'road' ? 0.65 : target.kind === 'crypt' ? 0.1 : 0.3,
    };
    chunkStreamer = createChunkStreamer(zoneSpec, project.seed, project.generatorVersion, {
      radius: quality === 'low' ? 1 : 2,
      maxCachedChunks: quality === 'low' ? 9 : 25,
    });
    syncChunks(heroPos.x, heroPos.z);

    const staticProps = buildZoneStaticProps(target, save.unlockedDoorIds, save.claimedRewardIds);
    propsGroup.add(staticProps);

    // Spawn NPCs
    for (const npc of target.npcs) {
      const npcChar = project.characters.find((c) => c.id === npc.characterId);
      const handle = createProceduralActor(npcChar ?? heroCharacter, target.kind);
      handle.rootGroup.position.set(npc.position.x, npc.position.y, npc.position.z);
      npcMeshes.set(npc.id, handle);
      actorGroup.add(handle.rootGroup);
    }

    // Zone-specific runtime wiring
    if (target.kind === 'action') {
      combatSim = createCombatSim({
        mode: 'action',
        tickHz: COMBAT_TICK_HZ,
        ringRadius: 10,
        enemyId: 'sentinel',
        rewardResultId: 'ember_seal',
        maxRounds: 1,
      });
      spawnEnemyActor('sentinel', target.kind);
      orbit = { yaw: Math.PI, pitch: THIRD_PERSON_CONFIG.defaultPitch, distance: THIRD_PERSON_CONFIG.defaultDistance };
      prevSimPlayerX = combatSim.player.x;
      prevSimPlayerZ = combatSim.player.z;
      prevSimEnemyX = combatSim.enemy.x;
      prevSimEnemyZ = combatSim.enemy.z;
      simEnemyYaw = Math.atan2(combatSim.enemy.facingX, combatSim.enemy.facingZ);
      hasSimPrev = true;
    } else if (target.kind === 'duel') {
      combatSim = createCombatSim({
        mode: 'duel',
        tickHz: COMBAT_TICK_HZ,
        ringRadius: 8,
        enemyId: duelOpponentId,
        maxRounds: 3,
      });
      spawnEnemyActor(duelOpponentId, target.kind);
      // Side-angled arena duel framing so BOTH fighters are clearly visible on entry
      orbit = { yaw: 0.15, pitch: 0.24, distance: 6.2 };
    } else if (target.kind === 'circuit') {
      raceState = createRaceState(DEFAULT_RACE_COURSE);
      if (save.bestLapMs !== null) {
        raceState.bestLapMs = save.bestLapMs;
      }
      const splinePoints = DEFAULT_RACE_COURSE.waypoints.map((wp) => ({
        x: wp.x,
        y: 0.05,
        z: wp.z,
      }));
      splinePoints.push({ ...splinePoints[0]! });
      const gatePoints = raceState.gates.map((g) => ({ x: g.x, y: 0, z: g.z }));
      trackRibbon = buildTrackRibbon(splinePoints, DEFAULT_RACE_COURSE.defaultWidth, gatePoints);
      propsGroup.add(trackRibbon);
      vehicleMesh = buildVehicleMesh();
      actorGroup.add(vehicleMesh);
      heroActor.rootGroup.visible = false;
      const carYaw = Math.atan2(Math.cos(raceState.heading), Math.sin(raceState.heading));
      orbit = { yaw: carYaw + Math.PI, pitch: 0.28, distance: 7.4 };
    } else {
      heroActor.rootGroup.visible = true;
    }

    if (target.kind !== 'circuit') {
      heroActor.rootGroup.visible = true;
      setActorOpacity(heroActor.rootGroup, translucentHero ? 0.55 : 1.0);
    }

    emitSave();
    emitHud();
  }

  function handleInteract(): void {
    if (!currentZone) return;
    sound.unlock();

    // Check nearby doors
    for (const door of currentZone.doors) {
      const dist = Math.hypot(door.position.x - heroPos.x, door.position.z - heroPos.z);
      if (dist <= 3.2) {
        const res = applyRuleEvent(project, save, { type: 'interact_door', doorId: door.id });
        save = res.save;
        lastNotification = res.notifications[0] ?? res.reason;
        if (res.soundCueId) sound.play(res.soundCueId);
        if (res.unlockedDoorId) {
          const doorGroup = propsGroup.getObjectByName(`door_${res.unlockedDoorId}`) as
            | THREE.Group
            | undefined;
          if (doorGroup) updateDoorMesh(doorGroup, true);
        }
        emitSave();
        if (res.travelZoneId) {
          loadZone(res.travelZoneId);
        } else {
          emitHud();
        }
        return;
      }
    }

    // Check nearby portals
    for (const portal of currentZone.portals) {
      const dist = Math.hypot(portal.position.x - heroPos.x, portal.position.z - heroPos.z);
      if (dist <= 3.0) {
        const res = applyRuleEvent(project, save, { type: 'portal_travel', portalId: portal.id });
        save = res.save;
        lastNotification = res.notifications[0] ?? res.reason;
        if (res.soundCueId) sound.play(res.soundCueId);
        emitSave();
        if (res.travelZoneId) {
          loadZone(res.travelZoneId);
        }
        return;
      }
    }

    // Check nearby NPCs
    for (const npc of currentZone.npcs) {
      const dist = Math.hypot(npc.position.x - heroPos.x, npc.position.z - heroPos.z);
      if (dist <= 3.2) {
        const res = applyRuleEvent(project, save, {
          type: 'talk_npc',
          npcId: npc.id,
          dialogueId: npc.dialogueId,
        });
        save = res.save;
        lastNotification = res.notifications[0] ?? res.reason;
        if (res.soundCueId) sound.play(res.soundCueId);
        emitSave();
        emitHud();
        return;
      }
    }

    // Check unclaimed zone items
    for (let i = 0; i < currentZone.itemIds.length; i += 1) {
      const itemId = currentZone.itemIds[i]!;
      const ix = (i - (currentZone.itemIds.length - 1) * 0.5) * 2.2;
      const iz = 2.5;
      const dist = Math.hypot(ix - heroPos.x, iz - heroPos.z);
      if (dist <= 2.6 && !save.claimedRewardIds.includes(itemId)) {
        const res = applyRuleEvent(project, save, {
          type: 'pickup_item',
          itemId,
          pickupId: itemId,
        });
        save = res.save;
        lastNotification = res.notifications[0] ?? res.reason;
        if (res.soundCueId) sound.play('pickup');
        const rewardObj = propsGroup.getObjectByName(`reward_${itemId}`);
        if (rewardObj) {
          rewardObj.parent?.remove(rewardObj);
          disposeObject3D(rewardObj);
        }
        emitSave();
        emitHud();
        return;
      }
    }
  }

  function findLookTarget(): Vec3 | null {
    if (combatSim && !combatSim.enemy.defeated) {
      return { x: combatSim.enemy.x, y: 1.5, z: combatSim.enemy.z };
    }
    if (!currentZone) return null;
    for (const npc of currentZone.npcs) {
      const d = Math.hypot(npc.position.x - heroPos.x, npc.position.z - heroPos.z);
      if (d <= 8) return { x: npc.position.x, y: npc.position.y + 1.5, z: npc.position.z };
    }
    return null;
  }

  function getHudSnapshot(): PlayerHudSnapshot {
    const netState = netClient?.getState();
    return buildInitialHudSnapshot(project, currentZone, save, {
      cameraMode,
      personality,
      quality,
      paused,
      muted: sound.getMuted(),
      reducedMotion,
      translucentHero,
      playerHp: combatSim ? combatSim.player.hp : 100,
      playerMaxHp: combatSim ? combatSim.player.maxHp : 100,
      playerStamina: combatSim ? combatSim.player.stamina : 100,
      playerAmmo: combatSim ? combatSim.player.ammo : 6,
      playerMaxAmmo: combatSim ? combatSim.player.maxAmmo : 6,
      comboStep: combatSim ? combatSim.player.comboStep : 0,
      softLockActive:
        combatSim !== null &&
        !combatSim.enemy.defeated &&
        Math.hypot(combatSim.enemy.x - combatSim.player.x, combatSim.enemy.z - combatSim.player.z) <= 12,
      pointerLocked,
      isFiring: tracerTimer > 0,
      isGrounded: heroPhysics.isGrounded,
      damagePopups: projectDamagePopups(),
      enemyName: combatSim ? combatSim.config.enemyId : null,
      enemyHp: combatSim ? combatSim.enemy.hp : 0,
      enemyMaxHp: combatSim ? combatSim.enemy.maxHp : 0,
      enemyTelegraphing: combatSim ? combatSim.aiState === 'telegraph' : false,
      duelOpponentId,
      combatPhase: combatSim ? combatSim.phase : null,
      combatOutcome: combatSim ? combatSim.outcome : null,
      round: combatSim ? combatSim.round : 1,
      raceActive: raceState !== null,
      raceLap: raceState ? raceState.lap : 1,
      raceTotalLaps: raceState ? raceState.course.laps : DEFAULT_RACE_COURSE.laps,
      raceSpeed: raceState ? Math.round(raceState.speed * 10) / 10 : 0,
      raceCurrentLapMs: raceState ? raceState.currentLapMs : 0,
      raceBestLapMs: raceState ? raceState.bestLapMs : save.bestLapMs,
      raceFinished: raceState ? raceState.finished : false,
      notification: lastNotification,
      netStatus: netState?.status ?? 'disconnected',
      remotePlayerCount: netState ? Math.max(0, netState.players.length - 1) : 0,
      roomId: netState?.roomId ?? null,
    });
  }

  function emitHud(): void {
    onHudUpdate?.(getHudSnapshot());
  }

  function readMoveInput(): { right: number; back: number; dodge: boolean; attack: boolean; shoot: boolean; guard: boolean; counter: boolean } {
    let right = 0;
    let back = 0;
    if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) back += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) back -= 1;

    let gpDodge = false;
    let gpAttack = false;
    let gpShoot = false;
    let gpGuard = false;
    let gpCounter = false;

    const gamepads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads[0];
    if (gp) {
      const lx = Math.abs(gp.axes[0] ?? 0) > 0.15 ? (gp.axes[0] ?? 0) : 0;
      const ly = Math.abs(gp.axes[1] ?? 0) > 0.15 ? (gp.axes[1] ?? 0) : 0;
      right += lx;
      back += ly;
      gpAttack = Boolean(gp.buttons[0]?.pressed);
      gpDodge = Boolean(gp.buttons[1]?.pressed);
      gpGuard = Boolean(gp.buttons[2]?.pressed);
      gpCounter = Boolean(gp.buttons[3]?.pressed);
      gpShoot = Boolean(gp.buttons[7]?.pressed || gp.buttons[5]?.pressed);
    }

    return {
      right: Math.max(-1, Math.min(1, right)),
      back: Math.max(-1, Math.min(1, back)),
      dodge: pendingDodge || gpDodge,
      attack: pendingAttack || gpAttack,
      shoot: pendingShoot || gpShoot,
      guard: pendingGuard || keys.has('KeyK') || gpGuard,
      counter: pendingCounter || keys.has('KeyL') || keys.has('KeyC') || gpCounter,
    };
  }

  function stepFrame(nowMs: number): void {
    if (disposed) return;
    rafId = requestAnimationFrame(stepFrame);

    const rawDt = lastFrameMs === 0 ? 1 / 60 : (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    fpsEstimate = fpsEstimate * 0.9 + (1 / dt) * 0.1;

    if (!paused && currentZone) {
      const input = readMoveInput();
      const basis = computeCameraMovementBasis(cameraMode, orbit.yaw);
      const travel = computeCameraRelativeTravel({ right: input.right, back: input.back }, basis);
      const moveSpeed = Math.hypot(travel.x, travel.z);

      if (raceState && vehicleMesh) {
        raceState = stepRaceState(
          raceState,
          {
            throttle: -input.back,
            // In Three.js Y-up with forward=(cos h, 0, sin h), +heading turns clockwise (RIGHT), so D (+1) -> +steer
            steer: input.right,
            brake: keys.has('Space'),
            boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
          },
          dt,
        );
        heroPos = { x: raceState.x, y: 0, z: raceState.z };
        const carYaw = Math.atan2(Math.cos(raceState.heading), Math.sin(raceState.heading));
        heroYaw = carYaw;
        vehicleMesh.position.set(raceState.x, 0.06, raceState.z);
        vehicleMesh.rotation.y = carYaw;
        // Smooth chase camera trailing behind vehicle unless user is actively dragging orbit
        if (!isDraggingOrbit && !pointerLocked) {
          const desiredYaw = carYaw + Math.PI;
          const diff = Math.atan2(Math.sin(desiredYaw - orbit.yaw), Math.cos(desiredYaw - orbit.yaw));
          orbit = { ...orbit, yaw: orbit.yaw + diff * (1 - Math.exp(-5.5 * dt)) };
        }
        if (raceState.bestLapMs !== null && raceState.bestLapMs !== save.bestLapMs) {
          save.bestLapMs = raceState.bestLapMs;
          sound.play('lap');
          emitSave();
        }
      } else if (combatSim && enemyActor) {
        if (!hasSimPrev) {
          prevSimPlayerX = combatSim.player.x;
          prevSimPlayerZ = combatSim.player.z;
          prevSimEnemyX = combatSim.enemy.x;
          prevSimEnemyZ = combatSim.enemy.z;
          simEnemyYaw = Math.atan2(combatSim.enemy.facingX, combatSim.enemy.facingZ);
          hasSimPrev = true;
        }
        combatAccum += dt;
        while (combatAccum >= COMBAT_TICK_DT) {
          combatAccum -= COMBAT_TICK_DT;
          prevSimPlayerX = combatSim.player.x;
          prevSimPlayerZ = combatSim.player.z;
          prevSimEnemyX = combatSim.enemy.x;
          prevSimEnemyZ = combatSim.enemy.z;
          const prevEvents = combatSim.events.length;
          stepCombatSim(combatSim, {
            moveX: travel.x,
            moveZ: travel.z,
            light: input.attack,
            heavy: pendingHeavy,
            shoot: input.shoot,
            dodge: input.dodge,
            guard: input.guard,
            counter: input.counter,
          });
          for (let i = prevEvents; i < combatSim.events.length; i += 1) {
            const ev = combatSim.events[i]!;
            if (ev.type === 'hit') {
              sound.play('hit');
              const isBig = ev.move === 'combo3' || ev.move === 'heavy';
              camShakeTimer = 0.12;
              camShakeIntensity = isBig ? 0.18 : 0.08;
              const defender = ev.defender === 'enemy' ? combatSim.enemy : combatSim.player;
              const hitY = sampleFloor(defender.x, defender.z).height + 1.25;
              const hitPos = new THREE.Vector3(defender.x, hitY, defender.z);
              const sparkColor = isBig ? 0xfbbf24 : ev.defender === 'enemy' ? 0xfef08a : 0xf43f5e;
              combatVfx.spawnHitSparks(hitPos, sparkColor, isBig ? 14 : 9);
              combatVfx.spawnImpactRing(new THREE.Vector3(defender.x, hitY - 0.1, defender.z), sparkColor);
              if (ev.defender === 'enemy') {
                enemyHitFlashTimer = 0.14;
                spawnDamagePopup(
                  defender.x,
                  hitY + 0.65,
                  defender.z,
                  isBig ? `-${ev.damage}!` : `-${ev.damage}`,
                  isBig ? '#fbbf24' : '#f87171',
                );
                if (ev.move === 'combo3') {
                  spawnDamagePopup(
                    combatSim.player.x,
                    sampleFloor(combatSim.player.x, combatSim.player.z).height + 2.0,
                    combatSim.player.z,
                    '+6',
                    '#34d399',
                    0.95,
                  );
                }
              } else {
                spawnDamagePopup(defender.x, hitY + 0.65, defender.z, `-${ev.damage}`, '#f43f5e');
              }
            } else if (ev.type === 'shot') {
              sound.play('gunshot');
              aimingTimer = 0.6;
              tracerTimer = 0.09;
              camShakeTimer = 0.07;
              camShakeIntensity = 0.07;
              const pY = sampleFloor(ev.fromX, ev.fromZ).height + 1.32;
              const tY = sampleFloor(ev.toX, ev.toZ).height + 1.25;
              const fromPos = new THREE.Vector3(ev.fromX, pY, ev.fromZ);
              const toPos = new THREE.Vector3(ev.toX, tY, ev.toZ);
              combatVfx.spawnProjectile(fromPos, toPos, 0xfde047, 28, false);
              tracerLine.visible = false;
              muzzleMesh.position.set(ev.fromX, pY, ev.fromZ);
              muzzleMesh.visible = true;
              if (ev.hit) {
                combatVfx.spawnHitSparks(toPos, 0xfde047, 8);
                combatVfx.spawnImpactRing(new THREE.Vector3(ev.toX, tY - 0.08, ev.toZ), 0x38bdf8);
                if (ev.defender === 'enemy') {
                  enemyHitFlashTimer = 0.12;
                }
                spawnDamagePopup(ev.toX, tY + 0.65, ev.toZ, `-${ev.damage}`, '#fde047');
              }
            } else if (ev.type === 'dodge') {
              sound.play('dodge');
              combatVfx.spawnImpactRing(new THREE.Vector3(heroPos.x, heroPos.y + 0.08, heroPos.z), 0x67e8f9);
            } else if (ev.type === 'counter') {
              sound.play('parry');
              camShakeTimer = 0.15;
              camShakeIntensity = 0.14;
            } else if (ev.type === 'reward' && ev.rewardResultId) {
              const res = applyRuleEvent(project, save, {
                type: 'grant_reward',
                rewardId: ev.rewardResultId,
                itemIds: [ev.rewardResultId],
              });
              save = res.save;
              lastNotification = res.notifications[0] ?? `Reward: ${ev.rewardResultId}`;
              sound.play('pickup');
              emitSave();
            }
          }
          pendingAttack = false;
          pendingHeavy = false;
          pendingShoot = false;
          pendingDodge = false;
          pendingGuard = false;
          pendingCounter = false;
        }
        // Spawn procedural melee slash arc whenever player starts a slash move
        const currentMove = combatSim.player.activeMove;
        if (currentMove !== lastPlayerActiveMove) {
          lastPlayerActiveMove = currentMove;
          if (currentMove === 'light' || currentMove === 'combo2' || currentMove === 'combo3' || currentMove === 'heavy') {
            const step = currentMove === 'light' ? 1 : currentMove === 'combo2' ? 2 : 3;
            const slashY = sampleFloor(combatSim.player.x, combatSim.player.z).height + 1.22;
            const slashColor = currentMove === 'combo3' || currentMove === 'heavy' ? 0xfbbf24 : 0x5be7ff;
            combatVfx.spawnSlashArc(
              new THREE.Vector3(combatSim.player.x, slashY, combatSim.player.z),
              heroYaw,
              step,
              slashColor,
            );
          }
        }
        // Periodic enemy crimson energy orb projectile at mid-range for incoming threat readability
        if (!combatSim.enemy.defeated) {
          const eDist = Math.hypot(combatSim.enemy.x - combatSim.player.x, combatSim.enemy.z - combatSim.player.z);
          enemyOrbCooldown -= dt;
          if (enemyOrbCooldown <= 0 && eDist > 3.5 && eDist <= 11) {
            enemyOrbCooldown = 2.6;
            const eY = sampleFloor(combatSim.enemy.x, combatSim.enemy.z).height + 1.35;
            const pY = sampleFloor(combatSim.player.x, combatSim.player.z).height + 1.25;
            combatVfx.spawnProjectile(
              new THREE.Vector3(combatSim.enemy.x, eY, combatSim.enemy.z),
              new THREE.Vector3(combatSim.player.x, pY, combatSim.player.z),
              0xf43f5e,
              13,
              true,
            );
          }
        }
        const interpAlpha = Math.max(0, Math.min(1, combatAccum / COMBAT_TICK_DT));
        const renderPX = prevSimPlayerX + (combatSim.player.x - prevSimPlayerX) * interpAlpha;
        const renderPZ = prevSimPlayerZ + (combatSim.player.z - prevSimPlayerZ) * interpAlpha;
        const renderEX = prevSimEnemyX + (combatSim.enemy.x - prevSimEnemyX) * interpAlpha;
        const renderEZ = prevSimEnemyZ + (combatSim.enemy.z - prevSimEnemyZ) * interpAlpha;
        const targetEnemyYaw = Math.atan2(combatSim.enemy.facingX, combatSim.enemy.facingZ);
        const eYawDiff = Math.atan2(Math.sin(targetEnemyYaw - simEnemyYaw), Math.cos(targetEnemyYaw - simEnemyYaw));
        simEnemyYaw += eYawDiff * (1 - Math.exp(-14 * dt));
        heroPos = { x: renderPX, y: heroPhysics.y, z: renderPZ };
        enemyActor.rootGroup.position.set(renderEX, 0, renderEZ);
        enemyActor.rootGroup.rotation.y = simEnemyYaw;
        enemyActor.rootGroup.visible = !combatSim.enemy.defeated;
      } else {
        // Fixed BloodRayne Hub/exploration movement: sustained acrobatic directional dash burst
        if (input.dodge && hubDodgeTimer <= 0) {
          hubDodgeTimer = HUB_DASH_DURATION;
          hubDashStyle = pickDodgeStyle(input.right, input.back);
          if (moveSpeed > 0.08) {
            hubDashDirX = travel.x / moveSpeed;
            hubDashDirZ = travel.z / moveSpeed;
          } else {
            // Standing still? Dash cleanly forward along hero facing direction!
            hubDashDirX = Math.sin(heroYaw);
            hubDashDirZ = Math.cos(heroYaw);
          }
          sound.play('dodge');
          combatVfx.spawnImpactRing(new THREE.Vector3(heroPos.x, heroPos.y + 0.08, heroPos.z), 0x67e8f9);
        }
        let targetVx = travel.x * 6.2;
        let targetVz = travel.z * 6.2;
        if (hubDodgeTimer > 0) {
          hubDodgeTimer = Math.max(0, hubDodgeTimer - dt);
          const dashProg = 1 - hubDodgeTimer / HUB_DASH_DURATION;
          const speedCurve = dashProg < 0.7 ? 1.0 : Math.max(0.35, 1.0 - (dashProg - 0.7) / 0.3 * 0.65);
          targetVx = hubDashDirX * HUB_DASH_SPEED * speedCurve;
          targetVz = hubDashDirZ * HUB_DASH_SPEED * speedCurve;
        }
        const accelRate = hubDodgeTimer > 0 ? 40 : moveSpeed > 0.05 ? 24 : 28;
        const blend = 1 - Math.exp(-accelRate * dt);
        hubVelX += (targetVx - hubVelX) * blend;
        hubVelZ += (targetVz - hubVelZ) * blend;
        heroPos.x += hubVelX * dt;
        heroPos.z += hubVelZ * dt;
        // Consume dodge flag outside combat
        pendingDodge = false;
      }

      // Always face smoothly forward toward the camera look direction with slight follow delay & turn banking
      if (cameraMode === 'third-person' && !raceState) {
        const cameraForwardYaw = Math.atan2(Math.sin(orbit.yaw + Math.PI), Math.cos(orbit.yaw + Math.PI));
        const yawDiff = Math.atan2(Math.sin(cameraForwardYaw - heroYaw), Math.cos(cameraForwardYaw - heroYaw));
        const stepYaw = yawDiff * (1 - Math.exp(-12 * dt));
        heroTurnRate = Math.max(-6, Math.min(6, stepYaw / Math.max(0.001, dt)));
        heroYaw += stepYaw;
      } else {
        heroTurnRate = 0;
      }

      if (aimingTimer > 0) aimingTimer = Math.max(0, aimingTimer - dt);
      if (tracerTimer > 0) {
        tracerTimer = Math.max(0, tracerTimer - dt);
        if (tracerTimer <= 0) {
          tracerLine.visible = false;
          muzzleMesh.visible = false;
        }
      }
      if (camShakeTimer > 0) camShakeTimer = Math.max(0, camShakeTimer - dt);
      if (enemyHitFlashTimer > 0) enemyHitFlashTimer = Math.max(0, enemyHitFlashTimer - dt);
      if (enemyActor) {
        const flashActive = enemyHitFlashTimer > 0;
        if (flashActive !== enemyWasFlashActive) {
          enemyWasFlashActive = flashActive;
          setActorHitFlash(enemyActor.rootGroup, flashActive);
        }
      }
      combatVfx.update(dt);
      for (let i = worldDamagePopups.length - 1; i >= 0; i -= 1) {
        const p = worldDamagePopups[i]!;
        p.age += dt;
        if (p.age >= p.duration) {
          worldDamagePopups.splice(i, 1);
        }
      }

      syncChunks(heroPos.x, heroPos.z);
      const floorSample = sampleFloor(heroPos.x, heroPos.z);
      const onRoad = (currentZone.kind === 'hub' || currentZone.kind === 'road' || currentZone.kind === 'action') && Math.abs(heroPos.x) <= 1.8;
      const groundHeight = onRoad ? floorSample.height + 0.11 : floorSample.height;

      // Update combat dodge style whenever Shift/dodge is requested
      if (combatSim && input.dodge) {
        combatDodgeStyle = pickDodgeStyle(input.right, input.back);
      }

      // Real BloodRayne parkour jump, gravity, ground collision, and mid-air double-jump front-flip
      if (!raceState) {
        heroPhysics = stepCharacterPhysics(heroPhysics, dt, groundHeight, {
          jumpVelocity: 11.2,
          gravity: -27.5,
        });
        heroPos.y = heroPhysics.y;
        if (heroPhysics.justJumped) {
          airJumpsRemaining = 1;
          isFlippingJump = false;
          flipJumpTimer = 0;
          sound.play('dodge');
          combatVfx.spawnImpactRing(new THREE.Vector3(heroPos.x, heroPos.y + 0.08, heroPos.z), 0xe2e8f0);
        }
        if (heroPhysics.isGrounded) {
          airJumpsRemaining = 1;
          isFlippingJump = false;
          flipJumpTimer = 0;
        } else if (isFlippingJump) {
          flipJumpTimer += dt;
        }
        if (heroPhysics.landedThisFrame) {
          landAnimTimer = 0.22;
          if (heroPhysics.landingImpact > 0.15) {
            sound.play('footstep');
            combatVfx.spawnImpactRing(new THREE.Vector3(heroPos.x, groundHeight + 0.06, heroPos.z), 0x94a3b8);
          }
        }
        if (landAnimTimer > 0) landAnimTimer = Math.max(0, landAnimTimer - dt);
      } else {
        heroPos.y = groundHeight;
      }
      save.position = { ...heroPos };

      // Update soft-lock ring under rival
      if (combatSim && enemyActor && enemyActor.rootGroup.visible) {
        const eY = sampleFloor(combatSim.enemy.x, combatSim.enemy.z).height;
        const dist = Math.hypot(combatSim.enemy.x - heroPos.x, combatSim.enemy.z - heroPos.z);
        lockRingMesh.visible = dist <= 12;
        lockRingMesh.position.set(combatSim.enemy.x, eY + 0.06, combatSim.enemy.z);
        if (combatSim.aiState === 'telegraph') {
          lockRingMat.color.setHex(0xef4444);
          const pulse = 1 + Math.sin(nowMs * 0.03) * 0.16;
          lockRingMesh.scale.set(pulse, pulse, 1);
        } else {
          lockRingMat.color.setHex(aimingTimer > 0 ? 0xfde047 : 0x38bdf8);
          lockRingMesh.scale.set(1, 1, 1);
        }
      } else {
        lockRingMesh.visible = false;
      }

      // Update hero procedural actor with frame-accurate combat sync + BloodRayne gun aim
      heroActor.rootGroup.position.set(heroPos.x, heroPos.y, heroPos.z);
      heroActor.rootGroup.rotation.y = heroYaw;
      const heroAnimDt = reducedMotion ? dt * 0.25 : dt;
      const enemyAimTarget =
        enemyActor && enemyActor.rootGroup.visible
          ? { x: enemyActor.rootGroup.position.x, y: enemyActor.rootGroup.position.y + 1.32, z: enemyActor.rootGroup.position.z }
          : null;
      const heroLookTarget = findLookTarget() ?? enemyAimTarget ?? heroPos;
      const heroIntentBase = combatSim
        ? fighterToMotionIntent(combatSim.player, heroLookTarget, heroYaw, {
            aiming: aimingTimer > 0 && Boolean(enemyAimTarget),
            aimTarget: enemyAimTarget,
          })
        : {
            action: (hubDodgeTimer > 0 ? 'dodge' : moveSpeed > 0.7 ? 'run' : moveSpeed > 0.08 ? 'walk' : 'idle') as ResponsiveMotionAction,
            actionProgress: hubDodgeTimer > 0 ? 1 - hubDodgeTimer / HUB_DASH_DURATION : undefined,
            moveSpeed: Math.hypot(hubVelX, hubVelZ),
            facingYaw: heroYaw,
            lookTarget: heroLookTarget,
          };
      const isHeroJump = !heroPhysics.isGrounded && heroIntentBase.action !== 'melee' && heroIntentBase.action !== 'dodge';
      const heroIntent = {
        ...heroIntentBase,
        turnRate: heroTurnRate,
        dodgeStyle: combatSim ? combatDodgeStyle : hubDashStyle,
        jumpFlip: isFlippingJump,
        action: isHeroJump
          ? ((isFlippingJump || heroPhysics.vy > 0.4 ? 'jump' : 'fall') as ResponsiveMotionAction)
          : landAnimTimer > 0 && heroIntentBase.action === 'idle'
            ? ('land' as ResponsiveMotionAction)
            : heroIntentBase.action,
        actionProgress: isHeroJump
          ? Math.min(1, isFlippingJump ? flipJumpTimer / 0.56 : heroPhysics.airTime / 0.48)
          : landAnimTimer > 0 && heroIntentBase.action === 'idle'
            ? 1 - landAnimTimer / 0.22
            : heroIntentBase.actionProgress,
      };

      // Live Foot Ground IK samples & Mafia 2-style environment proximity / inertial acceleration
      const curVx = combatSim ? combatSim.player.vx : hubVelX;
      const curVz = combatSim ? combatSim.player.vz : hubVelZ;
      const ax = (curVx - prevHeroVelX) / Math.max(0.001, dt);
      const az = (curVz - prevHeroVelZ) / Math.max(0.001, dt);
      prevHeroVelX = curVx;
      prevHeroVelZ = curVz;
      const sinY = Math.sin(heroYaw);
      const cosY = Math.cos(heroYaw);
      const forwardAccel = ax * sinY + az * cosY;
      const lateralAccel = ax * cosY - az * sinY;
      const footSideX = cosY * 0.16;
      const footSideZ = -sinY * 0.16;
      const leftSample = sampleFloor(heroPos.x + footSideX, heroPos.z + footSideZ);
      const rightSample = sampleFloor(heroPos.x - footSideX, heroPos.z - footSideZ);
      const nearbyObstacles: Array<{ x: number; z: number; radius: number }> = [];
      if (combatSim && !combatSim.enemy.defeated) {
        nearbyObstacles.push({ x: combatSim.enemy.x, z: combatSim.enemy.z, radius: 0.45 });
      }
      if (currentZone) {
        for (const npc of currentZone.npcs) {
          nearbyObstacles.push({ x: npc.position.x, z: npc.position.z, radius: 0.42 });
        }
      }
      const wallProbe = probeObstaclesProximity(heroPos.x, heroPos.z, heroYaw, nearbyObstacles);

      heroActor.actor.update(heroAnimDt);
      evaluateResponsiveMotion(
        heroActor.rig,
        heroMotionCfg,
        heroIntent,
        {
          floorHeight: heroPos.y,
          floorNormal: floorSample.normal,
          leftFoot: { height: onRoad ? leftSample.height + 0.11 : leftSample.height, normal: leftSample.normal },
          rightFoot: { height: onRoad ? rightSample.height + 0.11 : rightSample.height, normal: rightSample.normal },
          leftWallDist: wallProbe.leftWallDist,
          rightWallDist: wallProbe.rightWallDist,
          frontWallDist: wallProbe.frontWallDist,
          forwardAccel,
          lateralAccel,
          actorHeight: 1.82,
          worldPos: heroPos,
        },
        PERSONALITY_PROFILES[personality],
        heroMotionState,
        heroAnimDt,
      );
      heroActor.actor.face?.setExpressionWeight?.(0);

      // Update REAL procedural enemy/opponent actor synced to combatSim (including telegraph pose!)
      if (combatSim && enemyActor && enemyActor.rootGroup.visible) {
        const eInterp = Math.max(0, Math.min(1, combatAccum / COMBAT_TICK_DT));
        const eRenderX = prevSimEnemyX + (combatSim.enemy.x - prevSimEnemyX) * eInterp;
        const eRenderZ = prevSimEnemyZ + (combatSim.enemy.z - prevSimEnemyZ) * eInterp;
        const eFloor = sampleFloor(eRenderX, eRenderZ);
        const eOnRoad = currentZone.kind === 'action' && Math.abs(eRenderX) <= 1.8;
        const eY = eOnRoad ? eFloor.height + 0.11 : eFloor.height;
        const eYaw = simEnemyYaw;
        enemyActor.rootGroup.position.set(eRenderX, eY, eRenderZ);
        enemyActor.rootGroup.rotation.y = eYaw;
        const eIntent = fighterToMotionIntent(
          combatSim.enemy,
          { x: heroPos.x, y: heroPos.y + 1.4, z: heroPos.z },
          eYaw,
          { isEnemy: true },
        );
        enemyActor.actor.update(heroAnimDt);
        evaluateResponsiveMotion(
          enemyActor.rig,
          enemyMotionCfg,
          eIntent,
          {
            floorHeight: eY,
            floorNormal: eFloor.normal,
            actorHeight: 1.82,
            worldPos: { x: combatSim.enemy.x, y: eY, z: combatSim.enemy.z },
          },
          PERSONALITY_PROFILES[enemyPersonality],
          enemyMotionState,
          heroAnimDt,
        );
      }

      if (lanternLight.visible) {
        lanternLight.position.set(heroPos.x, heroPos.y + 1.8, heroPos.z);
      }

      // Sync multiplayer remote actors
      if (netClient) {
        netClient.sendInput(travel.x, travel.z, input.attack, input.dodge, heroYaw);
        const remotes = netClient.getInterpolatedPlayers(nowMs);
        const seen = new Set<string>();
        for (const r of remotes) {
          seen.add(r.playerId);
          let actor = remoteActors.get(r.playerId);
          if (!actor) {
            actor = createProceduralActor(heroCharacter, currentZone.kind);
            remoteActors.set(r.playerId, actor);
            remoteGroup.add(actor.rootGroup);
          }
          actor.rootGroup.position.set(r.position.x, r.position.y, r.position.z);
          actor.rootGroup.rotation.y = r.yaw;
          actor.rootGroup.visible = r.zoneId === currentZone.id;
        }
        for (const [id, actor] of remoteActors.entries()) {
          if (!seen.has(id)) {
            remoteGroup.remove(actor.rootGroup);
            actor.dispose();
            remoteActors.delete(id);
          }
        }
      }

      // IMPORTANT: Do NOT clear pendingAttack/Shoot/Dodge here!
      // Clearing outside the combat fixed-tick loop silently drops 66%-86% of clicks at 60/144Hz.
    }

    // Camera update with critically damped spring + subtle combat hit/gun shake
    const shakeX = camShakeTimer > 0 && !reducedMotion ? (Math.sin(nowMs * 0.13) * camShakeIntensity) : 0;
    const shakeY = camShakeTimer > 0 && !reducedMotion ? (Math.cos(nowMs * 0.17) * camShakeIntensity * 0.7) : 0;
    if (camera.fov !== THIRD_PERSON_CONFIG.fov) {
      camera.fov = THIRD_PERSON_CONFIG.fov;
      camera.updateProjectionMatrix();
    }
    if (cameraMode === 'isometric') {
      camSpring = null;
      camera.position.set(
        heroPos.x + ISOMETRIC_CAMERA_OFFSET.x + shakeX,
        heroPos.y + ISOMETRIC_CAMERA_OFFSET.y + shakeY,
        heroPos.z + ISOMETRIC_CAMERA_OFFSET.z,
      );
      camera.lookAt(heroPos.x, heroPos.y + ISOMETRIC_TARGET_HEIGHT, heroPos.z);
    } else {
      const pose = computeThirdPersonCameraPose(heroPos, orbit);
      if (!camSpring) {
        camSpring = createCameraSpringState(pose.position, pose.lookAt);
      }
      const smoothed = stepCameraSpring(camSpring, pose.position, pose.lookAt, 0.08, dt);
      const camGround = sampleFloor(smoothed.position.x, smoothed.position.z).height + 0.35;
      camera.position.set(
        smoothed.position.x + shakeX,
        Math.max(camGround, smoothed.position.y + shakeY),
        smoothed.position.z,
      );
      camera.lookAt(smoothed.lookAt.x, smoothed.lookAt.y, smoothed.lookAt.z);
    }

    renderer.render(scene, camera);

    hudThrottleTimer += dt;
    const hudInterval = worldDamagePopups.length > 0 ? 0.05 : 0.1;
    if (hudThrottleTimer >= hudInterval) {
      hudThrottleTimer = 0;
      emitHud();
    }
  }

  // Event Listeners: drag-to-orbit, pointer lock (double-click or F), zoom, tab-close guard
  let isDraggingOrbit = false;
  let pointerLocked = false;
  let dragPointerId: number | null = null;
  let downX = 0;
  let downY = 0;
  let lastMoveX = 0;
  let lastMoveY = 0;
  let dragMoved = 0;

  const onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName ?? '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === 'Space') {
      if (raceState) {
        // Space acts as handbrake in racing mode
      } else if (!heroPhysics.isGrounded && airJumpsRemaining > 0) {
        // BloodRayne mid-air parkour double-jump front-flip!
        airJumpsRemaining -= 1;
        isFlippingJump = true;
        flipJumpTimer = 0;
        heroPhysics = { ...heroPhysics, vy: 10.6, coyoteTimer: 0 };
        sound.play('dodge');
        combatVfx.spawnImpactRing(new THREE.Vector3(heroPos.x, heroPos.y + 0.12, heroPos.z), 0x67e8f9);
      } else {
        heroPhysics = requestJump(heroPhysics);
      }
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      pendingDodge = true;
    } else if (e.code === 'KeyJ') {
      pendingAttack = true;
    } else if (e.code === 'KeyQ') {
      pendingShoot = true;
    } else if (e.code === 'KeyE') {
      handleInteract();
    } else if (e.code === 'KeyK') {
      pendingGuard = true;
    } else if (e.code === 'KeyL' || e.code === 'KeyC') {
      pendingCounter = true;
    } else if (e.code === 'KeyR') {
      handle.resetCurrentZone();
    } else if (e.code === 'Escape') {
      if (document.pointerLockElement === renderer.domElement) {
        return; // Browser naturally frees cursor without double-pausing
      }
      paused = !paused;
      emitHud();
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    keys.delete(e.code);
  };
  const onPointerDown = (e: PointerEvent): void => {
    sound.unlock();
    if (document.pointerLockElement !== renderer.domElement && !paused) {
      // Capture mouse on click inside game viewport; Esc frees cursor naturally
      renderer.domElement.requestPointerLock?.();
      emitHud();
      return;
    }
    if (pointerLocked && !paused) {
      if (e.button === 0) pendingAttack = true;
      else if (e.button === 2) pendingShoot = true;
      return;
    }
    isDraggingOrbit = true;
    dragPointerId = e.pointerId;
    downX = lastMoveX = e.clientX;
    downY = lastMoveY = e.clientY;
    dragMoved = 0;
    renderer.domElement.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent): void => {
    if (pointerLocked) {
      orbit = orbitThirdPersonState(
        orbit,
        -e.movementX * THIRD_PERSON_CONFIG.pointerYawSpeed,
        e.movementY * THIRD_PERSON_CONFIG.pointerPitchSpeed,
      );
      return;
    }
    if (!isDraggingOrbit || dragPointerId !== e.pointerId) return;
    const dx = e.clientX - lastMoveX;
    const dy = e.clientY - lastMoveY;
    lastMoveX = e.clientX;
    lastMoveY = e.clientY;
    dragMoved += Math.hypot(dx, dy);
    orbit = orbitThirdPersonState(
      orbit,
      -dx * THIRD_PERSON_CONFIG.pointerYawSpeed,
      dy * THIRD_PERSON_CONFIG.pointerPitchSpeed,
    );
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (dragPointerId !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (Math.max(moved, dragMoved) < 6 && !paused) {
      if (e.button === 0) pendingAttack = true;
      else if (e.button === 2) pendingShoot = true;
    }
    isDraggingOrbit = false;
    dragPointerId = null;
    if (renderer.domElement.hasPointerCapture?.(e.pointerId)) {
      renderer.domElement.releasePointerCapture(e.pointerId);
    }
  };
  const onPointerLockChange = (): void => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
    emitHud();
  };
  const onDoubleClick = (): void => {
    orbit = createThirdPersonOrbitState(heroYaw);
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    orbit = orbitThirdPersonState(orbit, 0, 0, e.deltaY * THIRD_PERSON_CONFIG.wheelZoomSpeed);
  };
  const onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };
  const onBeforeUnload = (e: BeforeUnloadEvent): void => {
    if (!paused && !disposed) {
      e.preventDefault();
      e.returnValue = '';
    }
  };
  const onResize = (): void => {
    const w = Math.max(1, host.clientWidth || 800);
    const h = Math.max(1, host.clientHeight || 600);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('beforeunload', onBeforeUnload);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('dblclick', onDoubleClick);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  renderer.domElement.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('resize', onResize);

  const handle: PlayerGameHandle = {
    setZone(zoneId: string): void {
      loadZone(zoneId);
    },
    setCameraMode(mode: PlaytestCameraMode): void {
      cameraMode = mode;
      emitHud();
    },
    setPersonality(id: PersonalityId): void {
      personality = id;
      emitHud();
    },
    setQuality(tier: QualityTier): void {
      quality = tier;
      renderer.setPixelRatio(tier === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      emitHud();
    },
    setPaused(nextPaused: boolean): void {
      paused = nextPaused;
      emitHud();
    },
    setMuted(muted: boolean): void {
      sound.setMuted(muted);
      emitHud();
    },
    setReducedMotion(reduced: boolean): void {
      reducedMotion = reduced;
      emitHud();
    },
    setTranslucentHero(enabled: boolean): void {
      translucentHero = enabled;
      if (currentZone?.kind !== 'circuit') {
        setActorOpacity(heroActor.rootGroup, enabled ? 0.55 : 1.0);
      }
      emitHud();
    },
    swapDuelOpponent(id: OpponentId): void {
      duelOpponentId = id;
      if (combatSim) {
        swapOpponent(combatSim, id);
        if (currentZone) spawnEnemyActor(id, currentZone.kind);
      }
      emitHud();
    },
    triggerAction(kind: PlayerActionKind): void {
      sound.unlock();
      if (kind === 'attack') pendingAttack = true;
      else if (kind === 'heavy') pendingHeavy = true;
      else if (kind === 'shoot') pendingShoot = true;
      else if (kind === 'dodge') pendingDodge = true;
      else if (kind === 'guard') pendingGuard = true;
      else if (kind === 'counter') pendingCounter = true;
      else if (kind === 'interact') handleInteract();
      else if (kind === 'reset') handle.resetCurrentZone();
      else if (kind === 'pause') {
        paused = !paused;
        emitHud();
      }
    },
    skipStory(): void {
      const res = applyRuleEvent(project, save, { type: 'skip_story' });
      save = res.save;
      lastNotification = res.notifications[0] ?? 'Story skipped.';
      emitSave();
      emitHud();
    },
    resetCurrentZone(): void {
      if (combatSim) resetCombatSim(combatSim);
      hasSimPrev = false;
      combatAccum = 0;
      if (raceState) raceState = resetRaceState(raceState);
      if (currentZone) {
        const spawn = currentZone.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
        heroPos = { ...spawn };
        save.position = { ...heroPos };
        camSpring = null;
      }
      emitSave();
      emitHud();
    },
    respawnRace(): void {
      if (raceState) {
        raceState = triggerSafeRespawn(raceState);
        heroPos = { x: raceState.x, y: 0, z: raceState.z };
        emitHud();
      }
    },
    joinMultiplayer(mode: RoomMode, inviteCode?: string): void {
      if (!netClient) return;
      netClient.connect();
      netClient.createRoom(mode, currentZone?.id ?? project.startZoneId);
      if (inviteCode) netClient.joinRoom(inviteCode, inviteCode);
      emitHud();
    },
    toggleReady(): void {
      ready = !ready;
      netClient?.setReady(ready);
      emitHud();
    },
    leaveMultiplayer(): void {
      ready = false;
      netClient?.disconnect();
      for (const actor of remoteActors.values()) {
        remoteGroup.remove(actor.rootGroup);
        actor.dispose();
      }
      remoteActors.clear();
      emitHud();
    },
    getHudSnapshot,
    getDiagnostics(): PlayerDiagnostics {
      const stats = chunkStreamer?.getStats();
      return {
        zoneId: currentZone?.id ?? save.zoneId,
        loadedChunks: stats?.loadedCount ?? 0,
        pendingChunks: stats?.pendingCount ?? 0,
        evictedChunks: stats?.evictedCount ?? 0,
        compiledChunks: stats?.compiledCount ?? 0,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        position: { ...heroPos },
        fpsEstimate: Math.round(fpsEstimate),
        disposed,
        netConnected: netClient?.getState().status === 'connected',
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', onResize);

      clearZoneObjects();
      combatVfx.dispose();
      heroActor.dispose();
      for (const actor of remoteActors.values()) {
        remoteGroup.remove(actor.rootGroup);
        actor.dispose();
      }
      remoteActors.clear();

      netClient?.disconnect();
      sound.dispose();
      scene.remove(lockRingMesh, tracerLine, muzzleMesh);
      lockRingGeo.dispose();
      lockRingMat.dispose();
      tracerGeo.dispose();
      tracerMat.dispose();
      muzzleGeo.dispose();
      muzzleMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement);
      }
    },
  };

  // Boot initial zone and start loop
  loadZone(save.zoneId);
  rafId = requestAnimationFrame(stepFrame);

  return handle;
}
