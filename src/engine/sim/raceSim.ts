export interface SplinePoint {
  x: number;
  z: number;
  width?: number;
}

export interface RaceGate {
  index: number;
  t: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  width: number;
}

export interface RaceCourseSpec {
  id: string;
  name: string;
  waypoints: SplinePoint[];
  gateCount: number;
  laps: number;
  maxOffRouteDistance: number;
  defaultWidth: number;
}

export interface VehicleTune {
  maxSpeed: number;
  maxReverseSpeed: number;
  accel: number;
  brake: number;
  coastDrag: number;
  steerRate: number;
  driftGrip: number;
  normalGrip: number;
  boostSpeedBonus: number;
  boostAccelBonus: number;
  boostMax: number;
  boostDrainRate: number;
  boostRegenRate: number;
}

export interface SplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  width: number;
}

export interface NearestSplineResult {
  t: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  distance: number;
}

export interface RaceInput {
  throttle: number;
  steer: number;
  brake?: boolean;
  boost?: boolean;
  respawn?: boolean;
}

export interface RaceState {
  course: RaceCourseSpec;
  tune: VehicleTune;
  gates: RaceGate[];
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  speed: number;
  boost: number;
  lap: number;
  nextGateIndex: number;
  lastPassedGateIndex: number;
  lapStartMs: number;
  elapsedMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finished: boolean;
  offRoute: boolean;
  respawnCount: number;
  trackT: number;
  distanceFromTrack: number;
  gatesPassed: number;
}

export const DEFAULT_VEHICLE_TUNE: VehicleTune = {
  maxSpeed: 34,
  maxReverseSpeed: 10,
  accel: 24,
  brake: 32,
  coastDrag: 1.8,
  steerRate: 2.35,
  driftGrip: 2.4,
  normalGrip: 7.5,
  boostSpeedBonus: 12,
  boostAccelBonus: 16,
  boostMax: 100,
  boostDrainRate: 38,
  boostRegenRate: 14,
};

export const DEFAULT_RACE_COURSE: RaceCourseSpec = {
  id: 'cinder-loop',
  name: 'Cinder Loop',
  waypoints: [
    { x: 0, z: 0, width: 14 },
    { x: 42, z: -2, width: 14 },
    { x: 78, z: 18, width: 12 },
    { x: 88, z: 56, width: 12 },
    { x: 64, z: 86, width: 13 },
    { x: 26, z: 92, width: 14 },
    { x: -16, z: 78, width: 13 },
    { x: -44, z: 54, width: 12 },
    { x: -46, z: 20, width: 12 },
    { x: -24, z: 2, width: 14 },
  ],
  gateCount: 8,
  laps: 2,
  maxOffRouteDistance: 18,
  defaultWidth: 13,
};

function wrap01(t: number): number {
  const r = t % 1;
  return r < 0 ? r + 1 : r;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  );
}

function catmullRomDerivative(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u;
  return (
    0.5 *
    (-p0 +
      p2 +
      2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * u +
      3 * (-p0 + 3 * p1 - 3 * p2 + p3) * u2)
  );
}

export function sampleCourseSpline(points: readonly SplinePoint[], t01: number): SplineSample {
  const n = points.length;
  if (n < 3) {
    throw new Error('Course spline requires at least 3 waypoints.');
  }

  const scaled = wrap01(t01) * n;
  const i1 = Math.floor(scaled) % n;
  const u = scaled - Math.floor(scaled);
  const i0 = (i1 - 1 + n) % n;
  const i2 = (i1 + 1) % n;
  const i3 = (i1 + 2) % n;

  const p0 = points[i0];
  const p1 = points[i1];
  const p2 = points[i2];
  const p3 = points[i3];

  const x = catmullRom(p0.x, p1.x, p2.x, p3.x, u);
  const z = catmullRom(p0.z, p1.z, p2.z, p3.z, u);
  const dx = catmullRomDerivative(p0.x, p1.x, p2.x, p3.x, u);
  const dz = catmullRomDerivative(p0.z, p1.z, p2.z, p3.z, u);
  const len = Math.hypot(dx, dz) || 1;

  const w1 = p1.width ?? DEFAULT_RACE_COURSE.defaultWidth;
  const w2 = p2.width ?? DEFAULT_RACE_COURSE.defaultWidth;

  return {
    x,
    z,
    tx: dx / len,
    tz: dz / len,
    width: w1 + (w2 - w1) * u,
  };
}

export function buildCourseGates(course: RaceCourseSpec): RaceGate[] {
  const count = Math.max(2, Math.floor(course.gateCount));
  const gates: RaceGate[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const sample = sampleCourseSpline(course.waypoints, t);
    gates.push({
      index: i,
      t,
      x: sample.x,
      z: sample.z,
      tx: sample.tx,
      tz: sample.tz,
      width: sample.width || course.defaultWidth,
    });
  }
  return gates;
}

export function nearestPointOnSpline(
  points: readonly SplinePoint[],
  x: number,
  z: number,
  samples = 160,
): NearestSplineResult {
  const count = Math.max(16, samples);
  let bestT = 0;
  let bestDistSq = Infinity;
  let bestSample = sampleCourseSpline(points, 0);

  for (let i = 0; i < count; i++) {
    const t = i / count;
    const s = sampleCourseSpline(points, t);
    const dx = s.x - x;
    const dz = s.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestT = t;
      bestSample = s;
    }
  }

  return {
    t: bestT,
    x: bestSample.x,
    z: bestSample.z,
    tx: bestSample.tx,
    tz: bestSample.tz,
    distance: Math.sqrt(bestDistSq),
  };
}

function didCrossGateForward(
  prevX: number,
  prevZ: number,
  currX: number,
  currZ: number,
  gate: RaceGate,
): boolean {
  const prevRelX = prevX - gate.x;
  const prevRelZ = prevZ - gate.z;
  const currRelX = currX - gate.x;
  const currRelZ = currZ - gate.z;

  const prevAlong = prevRelX * gate.tx + prevRelZ * gate.tz;
  const currAlong = currRelX * gate.tx + currRelZ * gate.tz;

  if (!(prevAlong < 0 && currAlong >= 0)) {
    return false;
  }

  const denom = currAlong - prevAlong;
  const frac = denom !== 0 ? -prevAlong / denom : 0;
  const ix = prevX + (currX - prevX) * frac;
  const iz = prevZ + (currZ - prevZ) * frac;

  const nx = -gate.tz;
  const nz = gate.tx;
  const lateral = Math.abs((ix - gate.x) * nx + (iz - gate.z) * nz);

  return lateral <= gate.width * 0.65;
}

export function createRaceState(
  course: RaceCourseSpec = DEFAULT_RACE_COURSE,
  tuneOverrides: Partial<VehicleTune> = {},
): RaceState {
  const tune: VehicleTune = { ...DEFAULT_VEHICLE_TUNE, ...tuneOverrides };
  const gates = buildCourseGates(course);
  const start = gates[0];
  const heading = Math.atan2(start.tz, start.tx);

  return {
    course,
    tune,
    gates,
    x: start.x,
    z: start.z,
    heading,
    vx: 0,
    vz: 0,
    speed: 0,
    boost: tune.boostMax,
    lap: 1,
    nextGateIndex: 1 % gates.length,
    lastPassedGateIndex: 0,
    lapStartMs: 0,
    elapsedMs: 0,
    currentLapMs: 0,
    bestLapMs: null,
    lastLapMs: null,
    finished: false,
    offRoute: false,
    respawnCount: 0,
    trackT: start.t,
    distanceFromTrack: 0,
    gatesPassed: 0,
  };
}

export function triggerSafeRespawn(state: RaceState): RaceState {
  const gate = state.gates[state.lastPassedGateIndex] ?? state.gates[0];
  const heading = Math.atan2(gate.tz, gate.tx);
  return {
    ...state,
    x: gate.x,
    z: gate.z,
    heading,
    vx: 0,
    vz: 0,
    speed: 0,
    offRoute: false,
    trackT: gate.t,
    distanceFromTrack: 0,
    respawnCount: state.respawnCount + 1,
  };
}

export function resetRaceState(state: RaceState): RaceState {
  const fresh = createRaceState(state.course, state.tune);
  return {
    ...fresh,
    bestLapMs: state.bestLapMs,
  };
}

export function stepRaceState(state: RaceState, input: RaceInput, dt: number): RaceState {
  const safeDt = clamp(dt, 0, 0.1);
  if (safeDt <= 0) {
    return state;
  }

  if (input.respawn) {
    const respawned = triggerSafeRespawn(state);
    const nextElapsed = state.elapsedMs + safeDt * 1000;
    return {
      ...respawned,
      elapsedMs: nextElapsed,
      currentLapMs: respawned.finished ? respawned.currentLapMs : nextElapsed - respawned.lapStartMs,
    };
  }

  if (state.finished) {
    return state;
  }

  const { tune, gates, course } = state;
  const throttle = clamp(input.throttle, -1, 1);
  const steer = clamp(input.steer, -1, 1);
  const braking = Boolean(input.brake);
  const wantBoost = Boolean(input.boost) && throttle > 0.1 && state.boost > 0;

  let nextBoost = state.boost;
  if (wantBoost) {
    nextBoost = Math.max(0, state.boost - tune.boostDrainRate * safeDt);
  } else {
    nextBoost = Math.min(tune.boostMax, state.boost + tune.boostRegenRate * safeDt);
  }

  const forwardX = Math.cos(state.heading);
  const forwardZ = Math.sin(state.heading);
  const rightX = -forwardZ;
  const rightZ = forwardX;

  let forwardSpeed = state.vx * forwardX + state.vz * forwardZ;
  let lateralSpeed = state.vx * rightX + state.vz * rightZ;

  const speedFactor = clamp(Math.abs(forwardSpeed) / 10, 0.25, 1);
  const dirSign = forwardSpeed >= -0.25 ? 1 : -1;
  const heading = state.heading + steer * tune.steerRate * speedFactor * dirSign * safeDt;

  if (braking) {
    if (forwardSpeed > 0.5) {
      forwardSpeed = Math.max(0, forwardSpeed - tune.brake * safeDt);
    } else {
      forwardSpeed = Math.max(-tune.maxReverseSpeed, forwardSpeed - tune.accel * 0.6 * safeDt);
    }
  } else if (Math.abs(throttle) > 0.01) {
    const accelRate = tune.accel + (wantBoost ? tune.boostAccelBonus : 0);
    forwardSpeed += throttle * accelRate * safeDt;
  } else {
    const drag = Math.exp(-tune.coastDrag * safeDt);
    forwardSpeed *= drag;
  }

  const maxForward = tune.maxSpeed + (wantBoost ? tune.boostSpeedBonus : 0);
  forwardSpeed = clamp(forwardSpeed, -tune.maxReverseSpeed, maxForward);

  const grip = braking || Math.abs(steer) > 0.7 ? tune.driftGrip : tune.normalGrip;
  lateralSpeed *= Math.exp(-grip * safeDt);

  const newForwardX = Math.cos(heading);
  const newForwardZ = Math.sin(heading);
  const newRightX = -newForwardZ;
  const newRightZ = newForwardX;

  const vx = newForwardX * forwardSpeed + newRightX * lateralSpeed;
  const vz = newForwardZ * forwardSpeed + newRightZ * lateralSpeed;
  const prevX = state.x;
  const prevZ = state.z;
  const x = prevX + vx * safeDt;
  const z = prevZ + vz * safeDt;
  const speed = Math.hypot(vx, vz);

  const elapsedMs = state.elapsedMs + safeDt * 1000;
  let lap = state.lap;
  let nextGateIndex = state.nextGateIndex;
  let lastPassedGateIndex = state.lastPassedGateIndex;
  let lapStartMs = state.lapStartMs;
  let bestLapMs = state.bestLapMs;
  let lastLapMs = state.lastLapMs;
  let finished: boolean = state.finished;
  let gatesPassed = state.gatesPassed;

  const expectedGate = gates[nextGateIndex];
  if (didCrossGateForward(prevX, prevZ, x, z, expectedGate)) {
    lastPassedGateIndex = expectedGate.index;
    gatesPassed += 1;

    if (expectedGate.index === 0) {
      const completedLapMs = elapsedMs - lapStartMs;
      lastLapMs = completedLapMs;
      bestLapMs = bestLapMs === null ? completedLapMs : Math.min(bestLapMs, completedLapMs);
      lapStartMs = elapsedMs;
      if (lap >= course.laps) {
        finished = true;
      } else {
        lap += 1;
      }
    }

    nextGateIndex = (expectedGate.index + 1) % gates.length;
  }

  const nearest = nearestPointOnSpline(course.waypoints, x, z);
  const offRoute = nearest.distance > course.maxOffRouteDistance;

  const nextState: RaceState = {
    ...state,
    x,
    z,
    heading,
    vx,
    vz,
    speed,
    boost: nextBoost,
    lap,
    nextGateIndex,
    lastPassedGateIndex,
    lapStartMs,
    elapsedMs,
    currentLapMs: finished ? (lastLapMs ?? elapsedMs - lapStartMs) : elapsedMs - lapStartMs,
    bestLapMs,
    lastLapMs,
    finished,
    offRoute,
    trackT: nearest.t,
    distanceFromTrack: nearest.distance,
    gatesPassed,
  };

  if (offRoute) {
    return triggerSafeRespawn(nextState);
  }

  return nextState;
}
