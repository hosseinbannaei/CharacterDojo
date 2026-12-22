import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CAMERA_PROFILES,
  ISOMETRIC_CAMERA_OFFSET,
  THIRD_PERSON_CONFIG,
  behindCharacterYaw,
  computeCameraMovementBasis,
  computeCameraRelativeTravel,
  computeSafeCameraDistance,
  computeThirdPersonCameraPose,
  createCameraSpringState,
  createThirdPersonOrbitState,
  normalizeAngle,
  orbitThirdPersonState,
  resolveThirdPersonCameraObstruction,
  stepCameraSpring,
} from './playtestCamera';

describe('playtestCamera', () => {
  it('places the default third-person camera behind the character facing direction', () => {
    const orbit = createThirdPersonOrbitState(0);
    const pose = computeThirdPersonCameraPose({ x: 0, y: 0, z: 0 }, orbit);

    const expectedOffset = THIRD_PERSON_CONFIG.shoulderOffset ?? 0;
    expect(orbit.yaw).toBeCloseTo(Math.PI, 6);
    expect(pose.position.x).toBeCloseTo(-expectedOffset, 5);
    expect(pose.position.z).toBeLessThan(-3);
    expect(pose.position.y).toBeGreaterThan(pose.lookAt.y);
    expect(pose.lookAt.x).toBeCloseTo(-expectedOffset, 6);
    expect(pose.lookAt.y).toBeCloseTo(THIRD_PERSON_CONFIG.targetHeight, 6);
    expect(pose.lookAt.z).toBeCloseTo(0, 6);
  });

  it('frames behind arbitrary character facing angles on reset or mode entry', () => {
    // Character facing +X (rotation.y = PI / 2) => behind is -X (yaw = -PI / 2)
    const orbitEast = createThirdPersonOrbitState(Math.PI / 2);
    const poseEast = computeThirdPersonCameraPose({ x: 2, y: 0, z: -1 }, orbitEast);
    const expectedOffset = THIRD_PERSON_CONFIG.shoulderOffset ?? 0;
    expect(poseEast.position.x).toBeLessThan(2);
    expect(poseEast.position.z).toBeCloseTo(-1 + expectedOffset, 5);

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

    // Foreground rock directly on the camera ray lifts pitch without crushing below minDistance (2.9)
    const midX = (pose.lookAt.x + pose.position.x) * 0.55;
    const midY = (pose.lookAt.y + pose.position.y) * 0.55;
    const midZ = (pose.lookAt.z + pose.position.z) * 0.55;
    const blocked = resolveThirdPersonCameraObstruction(pose, [{ x: midX, y: midY, z: midZ, radius: 0.5 }]);
    expect(blocked.obstructed).toBe(true);
    const resolvedDist = Math.hypot(
      blocked.position.x - pose.lookAt.x,
      blocked.position.y - pose.lookAt.y,
      blocked.position.z - pose.lookAt.z,
    );
    expect(resolvedDist).toBeGreaterThanOrEqual(THIRD_PERSON_CONFIG.minDistance);
    expect(blocked.position.y).toBeGreaterThan(pose.position.y);

    // Explicit minDistance override still pulls in closer if requested
    const crushed = resolveThirdPersonCameraObstruction(
      pose,
      [{ x: midX, y: midY, z: midZ, radius: 2.0 }],
      { minDistance: 1.2 },
    );
    expect(crushed.obstructed).toBe(true);
    const crushedDist = Math.hypot(
      crushed.position.x - pose.lookAt.x,
      crushed.position.y - pose.lookAt.y,
      crushed.position.z - pose.lookAt.z,
    );
    expect(crushedDist).toBeGreaterThanOrEqual(1.2 - 1e-6);
  });

  it('exposes BloodRayne 1 centered elevated chase defaults with free vertical look', () => {
    expect(THIRD_PERSON_CONFIG.fov).toBe(54);
    expect(THIRD_PERSON_CONFIG.defaultPitch).toBe(0.24);
    expect(THIRD_PERSON_CONFIG.minPitch).toBeLessThan(-0.5);
    expect(THIRD_PERSON_CONFIG.maxPitch).toBeGreaterThan(1.0);
    expect(THIRD_PERSON_CONFIG.targetHeight).toBe(1.62);
    expect(THIRD_PERSON_CONFIG.defaultDistance).toBe(5.0);
    expect(THIRD_PERSON_CONFIG.minDistance).toBe(2.6);
    expect(THIRD_PERSON_CONFIG.shoulderOffset).toBe(0);
    expect(CAMERA_PROFILES.exploration.distance).toBe(4.4);
    expect(computeSafeCameraDistance(1.82, 54, 1.28)).toBeGreaterThan(2.2);

    // Tilting upward (negative pitch) tilts lookAt above target while keeping camera safely above ground
    const lookingUp = computeThirdPersonCameraPose(
      { x: 0, y: 0, z: 0 },
      { yaw: Math.PI, pitch: THIRD_PERSON_CONFIG.minPitch, distance: 5.0 },
    );
    expect(lookingUp.position.y).toBeGreaterThanOrEqual(0.55);
    expect(lookingUp.lookAt.y).toBeGreaterThan(lookingUp.position.y);
  });

  it('shifts camera and lookAt to camera-right with positive shoulderOffset and stays backward compatible when omitted', () => {
    const orbit = createThirdPersonOrbitState(0); // yaw = PI, screenRight = (-1, 0)
    const basis = computeCameraMovementBasis('third-person', orbit.yaw);
    const centered = computeThirdPersonCameraPose(
      { x: 0, y: 0, z: 0 },
      orbit,
      { ...THIRD_PERSON_CONFIG, shoulderOffset: undefined },
    );
    const shifted = computeThirdPersonCameraPose(
      { x: 0, y: 0, z: 0 },
      orbit,
      { ...THIRD_PERSON_CONFIG, shoulderOffset: 0.6 },
    );

    expect(centered.lookAt.x).toBeCloseTo(0, 5);
    expect(centered.position.x).toBeCloseTo(0, 5);
    expect(shifted.lookAt.x - centered.lookAt.x).toBeCloseTo(basis.screenRight.x * 0.6, 5);
    expect(shifted.lookAt.z - centered.lookAt.z).toBeCloseTo(basis.screenRight.z * 0.6, 5);
    expect(shifted.position.x - centered.position.x).toBeCloseTo(basis.screenRight.x * 0.6, 5);
    expect(shifted.position.z - centered.position.z).toBeCloseTo(basis.screenRight.z * 0.6, 5);
  });

  it('stepCameraSpring converges smoothly without overshoot or NaN at dt=0 and dt=0.1', () => {
    const startPos = { x: 0, y: 2, z: -4 };
    const startLook = { x: 0, y: 1.3, z: 0 };
    const targetPos = { x: 3, y: 2.5, z: -2 };
    const targetLook = { x: 3, y: 1.3, z: 2 };
    const state = createCameraSpringState(startPos, startLook);

    const zeroStep = stepCameraSpring(state, targetPos, targetLook, 0.12, 0);
    expect(zeroStep.position).toEqual(startPos);
    expect(zeroStep.lookAt).toEqual(startLook);

    let prevX = zeroStep.position.x;
    for (let i = 0; i < 20; i++) {
      const next = stepCameraSpring(state, targetPos, targetLook, 0.12, 0.1);
      expect(Number.isFinite(next.position.x)).toBe(true);
      expect(Number.isFinite(next.lookAt.z)).toBe(true);
      expect(next.position.x).toBeGreaterThanOrEqual(prevX);
      expect(next.position.x).toBeLessThanOrEqual(targetPos.x + 1e-6);
      prevX = next.position.x;
    }

    expect(state.position.x).toBeCloseTo(targetPos.x, 3);
    expect(state.position.y).toBeCloseTo(targetPos.y, 3);
    expect(state.position.z).toBeCloseTo(targetPos.z, 3);
    expect(state.lookAt.x).toBeCloseTo(targetLook.x, 3);
    expect(state.lookAt.z).toBeCloseTo(targetLook.z, 3);
  });

  it('keeps a 1.82m actor head-to-feet inside NDC [-0.92, 0.92] across a 180deg turn', () => {
    const camera = new THREE.PerspectiveCamera(
      THIRD_PERSON_CONFIG.fov,
      16 / 9,
      THIRD_PERSON_CONFIG.near,
      THIRD_PERSON_CONFIG.far,
    );
    const baseOrbit = createThirdPersonOrbitState(0);
    const feet = new THREE.Vector3(0, 0, 0);
    const head = new THREE.Vector3(0, 1.82, 0);

    for (let step = 0; step <= 8; step++) {
      const yawDelta = (step / 8) * Math.PI;
      const orbit = orbitThirdPersonState(baseOrbit, yawDelta, 0, 0);
      const pose = computeThirdPersonCameraPose({ x: 0, y: 0, z: 0 }, orbit);
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
      camera.updateMatrixWorld(true);

      const ndcFeet = feet.clone().project(camera);
      const ndcHead = head.clone().project(camera);

      expect(ndcFeet.y).toBeGreaterThanOrEqual(-0.92);
      expect(ndcFeet.y).toBeLessThanOrEqual(0.92);
      expect(ndcHead.y).toBeGreaterThanOrEqual(-0.92);
      expect(ndcHead.y).toBeLessThanOrEqual(0.92);
    }
  });
});
