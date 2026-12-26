import * as THREE from 'three';
import type {
  HairMeshAnchor,
  HairMeshCurve,
  HairMeshGroup,
  HairMeshProfileModifier,
  HairMeshProject,
  HairMeshWall,
  HairMeshWallSurface,
  ProfileShape,
  Vec3,
} from './schema';

export interface CompiledHairMeshGroup {
  groupId: string;
  color: string;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  quadCount: number;
  triCount: number;
  vertCount: number;
}

export interface CompiledHairMeshResult {
  groups: CompiledHairMeshGroup[];
  totalVerts: number;
  totalTris: number;
  totalQuads: number;
  resolvedCurves: Map<string, THREE.Vector3[]>;
  resolvedAnchors: Map<string, THREE.Vector3>;
  diagnostics: string[];
}

function v3(a: Vec3): THREE.Vector3 {
  return new THREE.Vector3(a[0], a[1], a[2]);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function catmullRomPoint(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
): THREE.Vector3 {
  const t2 = t * t;
  const t3 = t2 * t;
  return new THREE.Vector3(
    0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  );
}

/**
 * Evaluate a HairMesh curve into a dense polyline honoring per-anchor smoothness
 * (0 = crisp linear corner, 1 = Catmull-Rom spline) and closed loops.
 */
export function evaluateCurveDense(
  anchors: HairMeshAnchor[],
  anchorPos: Map<string, THREE.Vector3>,
  curve: HairMeshCurve,
  subdivPerSeg = 8,
): THREE.Vector3[] {
  const ids = curve.anchorIds;
  const pts: THREE.Vector3[] = [];
  const smooths: number[] = [];
  const anchorById = new Map(anchors.map((a) => [a.id, a]));
  for (const id of ids) {
    const p = anchorPos.get(id);
    if (!p) continue;
    pts.push(p);
    smooths.push((anchorById.get(id)?.smooth ?? 1) * curve.roundness);
  }
  const n = pts.length;
  if (n < 2) return pts.map((p) => p.clone());
  if (n === 2 && !curve.closed) {
    const out: THREE.Vector3[] = [];
    for (let s = 0; s <= subdivPerSeg; s++) {
      out.push(new THREE.Vector3().lerpVectors(pts[0], pts[1], s / subdivPerSeg));
    }
    return out;
  }

  const segCount = curve.closed ? n : n - 1;
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < segCount; i++) {
    const i1 = i;
    const i2 = (i + 1) % n;
    const i0 = curve.closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const i3 = curve.closed ? (i + 2) % n : Math.min(n - 1, i + 2);
    const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2], p3 = pts[i3];
    const segSmooth = 0.5 * (smooths[i1] + smooths[i2]);

    for (let s = 0; s < subdivPerSeg; s++) {
      const t = s / subdivPerSeg;
      const lin = new THREE.Vector3().lerpVectors(p1, p2, t);
      if (segSmooth < 0.01) {
        out.push(lin);
      } else {
        const cr = catmullRomPoint(p0, p1, p2, p3, t);
        out.push(lin.lerp(cr, segSmooth));
      }
    }
  }
  out.push((curve.closed ? pts[0] : pts[n - 1]).clone());
  return out;
}

export function polylineLength(pts: THREE.Vector3[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += pts[i].distanceTo(pts[i - 1]);
  return total;
}

/**
 * Sample a polyline at normalized arc-length t in [0, 1].
 */
export function samplePolylineAt(pts: THREE.Vector3[], t: number): THREE.Vector3 {
  if (pts.length === 0) return new THREE.Vector3();
  if (pts.length === 1) return pts[0].clone();
  const u = clamp(t, 0, 1);
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += pts[i].distanceTo(pts[i - 1]);
    cum.push(total);
  }
  if (total < 1e-8) return pts[0].clone();
  const target = u * total;
  for (let i = 1; i < cum.length; i++) {
    if (cum[i] >= target || i === cum.length - 1) {
      const span = cum[i] - cum[i - 1];
      const f = span > 1e-8 ? (target - cum[i - 1]) / span : 0;
      return new THREE.Vector3().lerpVectors(pts[i - 1], pts[i], clamp(f, 0, 1));
    }
  }
  return pts[pts.length - 1].clone();
}

/**
 * Resample polyline to exactly `count + 1` evenly arc-length spaced points (Even Loops!).
 */
export function resampleEven(pts: THREE.Vector3[], count: number): THREE.Vector3[] {
  const segs = Math.max(1, count);
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    out.push(samplePolylineAt(pts, i / segs));
  }
  return out;
}

function resolveAllAnchorsAndCurves(project: HairMeshProject): {
  anchorPos: Map<string, THREE.Vector3>;
  denseCurves: Map<string, THREE.Vector3[]>;
  diagnostics: string[];
} {
  const anchorPos = new Map<string, THREE.Vector3>();
  const denseCurves = new Map<string, THREE.Vector3[]>();
  const diagnostics: string[] = [];
  const curveById = new Map(project.curves.map((c) => [c.id, c]));

  for (const a of project.anchors) anchorPos.set(a.id, v3(a.pos));

  // Two passes resolve curve-to-curve and crown-connector attachments cleanly
  for (let pass = 0; pass < 2; pass++) {
    for (const c of project.curves) {
      denseCurves.set(c.id, evaluateCurveDense(project.anchors, anchorPos, c, 8));
    }
    for (const a of project.anchors) {
      if (!a.attachedTo) continue;
      const host = denseCurves.get(a.attachedTo.curveId);
      if (!host || host.length < 2) {
        if (pass === 0 && !curveById.has(a.attachedTo.curveId)) {
          diagnostics.push(`Anchor ${a.id} references missing host curve ${a.attachedTo.curveId}`);
        }
        continue;
      }
      const p = samplePolylineAt(host, a.attachedTo.t);
      if (a.attachedTo.offset) p.add(v3(a.attachedTo.offset));
      anchorPos.set(a.id, p);
    }
  }
  for (const c of project.curves) {
    denseCurves.set(c.id, evaluateCurveDense(project.anchors, anchorPos, c, 8));
  }
  return { anchorPos, denseCurves, diagnostics };
}

interface MutableMesh {
  pos: number[];
  uv: number[];
  quads: number[]; // [a,b,c,d] CCW outward
  tris: number[];  // extra cap/tip triangles
  lockedVerts: Set<number>;
}

function createMutableMesh(): MutableMesh {
  return { pos: [], uv: [], quads: [], tris: [], lockedVerts: new Set() };
}

function addVert(m: MutableMesh, p: THREE.Vector3, u: number, v: number, locked = false): number {
  const idx = m.pos.length / 3;
  m.pos.push(p.x, p.y, p.z);
  m.uv.push(u, v);
  if (locked) m.lockedVerts.add(idx);
  return idx;
}

/**
 * Distribute width parameter u in [0,1] with optional center/edge bias (`spread`).
 */
function spreadU(raw: number, spread: number): number {
  if (Math.abs(spread) < 1e-4) return raw;
  const s = (raw - 0.5) * 2; // [-1, 1]
  const exp = spread > 0 ? 1 + spread * 1.4 : 1 / (1 + -spread * 1.4);
  return 0.5 + 0.5 * Math.sign(s) * Math.pow(Math.abs(s), exp);
}

/**
 * Build one wall patch (quad grid) between two curves with outward normal bulge.
 */
function appendWallSurface(
  mesh: MutableMesh,
  curveA: THREE.Vector3[],
  curveB: THREE.Vector3[],
  surf: HairMeshWallSurface,
  lengthSegs: number,
  headCenter: THREE.Vector3,
  invertWinding = false,
): { leftEdge: number[]; rightEdge: number[]; startRing: number[]; endRing: number[] } {
  const rows = Math.max(1, lengthSegs);
  const cols = Math.max(1, surf.widthSegments);
  const pA = resampleEven(curveA, rows);
  const pB = resampleEven(curveB, rows);

  // Compute outward reference normal once at midpoint (guarantees front/back never invert each other!)
  const midR = Math.floor(rows / 2);
  const midP = new THREE.Vector3().addVectors(pA[midR], pB[midR]).multiplyScalar(0.5);
  const span = new THREE.Vector3().subVectors(pB[midR], pA[midR]);
  const tang = new THREE.Vector3().subVectors(
    pA[Math.min(rows, midR + 1)],
    pA[Math.max(0, midR - 1)],
  );
  const testN = new THREE.Vector3().crossVectors(span, tang);
  const fromHead = new THREE.Vector3().subVectors(midP, headCenter);
  let sign = testN.dot(fromHead) >= 0 ? 1 : -1;
  if (surf.flipNormal) sign = -sign;
  // Determine triangle winding sign directly from the geometric outward direction so lighting normals always face outward!
  const naturalFlip = invertWinding;
  const prevN = fromHead.lengthSq() > 1e-8 ? fromHead.clone().normalize() : new THREE.Vector3(0, 0, 1);

  const grid: number[][] = [];
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const a = pA[r];
    const b = pB[r];
    const rowSpan = new THREE.Vector3().subVectors(b, a);
    const tipDist = rowSpan.length();
    const ta = new THREE.Vector3().subVectors(pA[Math.min(rows, r + 1)], pA[Math.max(0, r - 1)]);
    const tb = new THREE.Vector3().subVectors(pB[Math.min(rows, r + 1)], pB[Math.max(0, r - 1)]);
    const rowTan = ta.add(tb);
    let n = new THREE.Vector3().crossVectors(rowSpan, rowTan).multiplyScalar(sign);
    // Keep normal smooth and continuous near pinched root/tip corners (prevents black tip creases!)
    if (tipDist < 0.006 || n.lengthSq() < 1e-9) {
      n.copy(prevN);
    } else {
      n.normalize();
      if (n.dot(prevN) < 0) n.negate();
      prevN.lerp(n, 0.7).normalize();
      n.copy(prevN);
    }

    // Smoothly taper bulge toward root/tip when endTaper > 0 (keeps sharp welded tips crisp!)
    const endFade = Math.sin(Math.PI * v);
    const taperMul = surf.endTaper > 0 ? THREE.MathUtils.lerp(1, Math.pow(Math.max(0, endFade), 0.7), surf.endTaper) : 1;
    const spanFade = Math.min(1, tipDist / 0.012);
    const rowBulge = surf.bulge * taperMul * spanFade;

    const rowIdx: number[] = [];
    for (let c = 0; c <= cols; c++) {
      const u = spreadU(c / cols, surf.spread);
      const p = new THREE.Vector3().lerpVectors(a, b, u);
      const arch = 4 * u * (1 - u); // 0 on boundary curves, 1 at center
      p.addScaledVector(n, arch * rowBulge);
      const locked = r === 0 || r === rows || c === 0 || c === cols;
      rowIdx.push(addVert(mesh, p, u, v, locked));
    }
    grid.push(rowIdx);
  }

  // Verify triangle winding against outward sign so back/front faces never invert lighting!
  const windingSwap = sign < 0 ? !naturalFlip : naturalFlip;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i0 = grid[r][c];
      const i1 = grid[r][c + 1];
      const i2 = grid[r + 1][c + 1];
      const i3 = grid[r + 1][c];
      if (!windingSwap) {
        mesh.quads.push(i0, i1, i2, i3);
      } else {
        mesh.quads.push(i0, i3, i2, i1);
      }
    }
  }

  return {
    leftEdge: grid.map((row) => row[0]),
    rightEdge: grid.map((row) => row[cols]),
    startRing: grid[0],
    endRing: grid[rows],
  };
}

function profilePoints(shape: ProfileShape): Array<[number, number]> {
  switch (shape) {
    case 'triangle':
      return [[0, 1], [-0.95, -0.55], [0.95, -0.55]];
    case 'quad':
      return [[-0.85, 0.85], [-0.85, -0.85], [0.85, -0.85], [0.85, 0.85]];
    case 'trapezoid':
      return [[-0.55, 0.85], [-1.0, -0.75], [1.0, -0.75], [0.55, 0.85]];
    case 'half_circle': {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * Math.PI;
        pts.push([Math.cos(a), Math.sin(a) - 0.25]);
      }
      pts.push([0, -0.35]);
      return pts;
    }
    case 'circle':
    default: {
      const pts: Array<[number, number]> = [];
      const sides = 6;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        pts.push([Math.cos(a), Math.sin(a)]);
      }
      return pts;
    }
  }
}

function appendProfileSweep(
  mesh: MutableMesh,
  curvePts: THREE.Vector3[],
  mod: HairMeshProfileModifier,
  lengthSegs: number,
  headCenter: THREE.Vector3,
): void {
  const rows = Math.max(2, lengthSegs);
  const pts = resampleEven(curvePts, rows);
  const prof: Array<[number, number]> =
    mod.customProfile && mod.customProfile.length >= 3
      ? mod.customProfile
      : profilePoints(mod.shape);
  const cols = prof.length;

  // Bishop parallel-transport frame so curved hair locks never twist/flip abruptly
  const tan0 = new THREE.Vector3().subVectors(pts[1], pts[0]).normalize();
  const out0 = new THREE.Vector3().subVectors(pts[0], headCenter);
  if (out0.lengthSq() < 1e-8) out0.set(0, 0, 1);
  out0.normalize();
  const right = new THREE.Vector3().crossVectors(tan0, out0);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  const prevTan = tan0.clone();
  const qRot = new THREE.Quaternion();

  const rings: number[][] = [];
  const lastRow = mod.collapseTip ? rows - 1 : rows;

  for (let r = 0; r <= lastRow; r++) {
    const t = r / rows;
    const tan = new THREE.Vector3().subVectors(pts[Math.min(rows, r + 1)], pts[Math.max(0, r - 1)]);
    if (tan.lengthSq() < 1e-10) tan.copy(prevTan);
    else tan.normalize();
    if (r > 0) {
      qRot.setFromUnitVectors(prevTan, tan);
      right.applyQuaternion(qRot);
      right.addScaledVector(tan, -right.dot(tan));
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      prevTan.copy(tan);
    }

    const baseRot = t < 0.5
      ? THREE.MathUtils.lerp(mod.startRotDeg, mod.midRotDeg, t * 2)
      : THREE.MathUtils.lerp(mod.midRotDeg, mod.endRotDeg, (t - 0.5) * 2);
    const angle = THREE.MathUtils.degToRad(baseRot + mod.twistDeg * t);
    const frameR = right.clone().applyAxisAngle(tan, angle).normalize();
    const frameU = new THREE.Vector3().crossVectors(frameR, tan).normalize();

    const radius = t < 0.5
      ? THREE.MathUtils.lerp(mod.startRadius, mod.midRadius, t * 2)
      : THREE.MathUtils.lerp(mod.midRadius, mod.endRadius, (t - 0.5) * 2);

    const center = pts[r].clone();
    if (mod.curlAmp > 0.0001 && mod.curlFreq > 0) {
      const wave = Math.sin(t * Math.PI * 2 * mod.curlFreq) * mod.curlAmp * Math.sin(Math.PI * t);
      center.addScaledVector(frameR, wave);
    }

    const ring: number[] = [];
    for (let c = 0; c < cols; c++) {
      const [px, py] = prof[c];
      const vPos = center
        .clone()
        .addScaledVector(frameR, px * radius * mod.aspect)
        .addScaledVector(frameU, py * radius);
      ring.push(addVert(mesh, vPos, c / cols, t, r === 0));
    }
    rings.push(ring);
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const nc = (c + 1) % cols;
      mesh.quads.push(rings[r][c], rings[r][nc], rings[r + 1][nc], rings[r + 1][c]);
    }
  }

  // Cap root
  const rootCenter = addVert(mesh, pts[0], 0.5, 0, true);
  for (let c = 0; c < cols; c++) {
    const nc = (c + 1) % cols;
    mesh.tris.push(rootCenter, rings[0][nc], rings[0][c]);
  }

  if (mod.collapseTip) {
    const tipIdx = addVert(mesh, pts[rows], 0.5, 1, true);
    const tail = rings[rings.length - 1];
    for (let c = 0; c < cols; c++) {
      const nc = (c + 1) % cols;
      mesh.tris.push(tail[c], tail[nc], tipIdx);
    }
  } else {
    const endCenter = addVert(mesh, pts[rows], 0.5, 1, true);
    const tail = rings[rings.length - 1];
    for (let c = 0; c < cols; c++) {
      const nc = (c + 1) % cols;
      mesh.tris.push(tail[c], tail[nc], endCenter);
    }
  }
}

function relaxInterior(mesh: MutableMesh, iterations: number): void {
  if (iterations <= 0) return;
  const numV = mesh.pos.length / 3;
  const adj: number[][] = Array.from({ length: numV }, () => []);
  const addEdge = (a: number, b: number) => {
    adj[a].push(b);
    adj[b].push(a);
  };
  for (let q = 0; q < mesh.quads.length; q += 4) {
    const a = mesh.quads[q], b = mesh.quads[q + 1], c = mesh.quads[q + 2], d = mesh.quads[q + 3];
    addEdge(a, b); addEdge(b, c); addEdge(c, d); addEdge(d, a);
  }
  const tmp = new Float32Array(mesh.pos.length);
  for (let it = 0; it < iterations; it++) {
    tmp.set(mesh.pos);
    for (let i = 0; i < numV; i++) {
      if (mesh.lockedVerts.has(i) || adj[i].length === 0) continue;
      let sx = 0, sy = 0, sz = 0;
      const nbrs = adj[i];
      for (const n of nbrs) {
        sx += mesh.pos[n * 3];
        sy += mesh.pos[n * 3 + 1];
        sz += mesh.pos[n * 3 + 2];
      }
      const inv = 1 / nbrs.length;
      tmp[i * 3] = mesh.pos[i * 3] * 0.55 + sx * inv * 0.45;
      tmp[i * 3 + 1] = mesh.pos[i * 3 + 1] * 0.55 + sy * inv * 0.45;
      tmp[i * 3 + 2] = mesh.pos[i * 3 + 2] * 0.55 + sz * inv * 0.45;
    }
    for (let i = 0; i < mesh.pos.length; i++) mesh.pos[i] = tmp[i];
  }
}

function mirrorAcrossX(mesh: MutableMesh): void {
  const baseV = mesh.pos.length / 3;
  const baseQ = mesh.quads.length;
  const baseT = mesh.tris.length;
  for (let i = 0; i < baseV; i++) {
    mesh.pos.push(-mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]);
    mesh.uv.push(mesh.uv[i * 2], mesh.uv[i * 2 + 1]);
  }
  // Reverse winding on mirrored copy so outward normals remain correct!
  for (let q = 0; q < baseQ; q += 4) {
    mesh.quads.push(
      baseV + mesh.quads[q],
      baseV + mesh.quads[q + 3],
      baseV + mesh.quads[q + 2],
      baseV + mesh.quads[q + 1],
    );
  }
  for (let t = 0; t < baseT; t += 3) {
    mesh.tris.push(
      baseV + mesh.tris[t],
      baseV + mesh.tris[t + 2],
      baseV + mesh.tris[t + 1],
    );
  }
}

function weldCloseVertices(mesh: MutableMesh, threshold: number): void {
  if (threshold <= 1e-6) return;
  const cell = threshold;
  const numV = mesh.pos.length / 3;
  const buckets = new Map<string, number>();
  const remap = new Int32Array(numV);
  const newPos: number[] = [];
  const newUv: number[] = [];

  for (let i = 0; i < numV; i++) {
    const x = mesh.pos[i * 3], y = mesh.pos[i * 3 + 1], z = mesh.pos[i * 3 + 2];
    const key = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`;
    let target = buckets.get(key);
    if (target === undefined) {
      target = newPos.length / 3;
      buckets.set(key, target);
      newPos.push(x, y, z);
      newUv.push(mesh.uv[i * 2], mesh.uv[i * 2 + 1]);
    }
    remap[i] = target;
  }
  mesh.pos = newPos;
  mesh.uv = newUv;
  for (let i = 0; i < mesh.quads.length; i++) mesh.quads[i] = remap[mesh.quads[i]];
  for (let i = 0; i < mesh.tris.length; i++) mesh.tris[i] = remap[mesh.tris[i]];
}

function finalizeGroupMesh(
  group: HairMeshGroup,
  mesh: MutableMesh,
): CompiledHairMeshGroup {
  const numQ = mesh.quads.length / 4;
  const numT = numQ * 2 + mesh.tris.length / 3;
  const indices = new Uint32Array(numT * 3);
  let ptr = 0;
  for (let q = 0; q < numQ; q++) {
    const a = mesh.quads[q * 4], b = mesh.quads[q * 4 + 1], c = mesh.quads[q * 4 + 2], d = mesh.quads[q * 4 + 3];
    indices[ptr++] = a; indices[ptr++] = b; indices[ptr++] = c;
    indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = d;
  }
  for (let t = 0; t < mesh.tris.length; t++) indices[ptr++] = mesh.tris[t];

  const posArr = new Float32Array(mesh.pos);
  const uvArr = new Float32Array(mesh.uv);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();

  if (group.faceting > 0.04 && indices.length > 0) {
    const sN = geo.getAttribute('normal') as THREE.BufferAttribute;
    const fPos = new Float32Array(indices.length * 3);
    const fNorm = new Float32Array(indices.length * 3);
    const fUv = new Float32Array(indices.length * 2);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
    for (let t = 0; t < indices.length; t += 3) {
      const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2];
      a.fromBufferAttribute(geo.attributes.position, i0);
      b.fromBufferAttribute(geo.attributes.position, i1);
      c.fromBufferAttribute(geo.attributes.position, i2);
      e1.subVectors(b, a); e2.subVectors(c, a);
      fn.crossVectors(e1, e2);
      if (fn.lengthSq() > 1e-12) fn.normalize();
      else fn.set(0, 1, 0);
      const vs = [i0, i1, i2];
      for (let k = 0; k < 3; k++) {
        const vi = vs[k];
        fPos[(t + k) * 3] = posArr[vi * 3];
        fPos[(t + k) * 3 + 1] = posArr[vi * 3 + 1];
        fPos[(t + k) * 3 + 2] = posArr[vi * 3 + 2];
        const nx = THREE.MathUtils.lerp(sN.getX(vi), fn.x, group.faceting);
        const ny = THREE.MathUtils.lerp(sN.getY(vi), fn.y, group.faceting);
        const nz = THREE.MathUtils.lerp(sN.getZ(vi), fn.z, group.faceting);
        const nl = Math.hypot(nx, ny, nz) || 1;
        fNorm[(t + k) * 3] = nx / nl;
        fNorm[(t + k) * 3 + 1] = ny / nl;
        fNorm[(t + k) * 3 + 2] = nz / nl;
        fUv[(t + k) * 2] = uvArr[vi * 2];
        fUv[(t + k) * 2 + 1] = uvArr[vi * 2 + 1];
      }
    }
    const fIdx = new Uint32Array(indices.length);
    for (let i = 0; i < fIdx.length; i++) fIdx[i] = i;
    geo.dispose();
    return {
      groupId: group.id,
      color: group.color,
      positions: fPos,
      normals: fNorm,
      uvs: fUv,
      indices: fIdx,
      quadCount: numQ,
      triCount: numT,
      vertCount: fIdx.length,
    };
  }

  const normArr = new Float32Array((geo.getAttribute('normal') as THREE.BufferAttribute).array);
  geo.dispose();
  return {
    groupId: group.id,
    color: group.color,
    positions: posArr,
    normals: normArr,
    uvs: uvArr,
    indices,
    quadCount: numQ,
    triCount: numT,
    vertCount: posArr.length / 3,
  };
}

/**
 * Compile a complete clean-room HairMesh project into even-loop quad meshes.
 * Pure function: zero DOM or WebGL renderer dependencies.
 */
export function compileHairMeshProject(project: HairMeshProject): CompiledHairMeshResult {
  const { anchorPos, denseCurves, diagnostics } = resolveAllAnchorsAndCurves(project);
  const headCenter = v3(project.headCenter);
  const outGroups: CompiledHairMeshGroup[] = [];
  let totalVerts = 0, totalTris = 0, totalQuads = 0;

  for (const group of project.groups) {
    if (!group.visible) continue;
    const mesh = createMutableMesh();

    // 1. Walls belonging to this group
    const walls = project.walls.filter((w) => w.groupId === group.id);
    for (const w of walls) {
      const cA = denseCurves.get(w.curveAId);
      const cB = denseCurves.get(w.curveBId);
      if (!cA || !cB || cA.length < 2 || cB.length < 2) {
        diagnostics.push(`Wall ${w.id} skipped: missing curve(s)`);
        continue;
      }
      const avgLen = 0.5 * (polylineLength(cA) + polylineLength(cB));
      const lenSegs = w.lengthSegmentsOverride > 0
        ? w.lengthSegmentsOverride
        : clamp(Math.round(avgLen / Math.max(0.006, group.loopStep)), 2, 32);

      const front = appendWallSurface(mesh, cA, cB, w.surface, lenSegs, headCenter, false);
      if (w.secondSurface?.enabled) {
        const backSurf: HairMeshWallSurface = {
          bulge: -w.secondSurface.bulge,
          widthSegments: w.secondSurface.widthSegments,
          flipNormal: w.secondSurface.flipNormal,
          endTaper: w.secondSurface.endTaper,
          spread: w.secondSurface.spread,
        };
        const back = appendWallSurface(mesh, cA, cB, backSurf, lenSegs, headCenter, true);
        if (w.capEnds) {
          // Close start/end rings cleanly between front and back
          const fN = front.startRing.length;
          const bN = back.startRing.length;
          if (fN === bN) {
            for (let c = 0; c < fN - 1; c++) {
              mesh.quads.push(front.startRing[c], back.startRing[c], back.startRing[c + 1], front.startRing[c + 1]);
              mesh.quads.push(front.endRing[c + 1], back.endRing[c + 1], back.endRing[c], front.endRing[c]);
            }
          }
        }
      }
    }

    // 2. Profile sweep modifiers belonging to this group
    const mods = (project.profiles ?? []).filter((m) => m.groupId === group.id && m.enabled);
    for (const m of mods) {
      const c = denseCurves.get(m.curveId);
      if (!c || c.length < 2) {
        diagnostics.push(`Profile ${m.id} skipped: missing curve ${m.curveId}`);
        continue;
      }
      const len = polylineLength(c);
      const lenSegs = m.lengthSegmentsOverride > 0
        ? m.lengthSegmentsOverride
        : clamp(Math.round(len / Math.max(0.006, group.loopStep)), 3, 32);
      appendProfileSweep(mesh, c, m, lenSegs, headCenter);
    }

    if (mesh.quads.length === 0 && mesh.tris.length === 0) continue;

    relaxInterior(mesh, group.relaxIterations);
    if (group.symmetryX) {
      mirrorAcrossX(mesh);
    }
    if (group.weldThreshold > 0) {
      weldCloseVertices(mesh, group.weldThreshold);
    }

    const compiled = finalizeGroupMesh(group, mesh);
    outGroups.push(compiled);
    totalVerts += compiled.vertCount;
    totalTris += compiled.triCount;
    totalQuads += compiled.quadCount;
  }

  return {
    groups: outGroups,
    totalVerts,
    totalTris,
    totalQuads,
    resolvedCurves: denseCurves,
    resolvedAnchors: anchorPos,
    diagnostics,
  };
}

/**
 * Helper: convert one compiled group into a Three.js BufferGeometry.
 */
export function groupToBufferGeometry(g: CompiledHairMeshGroup): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(g.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Helper: extrude a flat wall into a 3D Volume Lock by duplicating its two curves
 * along the wall's outward normal (keeping shared tip anchors merged!).
 */
export function extrudeWallToVolumeLock(
  project: HairMeshProject,
  wallId: string,
  thickness = 0.014,
): HairMeshProject {
  const wall = project.walls.find((w) => w.id === wallId);
  if (!wall) return project;
  const cA = project.curves.find((c) => c.id === wall.curveAId);
  const cB = project.curves.find((c) => c.id === wall.curveBId);
  if (!cA || !cB) return project;

  const anchorMap = new Map(project.anchors.map((a) => [a.id, a]));
  const pA0 = v3(anchorMap.get(cA.anchorIds[0])!.pos);
  const pA1 = v3(anchorMap.get(cA.anchorIds[cA.anchorIds.length - 1])!.pos);
  const pB0 = v3(anchorMap.get(cB.anchorIds[0])!.pos);
  const span = pB0.clone().sub(pA0);
  const tan = pA1.clone().sub(pA0);
  const hc = v3(project.headCenter);
  const mid = pA0.clone().add(pB0).multiplyScalar(0.5);
  const n = new THREE.Vector3().crossVectors(span, tan);
  if (n.dot(mid.clone().sub(hc)) < 0) n.negate();
  if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
  n.normalize();

  const sharedIds = new Set(cA.anchorIds.filter((id) => cB.anchorIds.includes(id)));
  const uid = () => `hm_${Math.random().toString(36).slice(2, 8)}`;

  const cloneCurve = (src: HairMeshCurve, suffix: string): HairMeshCurve => {
    const newIds: string[] = [];
    for (const aid of src.anchorIds) {
      if (sharedIds.has(aid)) {
        newIds.push(aid);
      } else {
        const orig = anchorMap.get(aid)!;
        const np = v3(orig.pos).addScaledVector(n, thickness);
        const nid = `${aid}_${suffix}_${uid()}`;
        project.anchors.push({
          id: nid,
          pos: [np.x, np.y, np.z],
          smooth: orig.smooth,
        });
        newIds.push(nid);
      }
    }
    const cid = `${src.id}_${suffix}_${uid()}`;
    const c: HairMeshCurve = { ...src, id: cid, anchorIds: newIds };
    project.curves.push(c);
    return c;
  };

  const cA2 = cloneCurve(cA, 'ext');
  const cB2 = cloneCurve(cB, 'ext');

  const mkWall = (aId: string, bId: string, bulge: number, flip = false): HairMeshWall => ({
    id: `wall_${uid()}`,
    groupId: wall.groupId,
    curveAId: aId,
    curveBId: bId,
    surface: { bulge, widthSegments: 2, flipNormal: flip, endTaper: 0.4, spread: 0 },
    capEnds: false,
    lengthSegmentsOverride: wall.lengthSegmentsOverride,
  });

  project.walls.push(
    mkWall(cA2.id, cB2.id, Math.max(0.004, Math.abs(wall.surface.bulge) * 0.8), false),
    mkWall(cA.id, cA2.id, 0.002, true),
    mkWall(cB.id, cB2.id, 0.002, false),
  );
  return project;
}

/**
 * Build a thin fitted dark scalp cap straight from a head BufferGeometry so hair
 * parts/bangs never expose bare pink scalp through intentional openings.
 *
 * Uses head-bounds-relative normalized coordinates for the front-to-back hairline
 * ramp and protruding-ear exclusion ellipsoid (resilient to head sculpt sliders
 * like craniumWidth/craniumDepth/chinLength), and clips straddling triangles along
 * the smooth hairline contour so edges never stair-step.
 */
export function buildFittedScalpCapGeometry(
  headGeo: THREE.BufferGeometry,
  offset = 0.0012,
  frontCutY = 0.045,
  backCutY = -0.055,
): THREE.BufferGeometry {
  const posAttr = headGeo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = headGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const idxAttr = headGeo.getIndex();

  const vertCount = posAttr.count;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const cX = (minX + maxX) * 0.5;
  const cY = (minY + maxY) * 0.5;
  const cZ = (minZ + maxZ) * 0.5;
  const halfW = Math.max(1e-4, (maxX - minX) * 0.5);
  const sizeY = Math.max(1e-4, maxY - minY);
  const sizeZ = Math.max(1e-4, maxZ - minZ);

  // Normalized ear exclusion ellipsoid in head-bounds coordinates:
  // excludes only the protruding lateral ear (helix -> lobe), keeping the temple
  // above the ear and mastoid behind the ear smoothly covered.
  const earCenterY = 0.44;
  const earRadiusY = 0.17;
  const earCenterZ = 0.44;
  const earRadiusZ = 0.13;
  const earRootX = 0.80;

  // Signed keep value at any head-local point: >= 0 inside cap, < 0 excluded.
  const evalKeep = (x: number, y: number, z: number): number => {
    const uX = Math.abs(x - cX) / halfW;
    const uY = (y - minY) / sizeY;
    const uZ = (z - minZ) / sizeZ;

    const frontFactor = THREE.MathUtils.smoothstep(uZ, 0.34, 0.62);
    const minYForZ = THREE.MathUtils.lerp(backCutY, frontCutY, frontFactor);
    const hairlineKeep = (y - minYForZ) / sizeY;

    // Pull scalp cap gently back above temples so zero dark corner protrudes past side-swept bangs
    const templeBack = THREE.MathUtils.smoothstep(uX, 0.62, 0.88) * THREE.MathUtils.smoothstep(uZ, 0.45, 0.72) * 0.045;
    const eY = (uY - earCenterY) / earRadiusY;
    const eZ = (uZ - earCenterZ) / earRadiusZ;
    const eX = (earRootX - uX) / 0.10;
    const earKeep = Math.max(Math.hypot(eY, eZ) - 1.0, eX);

    return Math.min(hairlineKeep - templeBack, earKeep * 0.16);
  };

  interface CapVert {
    x: number; y: number; z: number;
    nx: number; ny: number; nz: number;
    k: number;
  }

  const readVert = (vi: number): CapVert => {
    const x = posAttr.getX(vi);
    const y = posAttr.getY(vi);
    const z = posAttr.getZ(vi);
    let nx: number, ny: number, nz: number;
    if (normAttr) {
      nx = normAttr.getX(vi);
      ny = normAttr.getY(vi);
      nz = normAttr.getZ(vi);
    } else {
      nx = x - cX; ny = y - cY; nz = z - cZ;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
    }
    return { x, y, z, nx, ny, nz, k: evalKeep(x, y, z) };
  };

  const lerpVert = (a: CapVert, b: CapVert): CapVert => {
    // Bisect along the crossing edge so nonlinear smoothstep/ellipsoid contours
    // stay razor-smooth even across coarse triangles.
    const aIn = a.k >= 0;
    const pIn = aIn ? a : b;
    const pOut = aIn ? b : a;
    let lo = 0;
    let hi = 1;
    let t = Math.abs(pIn.k - pOut.k) < 1e-8
      ? 0.5
      : THREE.MathUtils.clamp(pIn.k / (pIn.k - pOut.k), 0, 1);
    for (let iter = 0; iter < 8; iter++) {
      const mx = pIn.x + (pOut.x - pIn.x) * t;
      const my = pIn.y + (pOut.y - pIn.y) * t;
      const mz = pIn.z + (pOut.z - pIn.z) * t;
      if (evalKeep(mx, my, mz) >= 0) lo = t;
      else hi = t;
      t = (lo + hi) * 0.5;
    }
    const x = pIn.x + (pOut.x - pIn.x) * t;
    const y = pIn.y + (pOut.y - pIn.y) * t;
    const z = pIn.z + (pOut.z - pIn.z) * t;
    let nx = pIn.nx + (pOut.nx - pIn.nx) * t;
    let ny = pIn.ny + (pOut.ny - pIn.ny) * t;
    let nz = pIn.nz + (pOut.nz - pIn.nz) * t;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    return { x, y, z, nx, ny, nz, k: 0 };
  };

  const getTri = (t: number): [number, number, number] =>
    idxAttr
      ? [idxAttr.getX(t * 3), idxAttr.getX(t * 3 + 1), idxAttr.getX(t * 3 + 2)]
      : [t * 3, t * 3 + 1, t * 3 + 2];

  const triCount = idxAttr ? idxAttr.count / 3 : vertCount / 3;
  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];

  const pushVert = (v: CapVert) => {
    outPos.push(v.x + v.nx * offset, v.y + v.ny * offset, v.z + v.nz * offset);
    outNorm.push(v.nx, v.ny, v.nz);
    outUv.push(0.5, 0.5);
  };

  const pushTri = (a: CapVert, b: CapVert, c: CapVert) => {
    // Skip degenerate zero-area slivers produced when a vertex sits right on the cut plane
    const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z;
    const e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    if (cx * cx + cy * cy + cz * cz < 1e-14) return;
    pushVert(a);
    pushVert(b);
    pushVert(c);
  };

  for (let t = 0; t < triCount; t++) {
    const [i0, i1, i2] = getTri(t);
    const v0 = readVert(i0);
    const v1 = readVert(i1);
    const v2 = readVert(i2);

    const in0 = v0.k >= 0;
    const in1 = v1.k >= 0;
    const in2 = v2.k >= 0;

    if (in0 && in1 && in2) {
      pushTri(v0, v1, v2);
      continue;
    }
    if (!in0 && !in1 && !in2) continue;

    // Sutherland-Hodgman clip against keep = 0 preserves original triangle winding
    const input: CapVert[] = [v0, v1, v2];
    const poly: CapVert[] = [];
    for (let i = 0; i < 3; i++) {
      const a = input[i];
      const b = input[(i + 1) % 3];
      const aIn = a.k >= 0;
      const bIn = b.k >= 0;
      if (aIn && bIn) {
        poly.push(b);
      } else if (aIn && !bIn) {
        poly.push(lerpVert(a, b));
      } else if (!aIn && bIn) {
        poly.push(lerpVert(a, b));
        poly.push(b);
      }
    }

    if (poly.length >= 3) {
      pushTri(poly[0], poly[1], poly[2]);
    }
    if (poly.length === 4) {
      pushTri(poly[0], poly[2], poly[3]);
    }
  }

  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  cap.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  cap.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  cap.computeBoundingBox();
  cap.computeBoundingSphere();
  return cap;
}
