import * as THREE from 'three';

const STRIDE = 5; // [valid, zLocal, bx, by, bz]

/**
 * Cached 2D-to-3D surface parameterization for a compiled head mesh.
 * Baked once via raycasting at character build time, then queried in O(1)
 * with 4-tap bilinear interpolation and zero heap allocations during animation.
 */
export class HeadSurfaceMap {
  readonly gridSize: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  private readonly invStepX: number;
  private readonly invStepY: number;
  private readonly data: Float32Array;

  private constructor(
    gridSize: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    data: Float32Array,
  ) {
    this.gridSize = gridSize;
    this.minX = minX;
    this.maxX = maxX;
    this.minY = minY;
    this.maxY = maxY;
    const spanX = Math.max(1e-5, maxX - minX);
    const spanY = Math.max(1e-5, maxY - minY);
    this.invStepX = (gridSize - 1) / spanX;
    this.invStepY = (gridSize - 1) / spanY;
    this.data = data;
  }

  /**
   * Bake a front-facing surface grid from the head mesh relative to `headRest`.
   */
  static bake(
    surface: THREE.Mesh,
    headRest: THREE.Vector3,
    scale: number,
    gridSize = 32,
  ): HeadSurfaceMap {
    const size = Math.max(8, Math.floor(gridSize));
    const minX = -0.11 * scale;
    const maxX = 0.11 * scale;
    const minY = -0.02 * scale;
    const maxY = 0.17 * scale;
    const data = new Float32Array(size * size * STRIDE);

    const ray = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3(0, 0, -1);

    for (let iy = 0; iy < size; iy++) {
      const ty = iy / (size - 1);
      const y = minY + (maxY - minY) * ty;
      for (let ix = 0; ix < size; ix++) {
        const tx = ix / (size - 1);
        const x = minX + (maxX - minX) * tx;
        origin.set(headRest.x + x, headRest.y + y, headRest.z + 0.7);
        ray.set(origin, direction);
        const hit = ray.intersectObject(surface, false)[0];
        const base = (iy * size + ix) * STRIDE;
        if (!hit) {
          data[base] = 0;
          continue;
        }
        const nx = hit.face ? hit.face.normal.x : 0;
        const ny = hit.face ? hit.face.normal.y : 0;
        const nz = hit.face ? hit.face.normal.z : 1;
        const bx = nx * 0.7;
        const by = ny * 0.7;
        const bz = nz * 0.7 + 0.3;
        const blen = Math.hypot(bx, by, bz) || 1;
        data[base] = 1;
        data[base + 1] = hit.point.z - headRest.z;
        data[base + 2] = bx / blen;
        data[base + 3] = by / blen;
        data[base + 4] = bz / blen;
      }
    }

    return new HeadSurfaceMap(size, minX, maxX, minY, maxY, data);
  }

  /**
   * Project a head-local 2D point `(x, y)` onto the cached surface with `offset`
   * along the blended normal, writing `(px, py, pz)` into `out` at `outOffset`.
   * Returns `true` if the point lies on the head surface, `false` otherwise.
   */
  sampleInto(
    x: number,
    y: number,
    offset: number,
    out: Float32Array | number[],
    outOffset: number,
  ): boolean {
    const gx = (x - this.minX) * this.invStepX;
    const gy = (y - this.minY) * this.invStepY;
    const maxIdx = this.gridSize - 1;
    if (gx < 0 || gx > maxIdx || gy < 0 || gy > maxIdx) return false;

    const x0 = Math.min(maxIdx - 1, Math.max(0, Math.floor(gx)));
    const y0 = Math.min(maxIdx - 1, Math.max(0, Math.floor(gy)));
    const x1 = x0 + 1;
    const y1 = y0 + 1;
    const fx = gx - x0;
    const fy = gy - y0;

    const i00 = (y0 * this.gridSize + x0) * STRIDE;
    const i10 = (y0 * this.gridSize + x1) * STRIDE;
    const i01 = (y1 * this.gridSize + x0) * STRIDE;
    const i11 = (y1 * this.gridSize + x1) * STRIDE;

    const w00 = (1 - fx) * (1 - fy) * this.data[i00];
    const w10 = fx * (1 - fy) * this.data[i10];
    const w01 = (1 - fx) * fy * this.data[i01];
    const w11 = fx * fy * this.data[i11];
    const wSum = w00 + w10 + w01 + w11;
    if (wSum <= 1e-5) return false;

    const invW = 1 / wSum;
    const z =
      (this.data[i00 + 1] * w00 +
        this.data[i10 + 1] * w10 +
        this.data[i01 + 1] * w01 +
        this.data[i11 + 1] * w11) *
      invW;
    const bx =
      (this.data[i00 + 2] * w00 +
        this.data[i10 + 2] * w10 +
        this.data[i01 + 2] * w01 +
        this.data[i11 + 2] * w11) *
      invW;
    const by =
      (this.data[i00 + 3] * w00 +
        this.data[i10 + 3] * w10 +
        this.data[i01 + 3] * w01 +
        this.data[i11 + 3] * w11) *
      invW;
    const bz =
      (this.data[i00 + 4] * w00 +
        this.data[i10 + 4] * w10 +
        this.data[i01 + 4] * w01 +
        this.data[i11 + 4] * w11) *
      invW;
    const blen = Math.hypot(bx, by, bz) || 1;

    out[outOffset] = x + (bx / blen) * offset;
    out[outOffset + 1] = y + (by / blen) * offset;
    out[outOffset + 2] = z + (bz / blen) * offset;
    return true;
  }
}
