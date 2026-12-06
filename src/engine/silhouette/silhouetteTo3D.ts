import * as THREE from 'three';

export interface SilhouetteSlice {
  yNorm: number; // 0 (bottom) to 1 (top)
  spans: Array<{ xMin: number; xMax: number }>; // normalized -0.5..+0.5
}

export interface ReconstructedParts {
  head: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  pelvis: THREE.BufferGeometry;
  upperArmL: THREE.BufferGeometry;
  upperArmR: THREE.BufferGeometry;
  upperLegL: THREE.BufferGeometry;
  upperLegR: THREE.BufferGeometry;
}

/**
 * Extracts horizontal silhouette spans from an ImageData (auto-detecting dark-on-light or light-on-dark).
 */
export function extractSilhouetteSlices(
  imageData: ImageData,
  numSlices = 24,
): SilhouetteSlice[] {
  const { width, height, data } = imageData;

  // Sample border pixels to determine background brightness
  let borderSum = 0;
  let borderCount = 0;
  for (let x = 0; x < width; x += Math.max(1, Math.floor(width / 16))) {
    const topIdx = x * 4;
    const botIdx = ((height - 1) * width + x) * 4;
    borderSum += (data[topIdx] + data[topIdx + 1] + data[topIdx + 2]) / 3;
    borderSum += (data[botIdx] + data[botIdx + 1] + data[botIdx + 2]) / 3;
    borderCount += 2;
  }
  const bgLuma = borderCount > 0 ? borderSum / borderCount : 255;
  const darkOnLight = bgLuma > 128;

  const isForeground = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const a = data[idx + 3];
    if (a < 64) return false;
    const luma = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
    return darkOnLight ? luma < bgLuma - 45 : luma > bgLuma + 45;
  };

  // Find tight foreground bounding box
  let minX = width, maxX = 0, minY = height, maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isForeground(x, y)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return [];
  }

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const centerX = (minX + maxX) * 0.5;
  const slices: SilhouetteSlice[] = [];

  for (let i = 0; i < numSlices; i++) {
    const yNorm = i / (numSlices - 1);
    // y=0 is bottom (maxY), y=1 is top (minY)
    const py = Math.round(maxY - yNorm * (boxH - 1));
    const spans: Array<{ xMin: number; xMax: number }> = [];

    let inSpan = false;
    let spanStart = 0;
    for (let px = minX; px <= maxX; px++) {
      const fg = isForeground(px, py);
      if (fg && !inSpan) {
        inSpan = true;
        spanStart = px;
      } else if (!fg && inSpan) {
        inSpan = false;
        if (px - spanStart >= 2) {
          spans.push({
            xMin: (spanStart - centerX) / boxW,
            xMax: (px - 1 - centerX) / boxW,
          });
        }
      }
    }
    if (inSpan) {
      spans.push({
        xMin: (spanStart - centerX) / boxW,
        xMax: (maxX - centerX) / boxW,
      });
    }

    slices.push({ yNorm, spans });
  }

  return slices;
}

/**
 * Lofts a low-poly 8-sided (octagonal) 3D hull from a vertical profile of (y, centerX, radiusX, radiusZ).
 */
function loftProfile(
  profile: Array<{ y: number; cx: number; rx: number; rz: number }>,
  sides = 8,
): THREE.BufferGeometry {
  if (profile.length < 2) {
    return new THREE.BoxGeometry(0.12, 0.2, 0.12);
  }

  const positions: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  const ringPoints = (p: { y: number; cx: number; rx: number; rz: number }) => {
    const pts: number[][] = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      pts.push([p.cx + Math.cos(ang) * p.rx, p.y, Math.sin(ang) * p.rz]);
    }
    return pts;
  };

  const rings = profile.map(ringPoints);

  // Side quads
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let s = 0; s < sides; s++) {
      const next = (s + 1) % sides;
      pushTri(r0[s], r0[next], r1[next]);
      pushTri(r0[s], r1[next], r1[s]);
    }
  }

  // Bottom & Top caps
  const botCenter = [profile[0].cx, profile[0].y, 0];
  const topCenter = [profile[profile.length - 1].cx, profile[profile.length - 1].y, 0];
  for (let s = 0; s < sides; s++) {
    const next = (s + 1) % sides;
    pushTri(botCenter, rings[0][next], rings[0][s]);
    pushTri(topCenter, rings[rings.length - 1][s], rings[rings.length - 1][next]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Reconstructs modular rigged 3D parts from extracted 2D silhouette slices.
 * Parts are centered at their local bone socket origins so they animate cleanly on the canonical 19-bone rig.
 */
export function buildPartsFromSilhouetteSlices(slices: SilhouetteSlice[]): ReconstructedParts {
  const pickCentralSpan = (spans: Array<{ xMin: number; xMax: number }>) => {
    if (spans.length === 0) return null;
    return spans.reduce((best, s) => {
      const cBest = Math.abs((best.xMin + best.xMax) * 0.5);
      const cCur = Math.abs((s.xMin + s.xMax) * 0.5);
      return cCur < cBest ? s : best;
    });
  };

  const charHeight = 1.82;
  const charWidth = 0.85;

  const buildRegion = (
    yStart: number,
    yEnd: number,
    targetHeight: number,
    depthRatio: number,
    selector: (spans: Array<{ xMin: number; xMax: number }>) => { xMin: number; xMax: number } | null,
    fallbackRx: number,
  ) => {
    const regionSlices = slices.filter((s) => s.yNorm >= yStart && s.yNorm <= yEnd);
    const profile: Array<{ y: number; cx: number; rx: number; rz: number }> = [];

    for (const s of regionSlices) {
      const span = selector(s.spans);
      const t = (s.yNorm - yStart) / Math.max(0.001, yEnd - yStart);
      const y = (t - 0.5) * targetHeight;
      if (span) {
        const rx = Math.max(0.035, ((span.xMax - span.xMin) * charWidth) * 0.5);
        profile.push({ y, cx: 0, rx, rz: rx * depthRatio });
      } else {
        profile.push({ y, cx: 0, rx: fallbackRx, rz: fallbackRx * depthRatio });
      }
    }

    if (profile.length < 2) {
      return loftProfile([
        { y: -targetHeight * 0.5, cx: 0, rx: fallbackRx, rz: fallbackRx * depthRatio },
        { y: targetHeight * 0.5, cx: 0, rx: fallbackRx * 0.9, rz: fallbackRx * 0.9 * depthRatio },
      ]);
    }
    return loftProfile(profile, 8);
  };

  const head = buildRegion(0.80, 0.98, 0.24, 0.95, pickCentralSpan, 0.09);
  const torso = buildRegion(0.50, 0.80, 0.48, 0.68, pickCentralSpan, 0.16);
  const pelvis = buildRegion(0.40, 0.51, 0.24, 0.72, pickCentralSpan, 0.14);

  const pickSide = (side: 'L' | 'R') => (spans: Array<{ xMin: number; xMax: number }>) => {
    const filtered = spans.filter((s) => ((s.xMin + s.xMax) * 0.5) * (side === 'L' ? 1 : -1) > 0.04);
    if (filtered.length > 0) {
      return side === 'L' ? filtered[filtered.length - 1] : filtered[0];
    }
    return null;
  };

  const upperArmL = buildRegion(0.52, 0.76, 0.42, 0.95, pickSide('L'), 0.055);
  const upperArmR = buildRegion(0.52, 0.76, 0.42, 0.95, pickSide('R'), 0.055);
  const upperLegL = buildRegion(0.02, 0.42, 0.72 * (charHeight / 1.82), 0.95, pickSide('L'), 0.065);
  const upperLegR = buildRegion(0.02, 0.42, 0.72 * (charHeight / 1.82), 0.95, pickSide('R'), 0.065);

  return {
    head,
    torso,
    pelvis,
    upperArmL,
    upperArmR,
    upperLegL,
    upperLegR,
  };
}
