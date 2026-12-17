import { describe, expect, it } from 'vitest';
import {
  ISOMETRIC_CAMERA_OFFSET,
  THIRD_PERSON_CONFIG,
  behindCharacterYaw,
  computeCameraMovementBasis,
  computeCameraRelativeTravel,
  computeThirdPersonCameraPose,
  createThirdPersonOrbitState,
  normalizeAngle,
  orbitThirdPersonState,
  resolveThirdPersonCameraObstruction,
} from './playtestCamera';

describe('playtestCamera', () => {
  it('places the default third-person camera behind the character facing direction', () => {
    const orbit = createThirdPersonOrbitState(0);
    const pose = computeThirdPersonCameraPose({ x: 0, y: 0, z: 0 }, orbit);

    expect(orbit.yaw).toBeCloseTo(Math.PI, 6);
    expect(pose.position.x).toBeCloseTo(0, 5);
    expect(pose.position.z).toBeLessThan(-3);
    expect(pose.position.y).toBeGreaterThan(pose.lookAt.y);
    expect(pose.lookAt).toEqual({ x: 0, y: THIRD_PERSON_CONFIG.targetHeight, z: 0 });
  });

  it('frames behind arbitrary character facing angles on reset or mode entry', () => {
    // Character facing +X (rotation.y = PI / 2) => behind is -X (yaw = -PI / 2)
    const orbitEast = createThirdPersonOrbitState(Math.PI / 2);
    const poseEast = computeThirdPersonCameraPose({ x: 2, y: 0, z: -1 }, orbitEast);
    expect(poseEast.position.x).toBeLessThan(2);
    expect(poseEast.position.z).toBeCloseTo(-1, 5);

    // Character facing -Z (rotation.y = PI) => behind is +Z (yaw = 0)
    expect(behindCharacterYaw(Math.PI)).toBeCloseTo(0, 6);
  });

  it('frames a full adult human with headroom above hair and room below feet', () => {
    const orbit = createThirdPersonOrbitState(0);
    const pose = computeThirdPersonCameraPose({ x: 0, y: 0, z: 0 }, orbit);
    const halfVerticalSpan = orbit.distance * Math.tan((THIRD_PERSON_CONFIG.fov * Math.PI) / 360);
    const visibleTop = pose.lookAt.y + halfVerticalSpan;
    const visibleBottom = pose.lookAt.y - halfVerticalSpan;

    // Regular Human stands from y ≈ 0.06 (feet on disk) to y ≈ 1.75 (hair crown).
    expect(visibleTop).toBeGreaterThan(2.0);
    expect(visibleBottom).toBeLessThan(-0.2);
  });

  it('clamps pitch and distance while wrapping yaw smoothly during orbit', () => {
    const initial = createThirdPersonOrbitState(0);
    const orbited = orbitThirdPersonState(initial, Math.PI * 1.5, 5, 100);

    expect(orbited.yaw).toBeGreaterThan(-Math.PI);
    expect(orbited.yaw).toBeLessThanOrEqual(Math.PI);
    expect(orbited.pitch).toBe(THIRD_PERSON_CONFIG.maxPitch);
    expect(orbited.distance).toBe(THIRD_PERSON_CONFIG.maxDistance);

    const lowClose = orbitThirdPersonState(initial, 0, -5, -100);
    expect(lowClose.pitch).toBe(THIRD_PERSON_CONFIG.minPitch);
    expect(lowClose.distance).toBe(THIRD_PERSON_CONFIG.minDistance);

    const lowFarPose = computeThirdPersonCameraPose(
      { x: 0, y: 0, z: 0 },
      { yaw: Math.PI, pitch: THIRD_PERSON_CONFIG.minPitch, distance: THIRD_PERSON_CONFIG.maxDistance },
    );
    expect(lowFarPose.position.y).toBeGreaterThan(0.5);
  });

  it('preserves the existing isometric movement basis', () => {
    const basis = computeCameraMovementBasis('isometric', 0);
    const expectedLen = Math.hypot(ISOMETRIC_CAMERA_OFFSET.x, ISOMETRIC_CAMERA_OFFSET.z);

    expect(basis.screenBack.x).toBeCloseTo(ISOMETRIC_CAMERA_OFFSET.x / expectedLen, 6);
    expect(basis.screenBack.z).toBeCloseTo(ISOMETRIC_CAMERA_OFFSET.z / expectedLen, 6);
    expect(basis.screenRight.x).toBeCloseTo(ISOMETRIC_CAMERA_OFFSET.z / expectedLen, 6);
    expect(basis.screenRight.z).toBeCloseTo(-ISOMETRIC_CAMERA_OFFSET.x / expectedLen, 6);

    const dot = basis.screenRight.x * basis.screenBack.x + basis.screenRight.z * basis.screenBack.z;
    expect(dot).toBeCloseTo(0, 6);
  });

  it('computes camera-relative third-person movement independent of character facing', () => {
    // Camera at -Z (yaw = PI) looking along +Z: forward = +Z, screenRight = -X.
    const basis = computeCameraMovementBasis('third-person', Math.PI);

    const forward = computeCameraRelativeTravel({ right: 0, back: -1 }, basis);
    expect(forward.x).toBeCloseTo(0, 6);
    expect(forward.z).toBeCloseTo(1, 6);

    const back = computeCameraRelativeTravel({ right: 0, back: 1 }, basis);
    expect(back.x).toBeCloseTo(0, 6);
    expect(back.z).toBeCloseTo(-1, 6);

    const right = computeCameraRelativeTravel({ right: 1, back: 0 }, basis);
    expect(right.x).toBeCloseTo(-1, 6);
    expect(right.z).toBeCloseTo(0, 6);

    const diagonal = computeCameraRelativeTravel({ right: 1, back: -1 }, basis);
    expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(1, 6);

    // Orbit 90 deg so camera sits at +X looking toward -X: forward becomes -X, screenRight becomes -Z.
    const orbitedBasis = computeCameraMovementBasis('third-person', Math.PI / 2);
    const orbitedForward = computeCameraRelativeTravel({ right: 0, back: -1 }, orbitedBasis);
    expect(orbitedForward.x).toBeCloseTo(-1, 6);
    expect(orbitedForward.z).toBeCloseTo(0, 6);
  });

  it('normalizes arbitrary angles to (-PI, PI]', () => {
    expect(normalizeAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 6);
    expect(normalizeAngle(-Math.PI)).toBeCloseTo(Math.PI, 6);
    expect(normalizeAngle(0)).toBeCloseTo(0, 6);
  });

  it('pulls the third-person camera clear of foreground obstacles while leaving clear sightlines untouched', () => {
    const orbit = createThirdPersonOrbitState(0);
    const pose = computeThirdPersonCameraPose({ x: 0, y: 0, z: 0 }, orbit);

    // Clear sightline (obstacle off to the side) stays unchanged
    const clear = resolveThirdPersonCameraObstruction(pose, [{ x: 3.0, y: 0.8, z: -2.0, radius: 0.6 }]);
    expect(clear.obstructed).toBe(false);
    expect(clear.position.x).toBeCloseTo(pose.position.x, 5);
    expect(clear.position.z).toBeCloseTo(pose.position.z, 5);

    // Foreground rock directly on the camera ray pulls the camera in front of it
    const midX = (pose.lookAt.x + pose.position.x) * 0.55;
    const midY = (pose.lookAt.y + pose.position.y) * 0.55;
    const midZ = (pose.lookAt.z + pose.position.z) * 0.55;
    const blocked = resolveThirdPersonCameraObstruction(pose, [{ x: midX, y: midY, z: midZ, radius: 0.5 }]);
    expect(blocked.obstructed).toBe(true);
    const origDist = Math.hypot(
      pose.position.x - pose.lookAt.x,
      pose.position.y - pose.lookAt.y,
      pose.position.z - pose.lookAt.z,
    );
    const resolvedDist = Math.hypot(
      blocked.position.x - pose.lookAt.x,
      blocked.position.y - pose.lookAt.y,
      blocked.position.z - pose.lookAt.z,
    );
    expect(resolvedDist).toBeLessThan(origDist - 0.8);
    expect(resolvedDist).toBeGreaterThanOrEqual(1.2);
  });
});
