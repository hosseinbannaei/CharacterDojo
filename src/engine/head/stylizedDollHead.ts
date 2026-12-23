import * as THREE from 'three';
import { z } from 'zod';

/**
 * Clean, from-scratch parametric stylized/doll head system built on a pure-quad
 * rounded Quad-Sphere (zero poles on face, forehead, or chin!).
 *
 * Synthesizes three proven artist workflows:
 *  - Cherylynn Lima (ex-Bungie): Start from a generous rounded cranium dome, smoothly
 *    taper into a graceful rounded jaw & feminine chin (never a sharp pinched wedge).
 *  - Tom Grave: Keep the front face topology clean & pole-free specifically to host
 *    crisp 2D projected faces (subtle orbital landing planes, delicate nose/lip slopes).
 *  - Classic Loomis beauty ratios: Rounded back occiput, soft cheekbone planes, subtle
 *    brow curvature, neat ear placement (eye -> nose base), and direct LOD scaling!
 */
export const StylizedHeadParamsSchema = z.object({
  // Overall proportions (relative to head height ~1.0)
  craniumWidth: z.number().finite().min(0.60).max(1.00).default(0.79),
  craniumDepth: z.number().finite().min(0.72).max(1.12).default(0.92),
  occiputBulge: z.number().finite().min(0.0).max(0.25).default(0.09),
  // Jaw & chin (gentle rounded adult-stylized V-heart, never spiky!)
  jawWidth: z.number().finite().min(0.35).max(0.95).default(0.64),
  jawHeight: z.number().finite().min(0.15).max(0.55).default(0.34),
  chinWidth: z.number().finite().min(0.20).max(0.75).default(0.42),
  chinSoftness: z.number().finite().min(0.0).max(1.0).default(0.68),
  chinLength: z.number().finite().min(0.82).max(1.18).default(1.00),
  chinForward: z.number().finite().min(-0.12).max(0.18).default(0.03),
  // Sculpted 2D-face landing planes (subtle & graceful — readable in 3/4 and profile!)
  cheekFullness: z.number().finite().min(0.0).max(1.0).default(0.52),
  eyePlaneFlatness: z.number().finite().min(0.0).max(1.0).default(0.55),
  browSlope: z.number().finite().min(-0.08).max(0.12).default(0.025),
  noseProjection: z.number().finite().min(0.0).max(0.16).default(0.068),
  noseWidth: z.number().finite().min(0.06).max(0.22).default(0.115),
  noseY: z.number().finite().min(-0.42).max(-0.05).default(-0.22),
  lipMound: z.number().finite().min(0.0).max(0.10).default(0.028),
  // Ears
  showEars: z.boolean().default(true),
  earScale: z.number().finite().min(0.5).max(1.4).default(0.95),
  // Resolution tiers mapped smoothly from detailLevel slider (0..1)
  subdivisions: z.union([z.literal(3), z.literal(4), z.literal(6), z.literal(10), z.literal(14)]).default(6),
  faceting: z.number().finite().min(0.0).max(1.0).default(0.0),
}).strict();

export type StylizedHeadParams = z.infer<typeof StylizedHeadParamsSchema>;

export function createVesperStylizedHeadParams(): StylizedHeadParams {
  return StylizedHeadParamsSchema.parse({
    craniumWidth: 0.78,
    craniumDepth: 0.90,
    occiputBulge: 0.10,
    jawWidth: 0.61,
    jawHeight: 0.34,
    chinWidth: 0.40,
    chinSoftness: 0.70,
    chinLength: 1.02,
    chinForward: 0.04,
    cheekFullness: 0.50,
    eyePlaneFlatness: 0.58,
    browSlope: 0.032,
    noseProjection: 0.072,
    noseWidth: 0.11,
    noseY: -0.21,
    lipMound: 0.030,
    showEars: true,
    earScale: 0.92,
    subdivisions: 6,
    faceting: 0.0,
  });
}

export function createCuteDollHeadParams(): StylizedHeadParams {
  return StylizedHeadParamsSchema.parse({
    craniumWidth: 0.84,
    craniumDepth: 0.94,
    occiputBulge: 0.12,
    jawWidth: 0.70,
    jawHeight: 0.30,
    chinWidth: 0.48,
    chinSoftness: 0.90,
    chinLength: 0.94,
    chinForward: 0.02,
    cheekFullness: 0.72,
    eyePlaneFlatness: 0.70,
    browSlope: 0.015,
    noseProjection: 0.032,
    noseWidth: 0.10,
    noseY: -0.22,
    lipMound: 0.018,
    showEars: true,
    earScale: 0.85,
    subdivisions: 6,
    faceting: 0.0,
  });
}

export function createSharpNoirHeadParams(): StylizedHeadParams {
  return StylizedHeadParamsSchema.parse({
    craniumWidth: 0.76,
    craniumDepth: 0.92,
    occiputBulge: 0.11,
    jawWidth: 0.56,
    jawHeight: 0.36,
    chinWidth: 0.34,
    chinSoftness: 0.52,
    chinLength: 1.06,
    chinForward: 0.06,
    cheekFullness: 0.40,
    eyePlaneFlatness: 0.55,
    browSlope: 0.045,
    noseProjection: 0.088,
    noseWidth: 0.095,
    noseY: -0.20,
    lipMound: 0.034,
    showEars: true,
    earScale: 0.96,
    subdivisions: 6,
    faceting: 0.0,
  });
}

export function subdivisionsForDetailLevel(detailLevel: number): 3 | 4 | 6 | 10 | 14 {
  if (detailLevel < 0.14) return 3;   // Retro Low: 108 tris head
  if (detailLevel < 0.38) return 4;   // Low-Poly:  192 tris head
  if (detailLevel < 0.63) return 6;   // Mid Style: 432 tris head
  if (detailLevel < 0.88) return 10;  // Base:    1,200 tris head
  return 14;                          // CC1:     2,352 tris head
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smooth(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pure analytical Loomis/anime-doll head sculpt applied smoothly to a unit sphere point
 * (sx, sy, sz) with |s| == 1. Output is in normalized head units:
 *   height ~ 1.0 (chin near y = -0.50, crown near y = +0.50), +Z forward, origin at head center.
 */
function sculptSpherePoint(
  sx: number,
  sy: number,
  sz: number,
  p: StylizedHeadParams,
): [number, number, number] {
  const absX = Math.abs(sx);
  const frontMask = smooth(-0.15, 0.38, sz);
  const backMask = smooth(0.15, -0.45, sz);

  // 1. Generous rounded cranium base (Cherylynn Lima sphere blockout!)
  let x = sx * (p.craniumWidth * 0.5);
  let y = sy * 0.50;
  let z = sz * (p.craniumDepth * 0.5);

  // Full rounded occiput bulge at rear-upper skull (sy ~ +0.05..+0.45, sz < 0)
  const occEnv = Math.exp(-Math.pow((sy - 0.14) / 0.52, 2)) * backMask;
  z -= occEnv * p.occiputBulge * 0.5;

  // Slightly fuller parietal temples above ears for natural attractive skull silhouette
  const templeEnv = Math.exp(-Math.pow((sy - 0.24) / 0.36, 2)) * Math.exp(-Math.pow((absX - 0.78) / 0.42, 2));
  x += Math.sign(sx) * templeEnv * 0.024;

  // 2. Graceful lower-hemisphere jaw & chin taper (rounded heart/oval, ZERO sharp knife wedge!)
  if (sy < 0.12) {
    // t = 0 at cheekbones (sy = 0.12) -> t = 1 at bottom of chin (sy = -1.0)
    const t = clamp((0.12 - sy) / 1.12, 0, 1);

    // Smooth S-curve width taper preserving attractive jaw corners then rounding gracefully into chin!
    const jawEase = Math.pow(t, 1.35 + p.chinSoftness * 0.45);
    const widthTarget = THREE.MathUtils.lerp(1.0, p.jawWidth * (0.48 + 0.52 * p.chinWidth), jawEase);

    // Slight gentle jaw-corner fullness around mid-lower face (side/rear view!)
    const gonialEnv = Math.exp(-Math.pow((sy + (0.42 - (p.jawHeight - 0.34) * 0.5)) / 0.24, 2))
      * smooth(0.28, 0.78, absX)
      * (1.0 - smooth(0.25, 0.75, sz));
    x *= widthTarget;
    x += Math.sign(sx) * gonialEnv * 0.022 * p.jawWidth;

    // Gentle vertical elongation for mature adult chin proportion
    y *= 1.0 + Math.pow(t, 1.25) * (0.14 * p.chinLength);

    // Taper bottom depth gently from behind ears toward chin tip (clean under-jawline plane!)
    const underJaw = smooth(-0.22, -0.92, sy);
    if (sz < 0.18) {
      // Pull rear-bottom up slightly so the jaw transitions cleanly into the neck!
      const rearLift = backMask * smooth(-0.18, -0.88, sy) * 0.085;
      y += rearLift;
      z = THREE.MathUtils.lerp(z, z * 0.58 + 0.04, underJaw * (1.0 - frontMask * 0.6));
    }

    // Subtle delicate forward chin projection
    const chinEnv = Math.exp(-Math.pow((sy + 0.88) / 0.24, 2)) * Math.exp(-Math.pow(absX / 0.36, 2)) * frontMask;
    z += chinEnv * p.chinForward * 0.5;
    // Slight soft chin rounding flat spot (prevents pointy monster tip!)
    const tipRound = Math.exp(-Math.pow((sy + 0.96) / 0.16, 2)) * Math.exp(-Math.pow(absX / 0.24, 2));
    y += tipRound * 0.018 * p.chinSoftness;
  }

  // 3. Soft subtle cheek fullness (gives cute/mature youthful 3D form from 3/4 view!)
  const cheekEnv =
    Math.exp(-Math.pow((sy + 0.20) / 0.28, 2)) *
    Math.exp(-Math.pow((absX - 0.52) / 0.28, 2)) *
    frontMask;
  x += Math.sign(sx) * cheekEnv * 0.026 * p.cheekFullness;
  z += cheekEnv * 0.022 * p.cheekFullness;

  // 4. Clean subtle flat-curved front face landing planes for 2D face projection!
  if (frontMask > 0.01) {
    // Gentle brow arc slightly proud of the eye plane
    const browEnv = Math.exp(-Math.pow((sy - 0.16) / 0.14, 2)) * Math.exp(-Math.pow(absX / 0.66, 2)) * frontMask;
    z += browEnv * p.browSlope * 0.5;

    // Very subtle eye landing zone (smooth slight recess, ZERO deep crater sockets!)
    const eyeEnv =
      Math.exp(-Math.pow((sy + 0.02) / 0.15, 2)) *
      Math.exp(-Math.pow((absX - 0.34) / 0.26, 2)) *
      frontMask;
    z -= eyeEnv * 0.020 * p.eyePlaneFlatness;

    // Refined anime/doll nose ridge (crisp subtle triangular slope in 3/4 & profile!)
    const ny = p.noseY;
    const nw = p.noseWidth;
    const bridgeT = clamp((0.10 - sy) / Math.max(0.1, 0.10 - ny), 0, 1);
    const aboveTip = sy >= ny - 0.03 ? Math.exp(-Math.pow((sy - ny) / 0.24, 2)) * (0.28 + 0.72 * bridgeT) : 0;
    const underTip = sy < ny - 0.03 ? Math.exp(-Math.pow((sy - ny) / 0.09, 2)) : 0;
    const noseV = Math.max(aboveTip, underTip);
    const noseX = Math.exp(-Math.pow(absX / nw, 2));
    z += noseV * noseX * frontMask * p.noseProjection * 0.5;

    // Soft delicate lip / muzzle plane mound (smoothly curves under nose into chin dip)
    const lipEnv = Math.exp(-Math.pow((sy + 0.52) / 0.14, 2)) * Math.exp(-Math.pow(absX / 0.32, 2)) * frontMask;
    const dipEnv = Math.exp(-Math.pow((sy + 0.69) / 0.09, 2)) * Math.exp(-Math.pow(absX / 0.28, 2)) * frontMask;
    z += (lipEnv * p.lipMound - dipEnv * p.lipMound * 0.42) * 0.5;
  }

  return [x, y, z];
}

export interface BuiltStylizedHead {
  geometry: THREE.BufferGeometry;
  bounds: { min: THREE.Vector3; max: THREE.Vector3 };
  landmarks: {
    crown: THREE.Vector3;
    chin: THREE.Vector3;
    eyeMid: THREE.Vector3;
    noseTip: THREE.Vector3;
    mouthCenter: THREE.Vector3;
    neckAnchor: THREE.Vector3;
  };
  triCount: number;
}

/**
 * Build a clean, closed, manifold rounded Quad-Sphere head geometry with
 * dedicated front-face projection UVs, smooth normals (optional subtle faceting),
 * and optional sculpted rounded stylized ears!
 */
export function buildStylizedDollHead(
  params: StylizedHeadParams = createVesperStylizedHeadParams(),
): BuiltStylizedHead {
  const N = params.subdivisions; // quads per cube face edge (e.g. 6 -> 432 head tris!)

  // 6 cube faces mapped smoothly onto a unit sphere using the equal-area Everitt/spherified mapping
  // (much more uniform quad sizes than naive normalize(cubePoint)!)
  const faces: Array<{ uAxis: [number, number, number]; vAxis: [number, number, number]; nAxis: [number, number, number] }> = [
    { uAxis: [ 1, 0, 0], vAxis: [0, 1, 0], nAxis: [ 0, 0, 1] }, // +Z front
    { uAxis: [-1, 0, 0], vAxis: [0, 1, 0], nAxis: [ 0, 0,-1] }, // -Z back
    { uAxis: [ 0, 0,-1], vAxis: [0, 1, 0], nAxis: [ 1, 0, 0] }, // +X right
    { uAxis: [ 0, 0, 1], vAxis: [0, 1, 0], nAxis: [-1, 0, 0] }, // -X left
    { uAxis: [ 1, 0, 0], vAxis: [0, 0,-1], nAxis: [ 0, 1, 0] }, // +Y top
    { uAxis: [ 1, 0, 0], vAxis: [0, 0, 1], nAxis: [ 0,-1, 0] }, // -Y bottom
  ];

  // Deduplicate shared cube-edge vertices so the whole head is 100% seamless & smooth!
  const vertMap = new Map<string, number>();
  const posArr: number[] = [];
  const uvArr: number[] = [];
  const idxArr: number[] = [];

  const getVert = (cx: number, cy: number, cz: number): number => {
    const key = `${Math.round(cx * 1000)},${Math.round(cy * 1000)},${Math.round(cz * 1000)}`;
    const existing = vertMap.get(key);
    if (existing !== undefined) return existing;

    // Smooth spherified cube mapping -> super even quads with ZERO face pinching!
    const x2 = cx * cx, y2 = cy * cy, z2 = cz * cz;
    const sx = cx * Math.sqrt(Math.max(0, 1 - y2 * 0.5 - z2 * 0.5 + (y2 * z2) / 3));
    const sy = cy * Math.sqrt(Math.max(0, 1 - z2 * 0.5 - x2 * 0.5 + (z2 * x2) / 3));
    const sz = cz * Math.sqrt(Math.max(0, 1 - x2 * 0.5 - y2 * 0.5 + (x2 * y2) / 3));

    const [px, py, pz] = sculptSpherePoint(sx, sy, sz, params);
    const id = posArr.length / 3;
    vertMap.set(key, id);
    posArr.push(px, py, pz);

    // Clean cylindrical front-face UVs (ready for direct 2D face projection with ZERO stretching!)
    const u = Math.atan2(px, Math.max(0.05, pz)) / (Math.PI * 0.85) + 0.5;
    const v = clamp((py + 0.50) / 1.0, 0, 1);
    uvArr.push(clamp(u, 0, 1), v);
    return id;
  };

  for (const f of faces) {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const u0 = (i / N) * 2 - 1;
        const u1 = ((i + 1) / N) * 2 - 1;
        const v0 = (j / N) * 2 - 1;
        const v1 = ((j + 1) / N) * 2 - 1;

        const pt = (u: number, v: number): [number, number, number] => [
          f.nAxis[0] + f.uAxis[0] * u + f.vAxis[0] * v,
          f.nAxis[1] + f.uAxis[1] * u + f.vAxis[1] * v,
          f.nAxis[2] + f.uAxis[2] * u + f.vAxis[2] * v,
        ];

        const a = getVert(...pt(u0, v0));
        const b = getVert(...pt(u1, v0));
        const c = getVert(...pt(u1, v1));
        const d = getVert(...pt(u0, v1));
        idxArr.push(a, b, c, a, c, d);
      }
    }
  }

  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setIndex(idxArr);
  geo.computeVertexNormals();

  // Optional crisp low-poly planar faceting blend (matches body's Low-Poly Faceting slider!)
  if (params.faceting > 0.05) {
    const smoothNorm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
    const triCount = idxArr.length / 3;

    const fPos = new Float32Array(triCount * 9);
    const fNorm = new Float32Array(triCount * 9);
    const fUv = new Float32Array(triCount * 6);
    const fMix = params.faceting;

    const aV = new THREE.Vector3(), bV = new THREE.Vector3(), cV = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();

    for (let t = 0; t < triCount; t++) {
      const i0 = idxArr[t * 3], i1 = idxArr[t * 3 + 1], i2 = idxArr[t * 3 + 2];
      aV.fromBufferAttribute(posAttr, i0);
      bV.fromBufferAttribute(posAttr, i1);
      cV.fromBufferAttribute(posAttr, i2);
      e1.subVectors(bV, aV);
      e2.subVectors(cV, aV);
      fn.crossVectors(e1, e2).normalize();
      const vs = [i0, i1, i2];
      for (let k = 0; k < 3; k++) {
        const vi = vs[k];
        fPos[t * 9 + k * 3] = posAttr.getX(vi);
        fPos[t * 9 + k * 3 + 1] = posAttr.getY(vi);
        fPos[t * 9 + k * 3 + 2] = posAttr.getZ(vi);
        const nx = THREE.MathUtils.lerp(smoothNorm.getX(vi), fn.x, fMix);
        const ny = THREE.MathUtils.lerp(smoothNorm.getY(vi), fn.y, fMix);
        const nz = THREE.MathUtils.lerp(smoothNorm.getZ(vi), fn.z, fMix);
        const nl = Math.hypot(nx, ny, nz) || 1;
        fNorm[t * 9 + k * 3] = nx / nl;
        fNorm[t * 9 + k * 3 + 1] = ny / nl;
        fNorm[t * 9 + k * 3 + 2] = nz / nl;
        fUv[t * 6 + k * 2] = uvAttr.getX(vi);
        fUv[t * 6 + k * 2 + 1] = uvAttr.getY(vi);
      }
    }
    const nonIdx = new THREE.BufferGeometry();
    nonIdx.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    nonIdx.setAttribute('normal', new THREE.BufferAttribute(fNorm, 3));
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(fUv, 2));
    geo.dispose();
    geo = nonIdx;
  }

  // Optional clean sculpted rounded ears merged neatly at eye->nose height!
  if (params.showEars) {
    const earGeos: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      const eGeo = new THREE.SphereGeometry(0.088 * params.earScale, 10, 8);
      const ep = eGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < ep.count; i++) {
        let ex = ep.getX(i);
        let ey = ep.getY(i);
        let ez = ep.getZ(i);
        // Flatten gently like a real stylized ear shell angled slightly backward
        ex *= 0.42;
        ey *= 1.18;
        ez *= 0.72;
        // Slight outward flare at upper helix
        if (ey > 0) ex += side * ey * 0.16;
        ep.setXYZ(
          i,
          side * (params.craniumWidth * 0.475) + ex,
          -0.065 + ey,
          -0.045 + ez,
        );
      }
      eGeo.computeVertexNormals();
      // Convert to match indexed/non-indexed format of main geo
      earGeos.push(geo.index ? eGeo : eGeo.toNonIndexed());
    }
    geo = mergeSimpleGeos([geo, ...earGeos]);
    for (const eg of earGeos) eg.dispose();
  }

  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const bounds = {
    min: geo.boundingBox!.min.clone(),
    max: geo.boundingBox!.max.clone(),
  };

  const nosePt = sculptSpherePoint(0, params.noseY, 1, params);
  const mouthPt = sculptSpherePoint(0, -0.52, 0.86, params);
  const eyePt = sculptSpherePoint(0, -0.02, 1, params);
  const chinPt = sculptSpherePoint(0, -0.98, 0.25, params);

  const triCount = geo.index
    ? geo.index.count / 3
    : geo.attributes.position.count / 3;

  return {
    geometry: geo,
    bounds,
    landmarks: {
      crown: new THREE.Vector3(0, bounds.max.y, 0),
      chin: new THREE.Vector3(chinPt[0], bounds.min.y, chinPt[2]),
      eyeMid: new THREE.Vector3(0, eyePt[1], eyePt[2]),
      noseTip: new THREE.Vector3(0, nosePt[1], nosePt[2]),
      mouthCenter: new THREE.Vector3(0, mouthPt[1], mouthPt[2]),
      // Base of the skull where the MPFB2 neck cylinder plugs in cleanly!
      neckAnchor: new THREE.Vector3(0, bounds.min.y * 0.62, -0.06),
    },
    triCount: Math.round(triCount),
  };
}

function mergeSimpleGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const isIndexed = Boolean(geos[0].index);
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    if (isIndexed && g.index) totalIdx += g.index.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const idx = isIndexed ? new Uint32Array(totalIdx) : null;

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute;
    const vc = p.count;
    for (let i = 0; i < vc; i++) {
      pos[(vOff + i) * 3] = p.getX(i);
      pos[(vOff + i) * 3 + 1] = p.getY(i);
      pos[(vOff + i) * 3 + 2] = p.getZ(i);
      norm[(vOff + i) * 3] = n ? n.getX(i) : 0;
      norm[(vOff + i) * 3 + 1] = n ? n.getY(i) : 1;
      norm[(vOff + i) * 3 + 2] = n ? n.getZ(i) : 0;
      uv[(vOff + i) * 2] = u ? u.getX(i) : 0.5;
      uv[(vOff + i) * 2 + 1] = u ? u.getY(i) : 0.5;
    }
    if (idx && g.index) {
      const ia = g.index.array;
      for (let i = 0; i < ia.length; i++) idx[iOff + i] = ia[i] + vOff;
      iOff += ia.length;
    }
    vOff += vc;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (idx) out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
