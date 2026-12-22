import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RACE_COURSE,
  DEFAULT_VEHICLE_TUNE,
  buildCourseGates,
  createRaceState,
  nearestPointOnSpline,
  resetRaceState,
  sampleCourseSpline,
  stepRaceState,
  triggerSafeRespawn,
} from '../raceSim';

describe('raceSim', () => {
  it('closes the Catmull-Rom spline smoothly at t=0 and t=1', () => {
    expect(DEFAULT_RACE_COURSE.waypoints.length).toBeGreaterThanOrEqual(8);
    const start = sampleCourseSpline(DEFAULT_RACE_COURSE.waypoints, 0);
    const end = sampleCourseSpline(DEFAULT_RACE_COURSE.waypoints, 1);

    expect(end.x).toBeCloseTo(start.x, 6);
    expect(end.z).toBeCloseTo(start.z, 6);
    expect(end.tx).toBeCloseTo(start.tx, 6);
    expect(end.tz).toBeCloseTo(start.tz, 6);
    expect(Math.hypot(start.tx, start.tz)).toBeCloseTo(1, 6);

    const gates = buildCourseGates(DEFAULT_RACE_COURSE);
    expect(gates.length).toBeGreaterThanOrEqual(6);
  });

  it('rejects skipped checkpoint gates', () => {
    let state = createRaceState(DEFAULT_RACE_COURSE, DEFAULT_VEHICLE_TUNE);
    const skippedGate = state.gates[2];

    // Teleport right before gate 2 and drive across it without passing gate 1.
    state = {
      ...state,
      x: skippedGate.x - skippedGate.tx * 1.5,
      z: skippedGate.z - skippedGate.tz * 1.5,
      heading: Math.atan2(skippedGate.tz, skippedGate.tx),
      vx: skippedGate.tx * 25,
      vz: skippedGate.tz * 25,
    };

    const next = stepRaceState(state, { throttle: 1, steer: 0 }, 0.1);
    expect(next.nextGateIndex).toBe(1);
    expect(next.lastPassedGateIndex).toBe(0);
    expect(next.gatesPassed).toBe(0);
  });

  it('completes a full lap, records bestLapMs, and finishes after configured laps', () => {
    const oneLapCourse = { ...DEFAULT_RACE_COURSE, laps: 1 };
    let state = createRaceState(oneLapCourse);
    const totalGates = state.gates.length;

    for (let step = 1; step <= totalGates; step++) {
      const targetIndex = step % totalGates;
      const gate = state.gates[targetIndex];
      state = {
        ...state,
        x: gate.x - gate.tx * 0.5,
        z: gate.z - gate.tz * 0.5,
        heading: Math.atan2(gate.tz, gate.tx),
        vx: gate.tx * 30,
        vz: gate.tz * 30,
      };
      state = stepRaceState(state, { throttle: 1, steer: 0 }, 0.05);
    }

    expect(state.finished).toBe(true);
    expect(state.gatesPassed).toBe(totalGates);
    expect(state.bestLapMs).not.toBeNull();
    expect(state.bestLapMs!).toBeGreaterThan(0);
    expect(state.lastLapMs).toBe(state.bestLapMs);
  });

  it('auto-respawns when vehicle drifts past maxOffRouteDistance', () => {
    let state = createRaceState(DEFAULT_RACE_COURSE);
    const gate = state.gates[1];
    state = {
      ...state,
      lastPassedGateIndex: 1,
      nextGateIndex: 2,
      x: gate.x + 500,
      z: gate.z + 500,
      vx: 10,
      vz: 10,
    };

    const next = stepRaceState(state, { throttle: 0.5, steer: 0 }, 0.05);
    expect(next.respawnCount).toBe(1);
    expect(next.offRoute).toBe(false);
    expect(next.x).toBeCloseTo(gate.x, 5);
    expect(next.z).toBeCloseTo(gate.z, 5);
    expect(next.speed).toBe(0);
    expect(nearestPointOnSpline(DEFAULT_RACE_COURSE.waypoints, next.x, next.z).distance).toBeLessThan(1);
  });

  it('supports manual respawn aligned to the last passed gate tangent', () => {
    let state = createRaceState(DEFAULT_RACE_COURSE);
    const gate = state.gates[3];
    state = {
      ...state,
      lastPassedGateIndex: 3,
      x: gate.x + 8,
      z: gate.z - 6,
      vx: 20,
      vz: -5,
    };

    const respawned = triggerSafeRespawn(state);
    expect(respawned.respawnCount).toBe(1);
    expect(respawned.x).toBeCloseTo(gate.x, 5);
    expect(respawned.z).toBeCloseTo(gate.z, 5);
    expect(respawned.heading).toBeCloseTo(Math.atan2(gate.tz, gate.tx), 5);
    expect(respawned.speed).toBe(0);
  });

  it('resets race state while preserving bestLapMs', () => {
    const state = {
      ...createRaceState(DEFAULT_RACE_COURSE),
      lap: 2,
      nextGateIndex: 4,
      lastPassedGateIndex: 3,
      elapsedMs: 12345,
      bestLapMs: 9876,
      finished: true,
      respawnCount: 2,
    };

    const reset = resetRaceState(state);
    expect(reset.bestLapMs).toBe(9876);
    expect(reset.lap).toBe(1);
    expect(reset.nextGateIndex).toBe(1);
    expect(reset.lastPassedGateIndex).toBe(0);
    expect(reset.elapsedMs).toBe(0);
    expect(reset.finished).toBe(false);
    expect(reset.respawnCount).toBe(0);
  });
});
