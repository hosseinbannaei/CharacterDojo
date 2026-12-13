export interface DistanceConstraint {
  a: number;
  b: number;
  length: number;
  compliance: number;
}

export function makeDistanceConstraint(
  rest: Float32Array, a: number, b: number, compliance: number,
): DistanceConstraint {
  const i = a * 3;
  const j = b * 3;
  return { a, b, compliance, length: Math.hypot(rest[i] - rest[j], rest[i + 1] - rest[j + 1], rest[i + 2] - rest[j + 2]) };
}

interface SimulationOptions {
  rest: Float32Array;
  inverseMass: Float32Array;
  constraints: DistanceConstraint[];
  acceleration: (particle: number, time: number, out: Float32Array) => void;
  collide?: (positions: Float32Array, previous: Float32Array, particle: number) => void;
  damping?: number;
}

export function createXpbdSimulation(options: SimulationOptions) {
  const { rest, inverseMass, constraints, acceleration, collide, damping = 0.98 } = options;
  const positions = rest.slice();
  const previous = rest.slice();
  const lambda = new Float32Array(constraints.length);
  const force = new Float32Array(3);
  const step = 1 / 60;
  const substeps = 2;
  const dt = step / substeps;
  let accumulator = 0;
  let time = 0;

  function simulate() {
    time += dt;
    lambda.fill(0);
    for (let i = 0; i < inverseMass.length; i++) {
      if (inverseMass[i] <= 0) continue;
      acceleration(i, time, force);
      const offset = i * 3;
      for (let axis = 0; axis < 3; axis++) {
        const at = offset + axis;
        const velocity = (positions[at] - previous[at]) * damping;
        previous[at] = positions[at];
        positions[at] += velocity + force[axis] * dt * dt;
      }
    }

    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < constraints.length; i++) {
        const { a, b, length, compliance } = constraints[i];
        const ia = a * 3;
        const ib = b * 3;
        const wa = inverseMass[a];
        const wb = inverseMass[b];
        if (wa + wb === 0) continue;
        const dx = positions[ia] - positions[ib];
        const dy = positions[ia + 1] - positions[ib + 1];
        const dz = positions[ia + 2] - positions[ib + 2];
        const distance = Math.hypot(dx, dy, dz);
        if (distance < 1e-8) continue;
        const alpha = compliance / (dt * dt);
        const change = (length - distance - alpha * lambda[i]) / (wa + wb + alpha);
        lambda[i] += change;
        const correction = change / distance;
        positions[ia] += dx * correction * wa;
        positions[ia + 1] += dy * correction * wa;
        positions[ia + 2] += dz * correction * wa;
        positions[ib] -= dx * correction * wb;
        positions[ib + 1] -= dy * correction * wb;
        positions[ib + 2] -= dz * correction * wb;
      }

      if (collide) {
        for (let i = 0; i < inverseMass.length; i++) {
          if (inverseMass[i] > 0) collide(positions, previous, i);
        }
      }
    }
  }

  return {
    positions,
    update(delta: number): boolean {
      if (!Number.isFinite(delta) || delta <= 0) return false;
      accumulator = Math.min(accumulator + delta, step * 4);
      let changed = false;
      while (accumulator + 1e-10 >= step) {
        for (let i = 0; i < substeps; i++) simulate();
        accumulator = Math.max(0, accumulator - step);
        changed = true;
      }
      return changed;
    },
    reset() {
      positions.set(rest);
      previous.set(rest);
      accumulator = 0;
      time = 0;
    },
  };
}
