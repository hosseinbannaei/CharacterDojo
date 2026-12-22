export type PlaytestCameraMode = 'isometric' | 'third-person';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface HorizontalVec2 {
  x: number;
  z: number;
}

export interface CameraObstacleSphere {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface ThirdPersonOrbitState {
  yaw: number;
  pitch: number;
  distance: number;
}

export interface ThirdPersonCameraConfig {
  fov: number;
  near: number;
  far: number;
  defaultPitch: number;
  minPitch: number;
  maxPitch: number;
  defaultDistance: number;
  minDistance: number;
  maxDistance: number;
  targetHeight: number;
  pointerYawSpeed: number;
  pointerPitchSpeed: number;
  wheelZoomSpeed: number;
  gamepadOrbitSpeed: number;
  shoulderOffset?: number;
}

export const ISOMETRIC_CAMERA_OFFSET: Readonly<Vec3Like> = { x: 6, y: 7, z: 7 };
export const ISOMETRIC_VIEW_HEIGHT = 4.5;
export const ISOMETRIC_TARGET_HEIGHT = 0.95;

export const THIRD_PERSON_CONFIG: Readonly<ThirdPersonCameraConfig> = {
  fov: 54,
  near: 0.1,
  far: 80,
  defaultPitch: 0.24,
  minPitch: -0.78,
  maxPitch: 1.15,
  defaultDistance: 5.0,
  minDistance: 2.6,
  maxDistance: 7.5,
  targetHeight: 1.62,
  pointerYawSpeed: 0.0065,
  pointerPitchSpeed: 0.005,
  wheelZoomSpeed: 0.0025,
  gamepadOrbitSpeed: 1.9,
  shoulderOffset: 0,
};

export interface CameraProfile {
  id: 'exploration' | 'combat' | 'close';
  fov: number;
  distance: number;
  pitch: number;
  targetHeight: number;
}

export const CAMERA_PROFILES: Record<CameraProfile['id'], Readonly<CameraProfile>> = {
  exploration: {
    id: 'exploration',
    fov: 46,
    distance: 4.4,
    pitch: 0.28,
    targetHeight: 0.95,
  },
  combat: {
    id: 'combat',
    fov: 48,
    distance: 4.9,
    pitch: 0.34,
    targetHeight: 0.98,
  },
  close: {
    id: 'close',
    fov: 44,
    distance: 3.1,
    pitch: 0.2,
    targetHeight: 1.15,
  },
};

/**
 * Computes a safe camera distance that frames an actor of `actorHeight` inside
 * a vertical field of view `fovDeg` with the given safety `margin`.
 */
export function computeSafeCameraDistance(
  actorHeight: number,
  fovDeg: number,
  margin = 1.28,
): number {
  const halfFovRad = (fovDeg * Math.PI) / 360;
  return (actorHeight * 0.5 * margin) / Math.max(1e-4, Math.tan(halfFovRad));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Wraps an angle in radians to (-PI, PI]. */
export function normalizeAngle(angle: number): number {
  let wrapped = (angle + Math.PI) % (Math.PI * 2);
  if (wrapped <= 0) wrapped += Math.PI * 2;
  return wrapped - Math.PI;
}

/**
 * Returns the third-person camera yaw placed directly behind a character facing `characterRotationY`.
 * In Three.js rig coordinates, rotation.y = 0 faces +Z, so behind is -Z (yaw = PI).
 */
export function behindCharacterYaw(characterRotationY: number): number {
  return normalizeAngle(characterRotationY + Math.PI);
}

export function createThirdPersonOrbitState(
  characterRotationY = 0,
  config: Readonly<ThirdPersonCameraConfig> = THIRD_PERSON_CONFIG,
): ThirdPersonOrbitState {
  return {
    yaw: behindCharacterYaw(characterRotationY),
    pitch: config.defaultPitch,
    distance: config.defaultDistance,
  };
}

export function orbitThirdPersonState(
  state: Readonly<ThirdPersonOrbitState>,
  deltaYaw: number,
  deltaPitch: number,
  deltaDistance = 0,
  config: Readonly<ThirdPersonCameraConfig> = THIRD_PERSON_CONFIG,
): ThirdPersonOrbitState {
  return {
    yaw: normalizeAngle(state.yaw + deltaYaw),
    pitch: clamp(state.pitch + deltaPitch, config.minPitch, config.maxPitch),
    distance: clamp(state.distance + deltaDistance, config.minDistance, config.maxDistance),
  };
}

export function computeThirdPersonCameraPose(
  target: Readonly<Vec3Like>,
  orbit: Readonly<ThirdPersonOrbitState>,
  config: Readonly<ThirdPersonCameraConfig> = THIRD_PERSON_CONFIG,
): { position: Vec3Like; lookAt: Vec3Like } {
  const shoulderOffset = config.shoulderOffset ?? 0;
  const rightX = Math.cos(orbit.yaw) * shoulderOffset;
  const rightZ = -Math.sin(orbit.yaw) * shoulderOffset;
  const lookAt: Vec3Like = {
    x: target.x + rightX,
    y: target.y + config.targetHeight,
    z: target.z + rightZ,
  };
  const horizontalDistance = orbit.distance * Math.cos(orbit.pitch);
  const verticalOffset = orbit.distance * Math.sin(orbit.pitch);
  const minCamY = target.y + 0.55;
  const rawCamY = lookAt.y + verticalOffset;
  const position: Vec3Like = {
    x: lookAt.x + Math.sin(orbit.yaw) * horizontalDistance,
    y: Math.max(minCamY, rawCamY),
    z: lookAt.z + Math.cos(orbit.yaw) * horizontalDistance,
  };
  // When looking steeply upward (pitch < 0) and clamped above ground, tilt lookAt upward freely
  if (rawCamY < minCamY) {
    lookAt.y += minCamY - rawCamY;
  }
  return { position, lookAt };
}

export interface CameraSpringState {
  position: Vec3Like;
  positionVelocity: Vec3Like;
  lookAt: Vec3Like;
  lookAtVelocity: Vec3Like;
}

export function createCameraSpringState(
  pos: Readonly<Vec3Like>,
  lookAt: Readonly<Vec3Like>,
): CameraSpringState {
  return {
    position: { ...pos },
    positionVelocity: { x: 0, y: 0, z: 0 },
    lookAt: { ...lookAt },
    lookAtVelocity: { x: 0, y: 0, z: 0 },
  };
}

function smoothDampAxis(
  current: number,
  target: number,
  velocity: number,
  smoothTime: number,
  dt: number,
): { value: number; velocity: number } {
  const safeSmooth = Math.max(1e-4, smoothTime);
  const omega = 2 / safeSmooth;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dt;
  const newVelocity = (velocity - omega * temp) * exp;
  const output = target + (change + temp) * exp;
  return { value: output, velocity: newVelocity };
}

/**
 * Advances a critically damped spring camera state (Simon Green / Game Programming Gems 4)
 * toward `targetPos` and `targetLookAt`, returning smoothed `{ position, lookAt }`.
 */
export function stepCameraSpring(
  state: CameraSpringState,
  targetPos: Readonly<Vec3Like>,
  targetLookAt: Readonly<Vec3Like>,
  smoothTime: number,
  dt: number,
): { position: Vec3Like; lookAt: Vec3Like } {
  if (!Number.isFinite(dt) || dt <= 0) {
    return { position: { ...state.position }, lookAt: { ...state.lookAt } };
  }

  const px = smoothDampAxis(state.position.x, targetPos.x, state.positionVelocity.x, smoothTime, dt);
  const py = smoothDampAxis(state.position.y, targetPos.y, state.positionVelocity.y, smoothTime, dt);
  const pz = smoothDampAxis(state.position.z, targetPos.z, state.positionVelocity.z, smoothTime, dt);

  state.position.x = px.value;
  state.position.y = py.value;
  state.position.z = pz.value;
  state.positionVelocity.x = px.velocity;
  state.positionVelocity.y = py.velocity;
  state.positionVelocity.z = pz.velocity;

  const lx = smoothDampAxis(state.lookAt.x, targetLookAt.x, state.lookAtVelocity.x, smoothTime, dt);
  const ly = smoothDampAxis(state.lookAt.y, targetLookAt.y, state.lookAtVelocity.y, smoothTime, dt);
  const lz = smoothDampAxis(state.lookAt.z, targetLookAt.z, state.lookAtVelocity.z, smoothTime, dt);

  state.lookAt.x = lx.value;
  state.lookAt.y = ly.value;
  state.lookAt.z = lz.value;
  state.lookAtVelocity.x = lx.velocity;
  state.lookAtVelocity.y = ly.velocity;
  state.lookAtVelocity.z = lz.velocity;

  return {
    position: { ...state.position },
    lookAt: { ...state.lookAt },
  };
}

/**
 * Returns orthogonal unit horizontal vectors (screenRight, screenBack) for camera-relative movement.
 * `screenBack` points from the target toward the camera; `screenRight` points to the camera's right.
 */
export function computeCameraMovementBasis(
  mode: PlaytestCameraMode,
  thirdPersonYaw: number,
): { screenRight: HorizontalVec2; screenBack: HorizontalVec2 } {
  if (mode === 'isometric') {
    const length = Math.hypot(ISOMETRIC_CAMERA_OFFSET.x, ISOMETRIC_CAMERA_OFFSET.z) || 1;
    const bx = ISOMETRIC_CAMERA_OFFSET.x / length;
    const bz = ISOMETRIC_CAMERA_OFFSET.z / length;
    return {
      screenRight: { x: bz, z: -bx },
      screenBack: { x: bx, z: bz },
    };
  }
  const sinYaw = Math.sin(thirdPersonYaw);
  const cosYaw = Math.cos(thirdPersonYaw);
  return {
    screenRight: { x: cosYaw, z: -sinYaw },
    screenBack: { x: sinYaw, z: cosYaw },
  };
}

export function computeCameraRelativeTravel(
  input: { right: number; back: number },
  basis: { screenRight: HorizontalVec2; screenBack: HorizontalVec2 },
): HorizontalVec2 {
  const x = basis.screenRight.x * input.right + basis.screenBack.x * input.back;
  const z = basis.screenRight.z * input.right + basis.screenBack.z * input.back;
  const length = Math.hypot(x, z);
  if (length <= 1) return { x, z };
  return { x: x / length, z: z / length };
}

/**
 * Lifts camera pitch over low foreground obstacles when possible, or pulls the
 * camera forward along its lookAt->position ray without crushing below
 * `minDistance` (defaults to `THIRD_PERSON_CONFIG.minDistance`) unless explicitly overridden.
 */
export function resolveThirdPersonCameraObstruction(
  pose: { position: Readonly<Vec3Like>; lookAt: Readonly<Vec3Like> },
  obstacles: ReadonlyArray<CameraObstacleSphere>,
  options: { clearance?: number; minDistance?: number } = {},
): { position: Vec3Like; lookAt: Vec3Like; obstructed: boolean } {
  const clearance = options.clearance ?? 0.32;
  const minDistance = options.minDistance ?? THIRD_PERSON_CONFIG.minDistance;
  const dx = pose.position.x - pose.lookAt.x;
  const dy = pose.position.y - pose.lookAt.y;
  const dz = pose.position.z - pose.lookAt.z;
  const fullDist = Math.hypot(dx, dy, dz);
  if (fullDist <= 1e-5 || obstacles.length === 0) {
    return { position: { ...pose.position }, lookAt: { ...pose.lookAt }, obstructed: false };
  }

  const findHit = (candX: number, candY: number, candZ: number) => {
    const cdx = candX - pose.lookAt.x;
    const cdy = candY - pose.lookAt.y;
    const cdz = candZ - pose.lookAt.z;
    const dist = Math.hypot(cdx, cdy, cdz);
    if (dist <= 1e-5) return { hit: false, clampedDist: dist };
    const dirX = cdx / dist;
    const dirY = cdy / dist;
    const dirZ = cdz / dist;
    let clamped = dist;
    let hit = false;
    for (const obs of obstacles) {
      const ocX = pose.lookAt.x - obs.x;
      const ocY = pose.lookAt.y - obs.y;
      const ocZ = pose.lookAt.z - obs.z;
      const expandedR = obs.radius + clearance;
      const b = ocX * dirX + ocY * dirY + ocZ * dirZ;
      const c = ocX * ocX + ocY * ocY + ocZ * ocZ - expandedR * expandedR;
      const disc = b * b - c;
      if (disc < 0) continue;
      const sqrtDisc = Math.sqrt(disc);
      const tEnter = -b - sqrtDisc;
      const tExit = -b + sqrtDisc;
      if (tExit <= 0 || tEnter >= dist) continue;
      const safeDist = Math.max(minDistance, tEnter);
      if (safeDist < clamped) {
        clamped = safeDist;
        hit = true;
      }
    }
    return { hit, clampedDist: clamped, dirX, dirY, dirZ };
  };

  const initial = findHit(pose.position.x, pose.position.y, pose.position.z);
  if (!initial.hit) {
    return { position: { ...pose.position }, lookAt: { ...pose.lookAt }, obstructed: false };
  }

  // Try lifting pitch over low foreground obstacles while preserving full distance
  const basePitch = Math.asin(clamp(dy / fullDist, -1, 1));
  const yaw = Math.atan2(dx, dz);
  for (const lift of [0.18, 0.35, 0.55, 0.78]) {
    const liftedPitch = clamp(basePitch + lift, THIRD_PERSON_CONFIG.minPitch, THIRD_PERSON_CONFIG.maxPitch);
    if (liftedPitch <= basePitch + 1e-3) continue;
    const hDist = fullDist * Math.cos(liftedPitch);
    const candX = pose.lookAt.x + Math.sin(yaw) * hDist;
    const candY = pose.lookAt.y + fullDist * Math.sin(liftedPitch);
    const candZ = pose.lookAt.z + Math.cos(yaw) * hDist;
    if (!findHit(candX, candY, candZ).hit) {
      return {
        position: { x: candX, y: candY, z: candZ },
        lookAt: { ...pose.lookAt },
        obstructed: true,
      };
    }
  }

  const finalDist = Math.max(minDistance, initial.clampedDist);
  return {
    position: {
      x: pose.lookAt.x + (initial.dirX ?? dx / fullDist) * finalDist,
      y: pose.lookAt.y + (initial.dirY ?? dy / fullDist) * finalDist,
      z: pose.lookAt.z + (initial.dirZ ?? dz / fullDist) * finalDist,
    },
    lookAt: { ...pose.lookAt },
    obstructed: true,
  };
}
