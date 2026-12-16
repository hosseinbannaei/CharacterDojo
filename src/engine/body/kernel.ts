export interface Vec2 {
  x: number;
  y: number;
}

export type Vec3 = [number, number, number];
export type UV = [number, number];

export type BodyMaterialRole = 'base' | 'interior' | 'overlay' | 'accent';

export interface RawBodyTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  uvA: UV;
  uvB: UV;
  uvC: UV;
  hard: boolean;
  pieceId: string;
  layerId: string;
  materialRole: BodyMaterialRole;
}

export interface CompiledBodyBuffers {
  positions: Float32Array;
  normals: Float32Array;
  outlineNormals: Float32Array;
  uvs: Float32Array;
  triangleCount: number;
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [0, 1, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function signedArea2D(points: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function ensureCCW(points: Vec2[]): Vec2[] {
  const copy = points.map((p) => ({ x: p.x, y: p.y }));
  if (copy.length < 3) return copy;
  return signedArea2D(copy) < 0 ? copy.reverse() : copy;
}

function segmentsIntersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const ccw = (p1: Vec2, p2: Vec2, p3: Vec2) =>
    (p3.y - p1.y) * (p2.x - p1.x) - (p2.y - p1.y) * (p3.x - p1.x);
  const d1 = ccw(a1, a2, b1);
  const d2 = ccw(a1, a2, b2);
  const d3 = ccw(b1, b2, a1);
  const d4 = ccw(b1, b2, a2);
  if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
      ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) {
    return true;
  }
  return false;
}

/** Validates that a normalized 2D contour has >= 3 vertices, non-zero area, and no crossing edges. */
export function isSimplePolygon(points: Vec2[]): boolean {
  if (points.length < 3) return false;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  }
  if (Math.abs(signedArea2D(points)) < 1e-6) return false;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a1 = points[i];
    const a2 = points[(i + 1) % n];
    if (Math.hypot(a2.x - a1.x, a2.y - a1.y) < 1e-6) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = points[j];
      const b2 = points[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) return false;
    }
  }
  return true;
}

export function polygonPerimeter(points: Vec2[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

export function resampleClosedPolygon(points: Vec2[], n: number): Vec2[] {
  if (points.length === n) return points.map((p) => ({ x: p.x, y: p.y }));
  if (points.length < 3 || n < 3) return points.map((p) => ({ x: p.x, y: p.y }));
  const perimeter = polygonPerimeter(points);
  if (perimeter < 1e-9) return points.map((p) => ({ x: p.x, y: p.y }));

  const out: Vec2[] = [];
  let segIdx = 0;
  let segStart = points[0];
  let segEnd = points[1 % points.length];
  let segLen = Math.hypot(segEnd.x - segStart.x, segEnd.y - segStart.y);
  let travelled = 0;

  for (let i = 0; i < n; i++) {
    const target = (i / n) * perimeter;
    while (travelled + segLen < target - 1e-9) {
      travelled += segLen;
      segIdx = (segIdx + 1) % points.length;
      segStart = points[segIdx];
      segEnd = points[(segIdx + 1) % points.length];
      segLen = Math.hypot(segEnd.x - segStart.x, segEnd.y - segStart.y);
      if (segLen < 1e-12) segLen = 1e-12;
    }
    const alpha = segLen > 1e-12 ? (target - travelled) / segLen : 0;
    out.push({
      x: segStart.x + (segEnd.x - segStart.x) * alpha,
      y: segStart.y + (segEnd.y - segStart.y) * alpha,
    });
  }
  return out;
}

export function alignProfileToBase(base: Vec2[], other: Vec2[]): Vec2[] {
  if (base.length !== other.length || other.length === 0) return other;
  let bestShift = 0;
  let bestScore = Infinity;
  for (let shift = 0; shift < other.length; shift++) {
    let score = 0;
    for (let i = 0; i < base.length; i++) {
      const a = base[i];
      const b = other[(i + shift) % other.length];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      score += dx * dx + dy * dy;
      if (score > bestScore) break;
    }
    if (score < bestScore) {
      bestScore = score;
      bestShift = shift;
    }
  }
  if (bestShift === 0) return other;
  return other.map((_, i) => other[(i + bestShift) % other.length]);
}

/**
 * Mirrors a 2D normalized contour in the region's across/u coordinate (u -> -u)
 * and restores CCW 2D winding so lofting in the mirrored right-handed frame preserves outward 3D normals.
 */
export function mirrorPolygonU(points: Vec2[]): Vec2[] {
  return ensureCCW(points.map((p) => ({ x: p.x === 0 ? 0 : -p.x, y: p.y === 0 ? 0 : p.y })));
}

export interface TriMeta {
  pieceId: string;
  layerId: string;
  materialRole: BodyMaterialRole;
}

function pushTri(
  tris: RawBodyTri[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  uvA: UV,
  uvB: UV,
  uvC: UV,
  hard: boolean,
  meta: TriMeta,
): void {
  tris.push({
    a: [a[0], a[1], a[2]],
    b: [b[0], b[1], b[2]],
    c: [c[0], c[1], c[2]],
    uvA,
    uvB,
    uvC,
    hard,
    pieceId: meta.pieceId,
    layerId: meta.layerId,
    materialRole: meta.materialRole,
  });
}

function pushOrientedTri(
  tris: RawBodyTri[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  uvA: UV,
  uvB: UV,
  uvC: UV,
  targetNormal: Vec3,
  hard: boolean,
  meta: TriMeta,
): void {
  const n = cross3(sub3(b, a), sub3(c, a));
  if (dot3(n, targetNormal) < 0) {
    pushTri(tris, a, c, b, uvA, uvC, uvB, hard, meta);
  } else {
    pushTri(tris, a, b, c, uvA, uvB, uvC, hard, meta);
  }
}

export type QuadDiagonalMode = 'auto' | 'even' | 'odd';

export interface LoftStripOptions {
  diagonal?: QuadDiagonalMode;
  hard?: boolean;
  creaseEdges?: ReadonlySet<number>;
  meta: TriMeta;
}

/**
 * Lofts one quad band between two corresponding closed rings.
 * Given right-handed (across, along, forward) and 2D CCW points mapped to (u*across + v*forward),
 * ring indices progress CCW looking down -along; outward normals for an outer skin point radially outward.
 */
export function emitLoftRingStrip(
  tris: RawBodyTri[],
  ringA: Vec3[],
  ringB: Vec3[],
  uvRowA: UV[],
  uvRowB: UV[],
  options: LoftStripOptions,
): void {
  const n = ringA.length;
  if (n < 3 || ringB.length !== n) return;
  const diagMode = options.diagonal ?? 'auto';
  const baseHard = options.hard ?? false;

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const a0 = ringA[i];
    const a1 = ringA[next];
    const b0 = ringB[i];
    const b1 = ringB[next];
    const ua0 = uvRowA[i];
    const ua1 = uvRowA[next];
    const ub0 = uvRowB[i];
    const ub1 = uvRowB[next];

    const edgeHard = baseHard || Boolean(options.creaseEdges?.has(i));
    let useAlternate = diagMode === 'odd';
    if (diagMode === 'auto') {
      const d02 =
        (a0[0] - b1[0]) ** 2 + (a0[1] - b1[1]) ** 2 + (a0[2] - b1[2]) ** 2;
      const d13 =
        (a1[0] - b0[0]) ** 2 + (a1[1] - b0[1]) ** 2 + (a1[2] - b0[2]) ** 2;
      useAlternate = d13 + 1e-9 < d02;
    }

    // Ring ordering around +along is CCW looking from +along toward -along:
    // outward radial normal aligns with cross(a1 - a0, b0 - a0)? Wait:
    // On unit circle in (across=+X, forward=+Z), i=0 is (1,0), i=1 is (0,1).
    // a1 - a0 = (-1, 0, +1). b0 - a0 = (0, +1, 0) along +Y.
    // cross((-1, 0, 1), (0, 1, 0)) = (-1, 0, -1) -> INWARD!
    // cross((0, 1, 0), (-1, 0, 1)) = (+1, 0, +1) -> OUTWARD!
    // So (a0, b0, a1) has normal cross(b0 - a0, a1 - a0) = OUTWARD!
    if (!useAlternate) {
      pushTri(tris, a0, b0, b1, ua0, ub0, ub1, edgeHard, options.meta);
      pushTri(tris, a0, b1, a1, ua0, ub1, ua1, edgeHard, options.meta);
    } else {
      pushTri(tris, a0, b0, a1, ua0, ub0, ua1, edgeHard, options.meta);
      pushTri(tris, a1, b0, b1, ua1, ub0, ub1, edgeHard, options.meta);
    }
  }
}

function capFrame(normal: Vec3): { right: Vec3; up: Vec3 } {
  const n = normalize3(normal);
  const ref: Vec3 = Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const right = normalize3(cross3(ref, n));
  const up = normalize3(cross3(n, right));
  return { right, up };
}

/** Pole-free end cap oriented toward `normal` with optional subtle dome offset. */
export function emitPoleFreeCap(
  tris: RawBodyTri[],
  ringPts: Vec3[],
  normal: Vec3,
  domeHeight: number,
  hard: boolean,
  meta: TriMeta,
): void {
  const n = ringPts.length;
  if (n < 3) return;
  const center: Vec3 = [0, 0, 0];
  for (const p of ringPts) {
    center[0] += p[0] / n;
    center[1] += p[1] / n;
    center[2] += p[2] / n;
  }
  const nrm = normalize3(normal);
  let radius = 0;
  for (const p of ringPts) {
    radius = Math.max(radius, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]));
  }
  radius = Math.max(radius, 1e-5);
  const frame = capFrame(nrm);
  const uvFor = (p: Vec3, scale = 1): UV => {
    const d = sub3(p, center);
    return [
      0.5 + (dot3(d, frame.right) / (2 * radius)) * scale,
      0.5 + (dot3(d, frame.up) / (2 * radius)) * scale,
    ];
  };

  const insetFactor = 0.55;
  const insetPts: Vec3[] = ringPts.map((p) => {
    const q = lerp3(center, p, insetFactor);
    return [q[0] + nrm[0] * domeHeight * 0.6, q[1] + nrm[1] * domeHeight * 0.6, q[2] + nrm[2] * domeHeight * 0.6];
  });
  const rimUvs = ringPts.map((p) => uvFor(p));
  const insetUvs = ringPts.map((p) => uvFor(p, insetFactor));

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    pushOrientedTri(tris, ringPts[i], ringPts[next], insetPts[next], rimUvs[i], rimUvs[next], insetUvs[next], nrm, hard, meta);
    pushOrientedTri(tris, ringPts[i], insetPts[next], insetPts[i], rimUvs[i], insetUvs[next], insetUvs[i], nrm, hard, meta);
  }

  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    pushOrientedTri(tris, insetPts[lo], insetPts[lo + 1], insetPts[hi], insetUvs[lo], insetUvs[lo + 1], insetUvs[hi], nrm, hard, meta);
    lo++;
    if (lo + 1 < hi) {
      pushOrientedTri(tris, insetPts[lo], insetPts[hi - 1], insetPts[hi], insetUvs[lo], insetUvs[hi - 1], insetUvs[hi], nrm, hard, meta);
      hi--;
    }
  }
}

/**
 * Frame-agnostic recessed joint cup: rim folds inward along `-outwardNormal * depth`
 * and closes with an interior floor cap.
 */
export function emitRecessedSocket(
  tris: RawBodyTri[],
  ringPts: Vec3[],
  outwardNormal: Vec3,
  depth: number,
  insetFactor: number,
  meta: TriMeta,
): void {
  const n = ringPts.length;
  if (n < 3) return;
  const nrm = normalize3(outwardNormal);
  const center: Vec3 = [0, 0, 0];
  for (const p of ringPts) {
    center[0] += p[0] / n;
    center[1] += p[1] / n;
    center[2] += p[2] / n;
  }

  const clampedInset = Math.max(0.35, Math.min(0.95, insetFactor));
  const inner: Vec3[] = ringPts.map((p) => {
    const q = lerp3(center, p, clampedInset);
    return [q[0] - nrm[0] * depth, q[1] - nrm[1] * depth, q[2] - nrm[2] * depth];
  });

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const mid: Vec3 = [
      (ringPts[i][0] + ringPts[next][0] + inner[i][0] + inner[next][0]) * 0.25,
      (ringPts[i][1] + ringPts[next][1] + inner[i][1] + inner[next][1]) * 0.25,
      (ringPts[i][2] + ringPts[next][2] + inner[i][2] + inner[next][2]) * 0.25,
    ];
    const toCenter = sub3(center, mid);
    const radial = dot3(toCenter, nrm);
    const inwardPerp = normalize3([
      toCenter[0] - nrm[0] * radial,
      toCenter[1] - nrm[1] * radial,
      toCenter[2] - nrm[2] * radial,
    ]);
    const target: Vec3 = [
      inwardPerp[0] + nrm[0] * 0.45,
      inwardPerp[1] + nrm[1] * 0.45,
      inwardPerp[2] + nrm[2] * 0.45,
    ];
    pushOrientedTri(tris, ringPts[i], inner[i], inner[next], [i / n, 1], [i / n, 0.85], [(i + 1) / n, 0.85], target, true, meta);
    pushOrientedTri(tris, ringPts[i], inner[next], ringPts[next], [i / n, 1], [(i + 1) / n, 0.85], [(i + 1) / n, 1], target, true, meta);
  }

  emitPoleFreeCap(tris, inner, nrm, depth * 0.12, true, meta);
}

/** Faceted low-poly joint ball (octahedron) oriented to an arbitrary orthonormal frame. */
export function emitJointBall(
  tris: RawBodyTri[],
  center: Vec3,
  across: Vec3,
  along: Vec3,
  forward: Vec3,
  rx: number,
  ry: number,
  rz: number,
  meta: TriMeta,
): void {
  const pt = (ax: number, ay: number, az: number): Vec3 => [
    center[0] + across[0] * ax * rx + along[0] * ay * ry + forward[0] * az * rz,
    center[1] + across[1] * ax * rx + along[1] * ay * ry + forward[1] * az * rz,
    center[2] + across[2] * ax * rx + along[2] * ay * ry + forward[2] * az * rz,
  ];
  const top = pt(0, 1, 0);
  const bot = pt(0, -1, 0);
  const ring: Vec3[] = [pt(1, 0, 0), pt(0, 0, 1), pt(-1, 0, 0), pt(0, 0, -1)];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    const outTop = sub3(
      [(top[0] + ring[i][0] + ring[next][0]) / 3, (top[1] + ring[i][1] + ring[next][1]) / 3, (top[2] + ring[i][2] + ring[next][2]) / 3],
      center,
    );
    pushOrientedTri(tris, top, ring[next], ring[i], [0.5, 1], [(i + 1) / 4, 0.5], [i / 4, 0.5], outTop, false, meta);

    const outBot = sub3(
      [(bot[0] + ring[i][0] + ring[next][0]) / 3, (bot[1] + ring[i][1] + ring[next][1]) / 3, (bot[2] + ring[i][2] + ring[next][2]) / 3],
      center,
    );
    pushOrientedTri(tris, bot, ring[i], ring[next], [0.5, 0], [i / 4, 0.5], [(i + 1) / 4, 0.5], outBot, false, meta);
  }
}

interface WeldBucket {
  faces: Array<{ index: number; angle: number }>;
}

function keyFor(p: Vec3): string {
  return `${Math.round(p[0] * 1e4)}|${Math.round(p[1] * 1e4)}|${Math.round(p[2] * 1e4)}`;
}

function faceNormalRaw(tri: RawBodyTri): Vec3 {
  return cross3(sub3(tri.b, tri.a), sub3(tri.c, tri.a));
}

function cornerAngles(tri: RawBodyTri): [number, number, number] {
  const corners = [tri.a, tri.b, tri.c];
  const pairs: Array<[Vec3, Vec3]> = [
    [tri.b, tri.c],
    [tri.a, tri.c],
    [tri.a, tri.b],
  ];
  return pairs.map(([p, q], i) => {
    const c = corners[i];
    const u = sub3(p, c);
    const v = sub3(q, c);
    const lu = Math.hypot(u[0], u[1], u[2]);
    const lv = Math.hypot(v[0], v[1], v[2]);
    if (lu < 1e-12 || lv < 1e-12) return 0;
    const cos = Math.max(-1, Math.min(1, dot3(u, v) / (lu * lv)));
    return Math.acos(cos);
  }) as [number, number, number];
}

/**
 * Compiles raw triangles into non-indexed typed arrays with angle-weighted
 * crease-split normals and welded `_outlineNormal`s.
 */
export function compileBodyTriangles(
  tris: RawBodyTri[],
  creaseAngleDeg = 42,
): CompiledBodyBuffers {
  const buckets = new Map<string, WeldBucket>();
  const triNormals: Vec3[] = new Array(tris.length);

  for (let i = 0; i < tris.length; i++) {
    const tri = tris[i];
    triNormals[i] = faceNormalRaw(tri);
    const keys = [keyFor(tri.a), keyFor(tri.b), keyFor(tri.c)];
    const angles = cornerAngles(tri);
    for (let k = 0; k < 3; k++) {
      let bucket = buckets.get(keys[k]);
      if (!bucket) {
        bucket = { faces: [] };
        buckets.set(keys[k], bucket);
      }
      bucket.faces.push({ index: i, angle: angles[k] });
    }
  }

  const outlineMap = new Map<string, Vec3>();
  for (const [key, bucket] of buckets) {
    const sum: Vec3 = [0, 0, 0];
    for (const face of bucket.faces) {
      const n = triNormals[face.index];
      sum[0] += n[0] * face.angle;
      sum[1] += n[1] * face.angle;
      sum[2] += n[2] * face.angle;
    }
    outlineMap.set(key, normalize3(sum));
  }

  const cosCrease = Math.cos((Math.max(0, Math.min(180, creaseAngleDeg)) * Math.PI) / 180);
  const vertexCount = tris.length * 3;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const outlineNormals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  for (let i = 0; i < tris.length; i++) {
    const tri = tris[i];
    const own = normalize3(triNormals[i]);
    const corners: Array<[Vec3, UV]> = [
      [tri.a, tri.uvA],
      [tri.b, tri.uvB],
      [tri.c, tri.uvC],
    ];
    for (let k = 0; k < 3; k++) {
      const vi = i * 3 + k;
      const [p, uv] = corners[k];
      const wKey = keyFor(p);
      const bucket = buckets.get(wKey)!;

      let n: Vec3;
      if (tri.hard || creaseAngleDeg <= 0) {
        n = own;
      } else {
        const sum: Vec3 = [0, 0, 0];
        for (const face of bucket.faces) {
          const fn = normalize3(triNormals[face.index]);
          if (dot3(fn, own) >= cosCrease) {
            const aw = triNormals[face.index];
            sum[0] += aw[0] * face.angle;
            sum[1] += aw[1] * face.angle;
            sum[2] += aw[2] * face.angle;
          }
        }
        n = normalize3(sum);
      }

      const oN = outlineMap.get(wKey) ?? n;
      positions[vi * 3] = p[0];
      positions[vi * 3 + 1] = p[1];
      positions[vi * 3 + 2] = p[2];
      normals[vi * 3] = n[0];
      normals[vi * 3 + 1] = n[1];
      normals[vi * 3 + 2] = n[2];
      outlineNormals[vi * 3] = oN[0];
      outlineNormals[vi * 3 + 1] = oN[1];
      outlineNormals[vi * 3 + 2] = oN[2];
      uvs[vi * 2] = uv[0];
      uvs[vi * 2 + 1] = uv[1];
    }
  }

  return { positions, normals, outlineNormals, uvs, triangleCount: tris.length };
}

/** Diagnostic metrics for closed-piece volume, minimum triangle area, and open boundary edges. */
export function inspectCompiledGeometry(positions: Float32Array): {
  signedVolume: number;
  minTriangleArea: number;
  unpairedEdges: number;
} {
  let signedVolume = 0;
  let minTriangleArea = Infinity;
  const edgeCounts = new Map<string, number>();

  const key = (x: number, y: number, z: number) =>
    `${Math.round(x * 1e4)}|${Math.round(y * 1e4)}|${Math.round(z * 1e4)}`;

  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    signedVolume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const area = 0.5 * Math.hypot(nx, ny, nz);
    if (area < minTriangleArea) minTriangleArea = area;

    const ks = [key(ax, ay, az), key(bx, by, bz), key(cx, cy, cz)];
    for (let e = 0; e < 3; e++) {
      const ka = ks[e];
      const kb = ks[(e + 1) % 3];
      const ek = ka < kb ? `${ka}->${kb}` : `${kb}->${ka}`;
      edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
    }
  }

  let unpairedEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count !== 2) unpairedEdges++;
  }
  return {
    signedVolume,
    minTriangleArea: Number.isFinite(minTriangleArea) ? minTriangleArea : 0,
    unpairedEdges,
  };
}
