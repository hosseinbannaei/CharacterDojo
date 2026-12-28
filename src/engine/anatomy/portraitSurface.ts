import * as THREE from 'three';
import type { AnatomyPack } from './anatomyData';
import type { EvaluatedAnatomy } from './anatomyBuilder';
import { PORTRAIT_MASK_DEFAULTS } from './anatomySchema';

// Welded HM08 indices, independent of UV seams and render LOD.
export const portraitPins = {
  inner: 6850, outer: 6809, upper: 7774, lower: 7787,
  mouth: 468, corner: 7129, forehead: 5320,
};

export interface PortraitSurfaceOptions {
  /** 0 = smooth continuous covering, 50 = balanced conformity, 100 = skin-tight conformity. */
  maskTightness?: number;
  /** Independent DynamicFace artwork surface clearance in millimeters (0..5, default 1.0). */
  maskClearanceMm?: number;
}

export function createPortraitSurface(
  pack: AnatomyPack,
  anatomy: EvaluatedAnatomy,
  head: Uint8Array,
  masked: boolean,
  options?: PortraitSurfaceOptions,
) {
  const pos = anatomy.bodyPositions;
  const point = (id: number) => new THREE.Vector3().fromArray(pos, id * 3);
  const center = anatomy.landmarks.headCenter.clone();
  center.y = (point(portraitPins.upper).y + point(portraitPins.lower).y) / 2 - 0.005;
  const vertices: number[] = [];
  const indices: number[] = [];
  const remap = new Map<number, number>();
  const quads = pack.bodyQuadsWeld;
  const localNeighbors: Set<number>[] = [];

  for (let q = 0; q < quads.length; q += 4) {
    if (!head[quads[q]]) continue;
    const ids: number[] = [];
    for (let j = q; j < q + 4; j++) {
      const id = quads[j];
      if (!remap.has(id)) {
        remap.set(id, vertices.length / 3);
        vertices.push(...point(id).sub(center).toArray());
        localNeighbors.push(new Set());
      }
      ids.push(remap.get(id)!);
    }
    for (let k = 0; k < 4; k++) {
      const a = ids[k];
      const b = ids[(k + 1) & 3];
      localNeighbors[a].add(b);
      localNeighbors[b].add(a);
    }
    indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
  }

  let cover: THREE.BufferGeometry | undefined;
  if (masked) {
    const tightnessPct = THREE.MathUtils.clamp(
      options?.maskTightness ?? PORTRAIT_MASK_DEFAULTS.tightness,
      0,
      100,
    );
    const t = tightnessPct / 100; // 0 = smooth continuous covering, 1 = skin-tight conformity
    const smoothness = 1 - t;
    const clearanceMm = THREE.MathUtils.clamp(
      options?.maskClearanceMm ?? PORTRAIT_MASK_DEFAULTS.clearanceMm,
      0,
      5,
    );

    const start = vertices.length / 3;
    const offset = indices.length;
    const eye = point(portraitPins.upper).lerp(point(portraitPins.lower), 0.5).sub(center);
    const corner = point(portraitPins.corner);
    const lip = point(portraitPins.mouth).sub(center);
    const nose = anatomy.landmarks.noseTip.clone().sub(center);
    const width = Math.max(0.015, point(portraitPins.outer).x - point(portraitPins.inner).x);

    // 1. Controlled anatomical smoothing over the front facial covering (smoothness = 1 - tightness).
    // At 0% tightness: smooth continuous facial mask concealing orbital, eyelid, and mouth depressions.
    // At 50% tightness: balanced anatomical conformity.
    // At 100% tightness: zero extra smoothing on surrounding skin (skin-tight conformity).
    const body = anatomy.bodyGeometry;
    const bp = body.getAttribute('position') as THREE.BufferAttribute;
    const bn = body.getAttribute('normal') as THREE.BufferAttribute;
    const rest = body.getAttribute('aRestPos') as THREE.BufferAttribute;

    if (smoothness > 0.005) {
      const origVerts = new Float32Array(vertices);
      const curVerts = new Float32Array(vertices);
      const nextVerts = new Float32Array(vertices);
      const smoothWeights = new Float32Array(start);

      const faceSpanX = Math.max(0.068, Math.abs(eye.x) + width * 1.45);
      const faceTopY = eye.y + width * 1.65;
      const faceBotY = lip.y - 0.048;

      for (let i = 0; i < start; i++) {
        const vx = origVerts[i * 3];
        const vy = origVerts[i * 3 + 1];
        const vz = origVerts[i * 3 + 2];
        // Continuous boundary blend: fade smoothly to 0 toward ears, hairline, jawline, and back of head.
        const frontMask = THREE.MathUtils.smoothstep(vz, 0.008, 0.046);
        const sideMask = 1 - THREE.MathUtils.smoothstep(Math.abs(vx), faceSpanX * 0.62, faceSpanX * 1.05);
        const topMask = 1 - THREE.MathUtils.smoothstep(vy, faceTopY * 0.65, faceTopY * 1.15);
        const botMask = THREE.MathUtils.smoothstep(vy, faceBotY, lip.y - 0.012);
        let w = frontMask * sideMask * topMask * botMask;
        if (w <= 0.001) continue;

        // Emphasize orbital sockets, eyelids, under-eye hollows, and mouth depression;
        // gently preserve nose tip volume at medium tightness while still smoothing strongly at 0%.
        const eyeDist = Math.hypot((Math.abs(vx) - Math.abs(eye.x)) / (width * 1.25), (vy - eye.y) / (width * 0.95));
        const mouthDist = Math.hypot(vx / (Math.abs(corner.x) * 1.9), (vy - lip.y) / 0.032);
        const orbitalBoost = 1 - THREE.MathUtils.smoothstep(eyeDist, 0.45, 1.25);
        const mouthBoost = 1 - THREE.MathUtils.smoothstep(mouthDist, 0.40, 1.25);
        const noseDist = Math.hypot((vx - nose.x) / 0.018, (vy - nose.y) / 0.022);
        const nosePreserve = (1 - THREE.MathUtils.smoothstep(noseDist, 0.35, 1.05)) * (0.45 + 0.35 * t);

        w *= THREE.MathUtils.clamp(0.52 + 0.48 * Math.max(orbitalBoost, mouthBoost) - nosePreserve * 0.45, 0.15, 1.0);
        smoothWeights[i] = w;
      }

      // Iterative damped Laplacian smoothing on the welded head topology (volume-friendly in Z).
      const iterations = 16;
      const lambda = 0.52;
      for (let iter = 0; iter < iterations; iter++) {
        nextVerts.set(curVerts);
        for (let i = 0; i < start; i++) {
          const w = smoothWeights[i];
          if (w <= 0.001) continue;
          const nbrs = localNeighbors[i];
          if (nbrs.size < 2) continue;
          let ax = 0, ay = 0, az = 0;
          for (const ni of nbrs) {
            ax += curVerts[ni * 3];
            ay += curVerts[ni * 3 + 1];
            az += curVerts[ni * 3 + 2];
          }
          const inv = 1 / nbrs.size;
          const step = lambda * w;
          nextVerts[i * 3] = curVerts[i * 3] + (ax * inv - curVerts[i * 3]) * step * 0.45;
          nextVerts[i * 3 + 1] = curVerts[i * 3 + 1] + (ay * inv - curVerts[i * 3 + 1]) * step * 0.45;
          nextVerts[i * 3 + 2] = curVerts[i * 3 + 2] + (az * inv - curVerts[i * 3 + 2]) * step;
        }
        curVerts.set(nextVerts);
      }

      // Blend welded head vertices smoothly by `smoothness` (0 at 100% tightness, 1 at 0% tightness).
      // Also pull concave eye-socket/mouth hollows slightly forward at very low tightness for a clean shell.
      const smoothCurve = Math.pow(smoothness, 0.92);
      for (let i = 0; i < start; i++) {
        const w = smoothWeights[i] * smoothCurve;
        if (w <= 0.0005) continue;
        vertices[i * 3] = THREE.MathUtils.lerp(origVerts[i * 3], curVerts[i * 3], smoothCurve);
        vertices[i * 3 + 1] = THREE.MathUtils.lerp(origVerts[i * 3 + 1], curVerts[i * 3 + 1], smoothCurve);
        const baseZ = origVerts[i * 3 + 2];
        const smoothedZ = curVerts[i * 3 + 2];
        // Slight outward fill only where smoothing pulls forward (fills depressions without shrinking cranium).
        const dz = smoothedZ - baseZ;
        vertices[i * 3 + 2] = baseZ + dz * smoothCurve + Math.max(0, dz) * 0.12 * smoothCurve * smoothCurve;
      }

      // Compute smooth normals on the deformed local head mesh and transfer deltas + normals
      // onto `anatomy.bodyGeometry` (works seamlessly across Base, LOD, and CC1 subdivided meshes!).
      const tempGeo = new THREE.BufferGeometry();
      tempGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      tempGeo.setIndex(indices);
      tempGeo.computeVertexNormals();
      const tempNorm = tempGeo.getAttribute('normal') as THREE.BufferAttribute;

      const gridN = 64;
      const gMinX = -faceSpanX * 1.1;
      const gMaxX = faceSpanX * 1.1;
      const gMinY = faceBotY - 0.01;
      const gMaxY = faceTopY * 1.2;
      const gSpanX = Math.max(0.01, gMaxX - gMinX);
      const gSpanY = Math.max(0.01, gMaxY - gMinY);
      const invGX = (gridN - 1) / gSpanX;
      const invGY = (gridN - 1) / gSpanY;

      const deltaGrid = new Float32Array(gridN * gridN * 4); // dx, dy, dz, weight
      const normGrid = new Float32Array(gridN * gridN * 3);
      const zGrid = new Float32Array(gridN * gridN);
      zGrid.fill(-Infinity);

      for (let tri = 0; tri < indices.length; tri += 3) {
        const i0 = indices[tri], i1 = indices[tri + 1], i2 = indices[tri + 2];
        const x0 = origVerts[i0 * 3], y0 = origVerts[i0 * 3 + 1], z0 = origVerts[i0 * 3 + 2];
        const x1 = origVerts[i1 * 3], y1 = origVerts[i1 * 3 + 1], z1 = origVerts[i1 * 3 + 2];
        const x2 = origVerts[i2 * 3], y2 = origVerts[i2 * 3 + 1], z2 = origVerts[i2 * 3 + 2];
        if (z0 < 0.004 && z1 < 0.004 && z2 < 0.004) continue;
        const e1x = x1 - x0, e1y = y1 - y0;
        const e2x = x2 - x0, e2y = y2 - y0;
        const area2 = e1x * e2y - e1y * e2x;
        if (area2 <= 1e-10) continue;

        const ixMin = Math.max(0, Math.floor(Math.min(x0, x1, x2) * invGX - gMinX * invGX));
        const ixMax = Math.min(gridN - 1, Math.ceil(Math.max(x0, x1, x2) * invGX - gMinX * invGX));
        const iyMin = Math.max(0, Math.floor(Math.min(y0, y1, y2) * invGY - gMinY * invGY));
        const iyMax = Math.min(gridN - 1, Math.ceil(Math.max(y0, y1, y2) * invGY - gMinY * invGY));
        if (ixMin > ixMax || iyMin > iyMax) continue;

        const invA = 1 / area2;
        for (let iy = iyMin; iy <= iyMax; iy++) {
          const py = gMinY + (iy / (gridN - 1)) * gSpanY;
          for (let ix = ixMin; ix <= ixMax; ix++) {
            const px = gMinX + (ix / (gridN - 1)) * gSpanX;
            const w1 = ((px - x0) * e2y - (py - y0) * e2x) * invA;
            const w2 = (e1x * (py - y0) - e1y * (px - x0)) * invA;
            const w0 = 1 - w1 - w2;
            if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
            const z = w0 * z0 + w1 * z1 + w2 * z2;
            const pix = iy * gridN + ix;
            if (z <= zGrid[pix]) continue;
            zGrid[pix] = z;

            const off = pix * 4;
            deltaGrid[off] = w0 * (vertices[i0 * 3] - x0) + w1 * (vertices[i1 * 3] - x1) + w2 * (vertices[i2 * 3] - x2);
            deltaGrid[off + 1] = w0 * (vertices[i0 * 3 + 1] - y0) + w1 * (vertices[i1 * 3 + 1] - y1) + w2 * (vertices[i2 * 3 + 1] - y2);
            deltaGrid[off + 2] = w0 * (vertices[i0 * 3 + 2] - z0) + w1 * (vertices[i1 * 3 + 2] - z1) + w2 * (vertices[i2 * 3 + 2] - z2);
            deltaGrid[off + 3] = w0 * smoothWeights[i0] + w1 * smoothWeights[i1] + w2 * smoothWeights[i2];

            const noff = pix * 3;
            const nx = w0 * tempNorm.getX(i0) + w1 * tempNorm.getX(i1) + w2 * tempNorm.getX(i2);
            const ny = w0 * tempNorm.getY(i0) + w1 * tempNorm.getY(i1) + w2 * tempNorm.getY(i2);
            const nz = w0 * tempNorm.getZ(i0) + w1 * tempNorm.getZ(i1) + w2 * tempNorm.getZ(i2);
            const nl = Math.hypot(nx, ny, nz) || 1;
            normGrid[noff] = nx / nl;
            normGrid[noff + 1] = ny / nl;
            normGrid[noff + 2] = nz / nl;
          }
        }
      }
      tempGeo.dispose();

      // Apply bilinear displacement + smooth normal blend to front facial vertices of `anatomy.bodyGeometry`.
      for (let i = 0; i < bp.count; i++) {
        const lx = bp.getX(i) - center.x;
        const ly = bp.getY(i) - center.y;
        const lz = bp.getZ(i) - center.z;
        if (lz < 0.008 || lx < gMinX || lx > gMaxX || ly < gMinY || ly > gMaxY) continue;
        const fx = (lx - gMinX) * invGX;
        const fy = (ly - gMinY) * invGY;
        const ix0 = Math.min(gridN - 2, Math.max(0, Math.floor(fx)));
        const iy0 = Math.min(gridN - 2, Math.max(0, Math.floor(fy)));
        const tx = fx - ix0;
        const ty = fy - iy0;

        const p00 = iy0 * gridN + ix0;
        const p10 = p00 + 1;
        const p01 = p00 + gridN;
        const p11 = p01 + 1;
        if (zGrid[p00] === -Infinity || zGrid[p10] === -Infinity || zGrid[p01] === -Infinity || zGrid[p11] === -Infinity) continue;

        const b00 = (1 - tx) * (1 - ty);
        const b10 = tx * (1 - ty);
        const b01 = (1 - tx) * ty;
        const b11 = tx * ty;

        const sw = deltaGrid[p00 * 4 + 3] * b00 + deltaGrid[p10 * 4 + 3] * b10 + deltaGrid[p01 * 4 + 3] * b01 + deltaGrid[p11 * 4 + 3] * b11;
        if (sw <= 0.001) continue;

        const dx = deltaGrid[p00 * 4] * b00 + deltaGrid[p10 * 4] * b10 + deltaGrid[p01 * 4] * b01 + deltaGrid[p11 * 4] * b11;
        const dy = deltaGrid[p00 * 4 + 1] * b00 + deltaGrid[p10 * 4 + 1] * b10 + deltaGrid[p01 * 4 + 1] * b01 + deltaGrid[p11 * 4 + 1] * b11;
        const dz = deltaGrid[p00 * 4 + 2] * b00 + deltaGrid[p10 * 4 + 2] * b10 + deltaGrid[p01 * 4 + 2] * b01 + deltaGrid[p11 * 4 + 2] * b11;

        const nx = bp.getX(i) + dx;
        const ny = bp.getY(i) + dy;
        const nz = bp.getZ(i) + dz;
        bp.setXYZ(i, nx, ny, nz);
        rest.setXYZ(i, nx, ny, nz);

        const gnx = normGrid[p00 * 3] * b00 + normGrid[p10 * 3] * b10 + normGrid[p01 * 3] * b01 + normGrid[p11 * 3] * b11;
        const gny = normGrid[p00 * 3 + 1] * b00 + normGrid[p10 * 3 + 1] * b10 + normGrid[p01 * 3 + 1] * b01 + normGrid[p11 * 3 + 1] * b11;
        const gnz = normGrid[p00 * 3 + 2] * b00 + normGrid[p10 * 3 + 2] * b10 + normGrid[p01 * 3 + 2] * b01 + normGrid[p11 * 3 + 2] * b11;
        const nBlend = THREE.MathUtils.clamp(sw * smoothCurve, 0, 1);
        const n = new THREE.Vector3().fromBufferAttribute(bn, i).lerp(new THREE.Vector3(gnx, gny, gnz), nBlend).normalize();
        bn.setXYZ(i, n.x, n.y, n.z);
      }
    }

    // 2. Fit a continuous elliptical quadratic bridge across each physical opening (eyes + mouth).
    // Tightness controls bridge span, curvature, and transition tightness while ALWAYS keeping
    // the openings completely sealed without exposed holes, rectangular edges, or z-fighting.
    const patchNormals: number[] = [];
    function bridge(
      cx: number,
      cy: number,
      cz: number,
      rx: number,
      ry: number,
      curvature: number,
      vertical: number,
      fadeInner: number,
      fadeOuter: number,
    ) {
      const slope = cx ? -0.36 * Math.sign(cx) : 0;
      const depth = (x: number, y: number) => cz + slope * x - curvature * x * x - vertical * y * y;
      const normal = (x: number, y: number) =>
        new THREE.Vector3(2 * curvature * x - slope, 2 * vertical * y, 1).normalize();
      function fit(x: number, y: number, z: number) {
        if (z < cz - 0.028) return 0;
        return 1 - THREE.MathUtils.smoothstep(Math.hypot(x / rx, y / ry), fadeInner, fadeOuter);
      }
      for (let i = 0; i < bp.count; i++) {
        const x = bp.getX(i) - center.x - cx;
        const y = bp.getY(i) - center.y - cy;
        const weight = fit(x, y, bp.getZ(i) - center.z);
        if (!weight) continue;
        const nz = THREE.MathUtils.lerp(bp.getZ(i), center.z + depth(x, y), weight);
        bp.setZ(i, nz);
        rest.setZ(i, nz);
        const n = new THREE.Vector3().fromBufferAttribute(bn, i).lerp(normal(x, y), weight).normalize();
        bn.setXYZ(i, n.x, n.y, n.z);
      }
      for (let i = 0; i < start * 3; i += 3) {
        const x = vertices[i] - cx;
        const y = vertices[i + 1] - cy;
        const z = vertices[i + 2];
        vertices[i + 2] = THREE.MathUtils.lerp(z, depth(x, y), fit(x, y, z));
      }
      // Elliptical grid cap whose rim tucks smoothly underneath the blended surrounding skin.
      const nx = 32, ny = 18;
      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) {
          const u = (2 * i) / nx - 1;
          const v = (2 * j) / ny - 1;
          // Map square grid onto a smooth elliptical disk to avoid corner protrusion
          const sx = u * Math.sqrt(Math.max(0, 1 - 0.5 * v * v));
          const sy = v * Math.sqrt(Math.max(0, 1 - 0.5 * u * u));
          const x = sx * rx * 0.80;
          const y = sy * ry * 0.76;
          const rad = Math.hypot(sx, sy);
          const edge = THREE.MathUtils.smoothstep(rad, 0.80, 1.0);
          const nIdx = vertices.length / 3;
          vertices.push(cx + x, cy + y, depth(x, y) + 0.00028 - 0.0095 * edge);
          patchNormals.push(...normal(x, y).toArray());
          if (i && j) indices.push(nIdx - nx - 2, nIdx - nx - 1, nIdx, nIdx - nx - 2, nIdx, nIdx - 1);
        }
      }
    }

    // Eye bridge parameters interpolated smoothly with tightness t (0 = broad smooth, 1 = tight anatomical)
    const eyeRx = width * THREE.MathUtils.lerp(1.06, 0.68, t);
    const eyeRy = width * THREE.MathUtils.lerp(0.84, 0.46, t);
    const eyeCz = eye.z + THREE.MathUtils.lerp(0.0046, 0.0022, t);
    const eyeCurvX = THREE.MathUtils.lerp(4.4, 8.2, t);
    const eyeCurvY = THREE.MathUtils.lerp(2.0, 5.2, t);
    const eyeFadeIn = THREE.MathUtils.lerp(0.66, 0.76, t);
    const eyeFadeOut = THREE.MathUtils.lerp(1.32, 1.16, t);
    for (const side of [-1, 1]) {
      bridge(side * eye.x, eye.y, eyeCz, eyeRx, eyeRy, eyeCurvX, eyeCurvY, eyeFadeIn, eyeFadeOut);
    }

    // Mouth bridge parameters interpolated smoothly with tightness t.
    // Keep the vertical span tight and slightly recessed into the lip parting at high tightness
    // so the 90° profile preserves natural lip contour without bulging outward.
    const mouthRx = Math.abs(corner.x) * THREE.MathUtils.lerp(1.68, 1.12, t);
    const mouthRy = THREE.MathUtils.lerp(0.0195, 0.0068, t);
    const mouthCz = lip.z + THREE.MathUtils.lerp(0.0010, -0.0016, t);
    const mouthCurvX = THREE.MathUtils.lerp(8.0, 12.5, t);
    const mouthCurvY = THREE.MathUtils.lerp(7.5, 11.5, t);
    const mouthFadeIn = THREE.MathUtils.lerp(0.64, 0.72, t);
    const mouthFadeOut = THREE.MathUtils.lerp(1.28, 1.12, t);
    bridge(0, lip.y, mouthCz, mouthRx, mouthRy, mouthCurvX, mouthCurvY, mouthFadeIn, mouthFadeOut);

    bp.needsUpdate = true;
    bn.needsUpdate = true;
    rest.needsUpdate = true;

    cover = new THREE.BufferGeometry();
    cover.setAttribute('position', new THREE.Float32BufferAttribute(vertices.slice(start * 3), 3));
    cover.setIndex(indices.slice(offset).map((i) => i - start));
    cover.translate(center.x, center.y, center.z);
    cover.setAttribute('normal', new THREE.Float32BufferAttribute(patchNormals, 3));
    cover.setAttribute('aRestPos', cover.getAttribute('position').clone());
    const count = vertices.length / 3 - start;
    const bone = pack.boneIndexByName.get('head')!;
    const ids = new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4);
    const weights = new THREE.Float32BufferAttribute(new Float32Array(count * 4), 4);
    for (let i = 0; i < count; i++) {
      ids.setX(i, bone);
      weights.setX(i, 1);
    }
    cover.setAttribute('skinIndex', ids);
    cover.setAttribute('skinWeight', weights);

    // 3. Apply independent surface clearance (in millimeters) to the DynamicFace projection anchor
    // geometry without moving the visible skin/cover mesh! Default 1.0 mm = crisp zero-z-fight fit.
    const anchorGeo = new THREE.BufferGeometry();
    anchorGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    anchorGeo.setIndex(indices);
    anchorGeo.computeVertexNormals();
    const clearanceDeltaMeters = (clearanceMm - PORTRAIT_MASK_DEFAULTS.clearanceMm) * 0.001;
    // Clamp minimum delta at -0.45mm so 0.0mm sits tightly on the mask without sinking into skin
    const effClearance = Math.max(-0.00045, clearanceDeltaMeters);
    if (Math.abs(effClearance) > 1e-6) {
      const ap = anchorGeo.getAttribute('position') as THREE.BufferAttribute;
      const an = anchorGeo.getAttribute('normal') as THREE.BufferAttribute;
      for (let i = 0; i < ap.count; i++) {
        const z = ap.getZ(i);
        const frontW = THREE.MathUtils.smoothstep(z, 0.004, 0.032);
        if (frontW <= 0.001) continue;
        const d = effClearance * frontW;
        ap.setXYZ(
          i,
          ap.getX(i) + an.getX(i) * d,
          ap.getY(i) + an.getY(i) * d,
          z + an.getZ(i) * d,
        );
      }
      ap.needsUpdate = true;
    }
    return { center, geometry: anchorGeo, cover };
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { center, geometry, cover };
}
