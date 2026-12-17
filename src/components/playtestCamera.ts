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
}

export const ISOMETRIC_CAMERA_OFFSET: Readonly<Vec3Like> = { x: 6, y: 7, z: 7 };
export const ISOMETRIC_VIEW_HEIGHT = 4.5;
export const ISOMETRIC_TARGET_HEIGHT = 0.95;

export const THIRD_PERSON_CONFIG: Readonly<ThirdPersonCameraConfig> = {
  fov: 42,
  near: 0.1,
  far: 80,
  defaultPitch: 0.28,
  minPitch: 0.06,
  maxPitch: 1.05,
  defaultDistance: 3.9,
  minDistance: 2.5,
  maxDistance: 6.0,
  targetHeight: 0.95,
  pointerYawSpeed: 0.0065,
  pointerPitchSpeed: 0.005,
  wheelZoomSpeed: 0.0025,
  gamepadOrbitSpeed: 1.9,
};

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
  const lookAt: Vec3Like = {
    x: target.x,
    y: target.y + config.targetHeight,
    z: target.z,
  };
  const horizontalDistance = orbit.distance * Math.cos(orbit.pitch);
  const verticalOffset = orbit.distance * Math.sin(orbit.pitch);
  const position: Vec3Like = {
    x: lookAt.x + Math.sin(orbit.yaw) * horizontalDistance,
    y: lookAt.y + verticalOffset,
    z: lookAt.z + Math.cos(orbit.yaw) * horizontalDistance,
  };
  return { position, lookAt };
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
 * Pulls a third-person camera forward along its lookAt->position ray whenever
 * a foreground obstacle sphere intersects the camera line of sight.
 */
export function resolveThirdPersonCameraObstruction(
  pose: { position: Readonly<Vec3Like>; lookAt: Readonly<Vec3Like> },
  obstacles: ReadonlyArray<CameraObstacleSphere>,
  options: { clearance?: number; minDistance?: number } = {},
): { position: Vec3Like; lookAt: Vec3Like; obstructed: boolean } {
  const clearance = options.clearance ?? 0.32;
  const minDistance = options.minDistance ?? 1.2;
  const dx = pose.position.x - pose.lookAt.x;
  const dy = pose.position.y - pose.lookAt.y;
  const dz = pose.position.z - pose.lookAt.z;
  const fullDist = Math.hypot(dx, dy, dz);
  if (fullDist <= 1e-5 || obstacles.length === 0) {
    return { position: { ...pose.position }, lookAt: { ...pose.lookAt }, obstructed: false };
  }

  const dirX = dx / fullDist;
  const dirY = dy / fullDist;
  const dirZ = dz / fullDist;

  let clampedDist = fullDist;
  let obstructed = false;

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
    // Ignore obstacles wholly behind lookAt or beyond the camera position
    if (tExit <= 0 || tEnter >= fullDist) continue;

    const safeDist = Math.max(minDistance, tEnter);
    if (safeDist < clampedDist) {
      clampedDist = safeDist;
      obstructed = true;
    }
  }

  if (!obstructed) {
    return { position: { ...pose.position }, lookAt: { ...pose.lookAt }, obstructed: false };
  }

  return {
    position: {
      x: pose.lookAt.x + dirX * clampedDist,
      y: pose.lookAt.y + dirY * clampedDist,
      z: pose.lookAt.z + dirZ * clampedDist,
    },
    lookAt: { ...pose.lookAt },
    obstructed: true,
  };
}
