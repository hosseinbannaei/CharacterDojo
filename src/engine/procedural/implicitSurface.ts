type Point = readonly [number, number, number];

export interface SurfaceMesh {
  positions: number[];
  indices: number[];
}

const TETRAHEDRA = [
  [0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6],
  [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6],
] as const;

/** Sample a negative-inside field. Shared lattice edges emit one vertex across cells. */
export function meshImplicitSurface(
  min: Point,
  max: Point,
  step: number,
  field: (x: number, y: number, z: number) => number,
): SurfaceMesh {
  const nx = Math.ceil((max[0] - min[0]) / step) + 1;
  const ny = Math.ceil((max[1] - min[1]) / step) + 1;
  const nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const layer = nx * ny;
  const samples = new Float32Array(layer * nz);
  const offsets = [0, 1, nx + 1, nx, layer, layer + 1, layer + nx + 1, layer + nx];

  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const value = field(min[0] + x * step, min[1] + y * step, min[2] + z * step);
        samples[z * layer + y * nx + x] = Math.abs(value) < 1e-7 ? 1e-7 : value;
      }
    }
  }

  const positions: number[] = [];
  const indices: number[] = [];
  const edgeVertices = new Map<number, number>();
  const latticePoint = (id: number): Point => [
    min[0] + (id % nx) * step,
    min[1] + (Math.floor(id / nx) % ny) * step,
    min[2] + Math.floor(id / layer) * step,
  ];

  const vertex = (a: number, b: number) => {
    const key = Math.min(a, b) * samples.length + Math.max(a, b);
    const existing = edgeVertices.get(key);
    if (existing !== undefined) return existing;
    const from = latticePoint(a);
    const to = latticePoint(b);
    const t = samples[a] / (samples[a] - samples[b]);
    const index = positions.length / 3;
    for (let axis = 0; axis < 3; axis++) positions.push(from[axis] + (to[axis] - from[axis]) * t);
    edgeVertices.set(key, index);
    return index;
  };

  const triangle = (a: number, b: number, c: number, inside: Point, outside: Point) => {
    const ai = a * 3;
    const bi = b * 3;
    const ci = c * 3;
    const ux = positions[bi] - positions[ai];
    const uy = positions[bi + 1] - positions[ai + 1];
    const uz = positions[bi + 2] - positions[ai + 2];
    const vx = positions[ci] - positions[ai];
    const vy = positions[ci + 1] - positions[ai + 1];
    const vz = positions[ci + 2] - positions[ai + 2];
    const facing = (uy * vz - uz * vy) * (outside[0] - inside[0])
      + (uz * vx - ux * vz) * (outside[1] - inside[1])
      + (ux * vy - uy * vx) * (outside[2] - inside[2]);
    if (facing > 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  };

  const inside: number[] = [];
  const outside: number[] = [];
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const base = z * layer + y * nx + x;
        const sign = samples[base] < 0;
        if (offsets.every((offset) => (samples[base + offset] < 0) === sign)) continue;
        for (const tet of TETRAHEDRA) {
          inside.length = 0;
          outside.length = 0;
          for (const corner of tet) {
            const id = base + offsets[corner];
            (samples[id] < 0 ? inside : outside).push(id);
          }
          if (!inside.length || !outside.length) continue;
          const inner = latticePoint(inside[0]);
          const outer = latticePoint(outside[0]);
          if (inside.length === 2) {
            const a = vertex(inside[0], outside[0]);
            const b = vertex(inside[0], outside[1]);
            const c = vertex(inside[1], outside[0]);
            const d = vertex(inside[1], outside[1]);
            triangle(a, b, c, inner, outer);
            triangle(c, b, d, inner, outer);
          } else {
            const lone = inside.length === 1 ? inside[0] : outside[0];
            const others = inside.length === 1 ? outside : inside;
            triangle(vertex(lone, others[0]), vertex(lone, others[1]), vertex(lone, others[2]), inner, outer);
          }
        }
      }
    }
  }
  return { positions, indices };
}
