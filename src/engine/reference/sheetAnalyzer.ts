import { animeHeroineHeadRecipe, headRecipeSchema, type HeadRecipe } from '../head/headRecipe';
import { ProportionsSchema, type ProportionsConfig } from '../schema/characterSchema';

export interface SheetImageLike {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface HeadContourSample {
  /** 0 = crown, 1 = chin */
  t: number;
  minNorm: number;
  maxNorm: number;
  widthNorm: number;
}

export interface AnalyzedPanel {
  index: number;
  kind: 'front' | 'side';
  facing: 'front' | 'left' | 'right';
  box: { left: number; top: number; width: number; height: number };
  headHeightPx: number;
  headsPerBody: number;
  symmetryScore: number;
  landmarksY: {
    crown: number;
    chin: number;
    shoulder: number;
    waist: number;
    hip: number;
    ankle: number;
  };
  headContours: HeadContourSample[];
  /** Normalized foreground mask preview (panel-local width x height RGBA) */
  silhouettePreview: { width: number; height: number; data: Uint8ClampedArray };
  /** Full-color cropped head reference (head-local width x height RGBA) for Blender-style ortho overlay */
  headReferenceCrop: { width: number; height: number; data: Uint8ClampedArray };
}

export interface SheetPalette {
  hair: string;
  skin: string;
  primaryGarment: string;
  secondaryGarment: string;
  accent: string;
}

export interface CharacterSheetAnalysis {
  panels: AnalyzedPanel[];
  proportions: ProportionsConfig;
  headRecipe: HeadRecipe;
  palette: SheetPalette;
  warnings: string[];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function sampleBorderRgb(img: SheetImageLike): [number, number, number] {
  const { width, height, data } = img;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));
  const push = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    if (data[i + 3] > 20) {
      rs.push(data[i]);
      gs.push(data[i + 1]);
      bs.push(data[i + 2]);
    }
  };
  for (let x = 0; x < width; x += stepX) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    push(0, y);
    push(width - 1, y);
  }
  if (!rs.length) return [255, 255, 255];
  const mid = (arr: number[]) => {
    arr.sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)];
  };
  return [mid(rs), mid(gs), mid(bs)];
}

/** Splits an image (single figure or multi-view turnaround character sheet) into foreground panels. */
export function analyzeCharacterSheet(image: SheetImageLike): CharacterSheetAnalysis {
  const { width, height, data } = image;
  const warnings: string[] = [];
  const [bgR, bgG, bgB] = sampleBorderRgb(image);

  const mask = new Uint8Array(width * height);
  const colCounts = new Int32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];
      if (a < 48) continue;
      const dr = data[idx] - bgR;
      const dg = data[idx + 1] - bgG;
      const db = data[idx + 2] - bgB;
      const dist = Math.hypot(dr, dg, db);
      if (dist > 34 || a < 245 && bgR + bgG + bgB > 720) {
        mask[y * width + x] = 1;
        colCounts[x]++;
      }
    }
  }

  // Segment horizontal spans where contiguous foreground columns appear
  const minGap = Math.max(3, Math.floor(width * 0.015));
  const minColPx = Math.max(2, Math.floor(height * 0.008));
  const rawRanges: Array<{ left: number; right: number }> = [];
  let inSpan = false;
  let spanStart = 0;
  let gapRun = 0;
  for (let x = 0; x < width; x++) {
    if (colCounts[x] >= minColPx) {
      if (!inSpan) {
        inSpan = true;
        spanStart = x;
      }
      gapRun = 0;
    } else if (inSpan) {
      gapRun++;
      if (gapRun >= minGap) {
        rawRanges.push({ left: spanStart, right: x - gapRun });
        inSpan = false;
        gapRun = 0;
      }
    }
  }
  if (inSpan) rawRanges.push({ left: spanStart, right: width - 1 });

  const boxes: Array<{ left: number; top: number; width: number; height: number }> = [];
  for (const r of rawRanges) {
    let minX = r.right;
    let maxX = r.left;
    let minY = height;
    let maxY = 0;
    for (let y = 0; y < height; y++) {
      for (let x = r.left; x <= r.right; x++) {
        if (mask[y * width + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (bw >= 10 && bh >= 24) {
      boxes.push({ left: minX, top: minY, width: bw, height: bh });
    }
  }

  const maxH = boxes.reduce((m, b) => Math.max(m, b.height), 0);
  const validBoxes = boxes.filter((b) => b.height >= maxH * 0.45);
  if (!validBoxes.length) {
    warnings.push('No foreground character figure detected on the sheet; returning defaults.');
    return {
      panels: [],
      proportions: ProportionsSchema.parse({}),
      headRecipe: animeHeroineHeadRecipe(),
      palette: { hair: '#16141b', skin: '#edd4ca', primaryGarment: '#f1eff4', secondaryGarment: '#5a1e28', accent: '#9e1c26' },
      warnings,
    };
  }

  const panels: AnalyzedPanel[] = validBoxes.map((box, index) => {
    const rowBounds: Array<{ minX: number; maxX: number; width: number; center: number }> = [];
    for (let dy = 0; dy < box.height; dy++) {
      const y = box.top + dy;
      let rowMin = box.width;
      let rowMax = -1;
      for (let dx = 0; dx < box.width; dx++) {
        if (mask[y * width + (box.left + dx)]) {
          if (dx < rowMin) rowMin = dx;
          if (dx > rowMax) rowMax = dx;
        }
      }
      if (rowMax >= rowMin) {
        rowBounds.push({
          minX: rowMin,
          maxX: rowMax,
          width: rowMax - rowMin + 1,
          center: (rowMin + rowMax) * 0.5,
        });
      } else {
        rowBounds.push({ minX: box.width * 0.5, maxX: box.width * 0.5, width: 0, center: box.width * 0.5 });
      }
    }

    // Detect chin/neck pinch in 12%..20% from top of figure (avoiding upper-hair taper at 9%)
    const neckStart = Math.floor(box.height * 0.12);
    const neckEnd = Math.min(box.height - 1, Math.floor(box.height * 0.21));
    let chinRow = Math.floor(box.height * 0.145);
    let minNeckW = Infinity;
    for (let dy = neckStart; dy <= neckEnd; dy++) {
      if (rowBounds[dy].width > 4 && rowBounds[dy].width < minNeckW) {
        minNeckW = rowBounds[dy].width;
        chinRow = dy;
      }
    }
    const headHeightPx = Math.max(8, chinRow);
    const headsPerBody = box.height / headHeightPx;

    // Locate torso/leg stations below neck
    const findStation = (y0: number, y1: number, mode: 'max' | 'min'): number => {
      const a = clamp(Math.floor(box.height * y0), 0, box.height - 1);
      const b = clamp(Math.floor(box.height * y1), a, box.height - 1);
      let best = a;
      let bestW = mode === 'max' ? -1 : Infinity;
      for (let dy = a; dy <= b; dy++) {
        const w = rowBounds[dy].width;
        if (w <= 2) continue;
        if ((mode === 'max' && w > bestW) || (mode === 'min' && w < bestW)) {
          bestW = w;
          best = dy;
        }
      }
      return best;
    };

    const shoulderRow = findStation(0.17, 0.27, 'max');
    const waistRow = findStation(0.28, 0.42, 'min');
    const hipRow = findStation(0.42, 0.56, 'max');
    const ankleRow = Math.floor(box.height * 0.90);

    // Measure horizontal symmetry around torso center X
    const torsoCenter = rowBounds[waistRow].center;
    let symOverlap = 0;
    let symUnion = 0;
    for (let dy = 0; dy < box.height; dy += 2) {
      const y = box.top + dy;
      for (let dx = 0; dx < box.width; dx += 2) {
        const a = mask[y * width + (box.left + dx)];
        const mirrorDx = Math.round(2 * torsoCenter - dx);
        const b = mirrorDx >= 0 && mirrorDx < box.width ? mask[y * width + (box.left + mirrorDx)] : 0;
        if (a || b) symUnion++;
        if (a && b) symOverlap++;
      }
    }
    const symmetryScore = symUnion > 0 ? symOverlap / symUnion : 0;

    // Extract 16 head contour slices (0=crown .. 1=chin)
    const headContours: HeadContourSample[] = [];
    const headSliceCount = 16;
    for (let s = 0; s < headSliceCount; s++) {
      const t = s / (headSliceCount - 1);
      const dy = clamp(Math.round(t * headHeightPx), 0, box.height - 1);
      const rb = rowBounds[dy];
      headContours.push({
        t,
        minNorm: (rb.minX - torsoCenter) / headHeightPx,
        maxNorm: (rb.maxX - torsoCenter) / headHeightPx,
        widthNorm: rb.width / headHeightPx,
      });
    }

    // Detect facing direction from foot/toe & head-mid protrusion relative to neck/waist center
    const footStart = clamp(Math.floor(box.height * 0.95), 0, box.height - 1);
    const footEnd = clamp(Math.floor(box.height * 0.99), footStart, box.height - 1);
    let footSkewSum = 0;
    let footSamples = 0;
    for (let dy = footStart; dy <= footEnd; dy++) {
      if (rowBounds[dy].width > 2) {
        footSkewSum += (rowBounds[dy].center - rowBounds[chinRow].center) / Math.max(1, box.width);
        footSamples++;
      }
    }
    const toeSkew = footSamples > 0 ? footSkewSum / footSamples : 0;
    const kind: 'front' | 'side' = symmetryScore >= 0.72 && box.width / box.height >= 0.25 ? 'front' : 'side';
    const facing: 'front' | 'left' | 'right' =
      kind === 'front' ? 'front' : toeSkew < -0.01 ? 'left' : 'right';

    // Build panel silhouette preview
    const previewData = new Uint8ClampedArray(box.width * box.height * 4);
    for (let dy = 0; dy < box.height; dy++) {
      for (let dx = 0; dx < box.width; dx++) {
        if (!mask[(box.top + dy) * width + (box.left + dx)]) continue;
        const pIdx = (dy * box.width + dx) * 4;
        previewData[pIdx] = 228;
        previewData[pIdx + 1] = 232;
        previewData[pIdx + 2] = 240;
        previewData[pIdx + 3] = 255;
      }
    }

    // Build full-color cropped head image for orthographic reference backdrop in Head Lab
    const headCropW = box.width;
    const headCropH = Math.max(8, Math.min(box.height, Math.round(headHeightPx * 1.12)));
    const headCropData = new Uint8ClampedArray(headCropW * headCropH * 4);
    for (let dy = 0; dy < headCropH; dy++) {
      for (let dx = 0; dx < headCropW; dx++) {
        const srcIdx = ((box.top + dy) * width + (box.left + dx)) * 4;
        const dstIdx = (dy * headCropW + dx) * 4;
        const isFg = mask[(box.top + dy) * width + (box.left + dx)] === 1;
        headCropData[dstIdx] = data[srcIdx];
        headCropData[dstIdx + 1] = data[srcIdx + 1];
        headCropData[dstIdx + 2] = data[srcIdx + 2];
        headCropData[dstIdx + 3] = isFg ? 255 : 0;
      }
    }

    return {
      index,
      kind,
      facing,
      box,
      headHeightPx,
      headsPerBody,
      symmetryScore,
      landmarksY: {
        crown: 0,
        chin: chinRow / box.height,
        shoulder: shoulderRow / box.height,
        waist: waistRow / box.height,
        hip: hipRow / box.height,
        ankle: ankleRow / box.height,
      },
      headContours,
      silhouettePreview: { width: box.width, height: box.height, data: previewData },
      headReferenceCrop: { width: headCropW, height: headCropH, data: headCropData },
    };
  });

  // If 2+ panels exist, disambiguate highest-symmetry panel as Front and narrower panel as Side
  if (panels.length >= 2) {
    const sortedBySym = [...panels].sort((a, b) => b.symmetryScore - a.symmetryScore);
    sortedBySym[0].kind = 'front';
    sortedBySym[0].facing = 'front';
    const sideCandidate = sortedBySym[sortedBySym.length - 1];
    sideCandidate.kind = 'side';
    if (sideCandidate.facing === 'front') {
      sideCandidate.facing = 'left';
    }
  }

  const frontPanel = panels.find((p) => p.kind === 'front') ?? panels[0];
  const sidePanel = panels.find((p) => p.kind === 'side');

  // Derive body ProportionsConfig from panel landmarks & widths
  const headNormH = frontPanel.landmarksY.chin; // ~0.135 on 7.4-head anime figure
  const legSpan = Math.max(0.3, frontPanel.landmarksY.ankle - frontPanel.landmarksY.hip);
  const torsoSpan = Math.max(0.15, frontPanel.landmarksY.hip - frontPanel.landmarksY.shoulder);

  const widthAt = (panel: AnalyzedPanel, yNorm: number): number => {
    const dy = clamp(Math.round(yNorm * (panel.box.height - 1)), 0, panel.box.height - 1);
    let minX = panel.box.width;
    let maxX = -1;
    for (let dx = 0; dx < panel.box.width; dx++) {
      if (mask[(panel.box.top + dy) * width + (panel.box.left + dx)]) {
        if (dx < minX) minX = dx;
        if (dx > maxX) maxX = dx;
      }
    }
    return maxX >= minX ? (maxX - minX + 1) / panel.box.height : 0;
  };

  const shoulderW = widthAt(frontPanel, frontPanel.landmarksY.shoulder + 0.02);
  const waistW = widthAt(frontPanel, frontPanel.landmarksY.waist);
  const hipW = widthAt(frontPanel, frontPanel.landmarksY.hip);

  const proportions = ProportionsSchema.parse({
    headScale: clamp((headNormH / 0.135) * 0.96, 0.72, 1.45),
    shoulderWidth: clamp(shoulderW / 0.22, 0.78, 1.45),
    torsoBulk: clamp(waistW / 0.145, 0.68, 1.55),
    hipWidth: clamp(hipW / 0.24, 0.78, 1.45),
    legLength: clamp(legSpan / 0.42, 0.75, 1.35),
    torsoLength: clamp(torsoSpan / 0.26, 0.75, 1.35),
    bulk: 0.94,
    armThickness: 0.80,
    legThickness: 0.88,
  });

  // Fit HeadRecipe from front + side head contours
  const baseHead = animeHeroineHeadRecipe();
  const fHead = frontPanel.headContours;
  const fCranium = Math.max(...fHead.slice(2, 7).map((c) => c.widthNorm));
  const fCheek = fHead[8]?.widthNorm ?? fCranium * 0.85;
  const fJaw = fHead[12]?.widthNorm ?? fCranium * 0.55;
  const fChin = fHead[14]?.widthNorm ?? fCranium * 0.22;

  let noseForward = baseHead.noseTipForward;
  let occiputDepth = baseHead.occiputBulge;
  let craniumDepth = baseHead.craniumDepth;
  if (sidePanel && sidePanel.headContours.length >= 14) {
    const sHead = sidePanel.headContours;
    const faceSign = sidePanel.facing === 'left' ? -1 : 1;
    // Front edge = max(faceSign * x), Back edge = min(faceSign * x)
    const frontAt = (idx: number) =>
      faceSign > 0 ? sHead[idx].maxNorm : -sHead[idx].minNorm;
    const backAt = (idx: number) =>
      faceSign > 0 ? -sHead[idx].minNorm : sHead[idx].maxNorm;

    const browF = frontAt(6);
    const nosePeak = Math.max(frontAt(9), frontAt(10), frontAt(11));
    const noseDelta = Math.max(0.03, nosePeak - browF);
    noseForward = clamp(0.06 + noseDelta * 0.55, 0.04, 0.24);

    const maxBack = Math.max(...sHead.slice(3, 10).map((_, k) => backAt(k + 3)));
    occiputDepth = clamp(0.75 + maxBack * 0.28, 0.78, 1.08);
    const maxSWidth = Math.max(...sHead.slice(3, 9).map((c) => c.widthNorm));
    craniumDepth = clamp(maxSWidth * 0.78, 0.72, 0.98);
  }

  // Discount outer hair halo around cranium/cheek silhouettes so skull planes stay anatomical
  const headRecipe = headRecipeSchema.parse({
    ...baseHead,
    id: 'sheet_fitted_head_v1',
    craniumWidth: clamp(fCranium * 0.68, 0.62, 0.86),
    craniumDepth,
    occiputBulge: occiputDepth,
    cheekboneWidth: clamp(fCheek * 0.62, 0.50, 0.74),
    jawWidth: clamp(fJaw * 0.52, 0.32, 0.56),
    chinWidth: clamp(fChin * 0.36, 0.09, 0.22),
    noseTipForward: noseForward,
  });

  // Extract palette from Front panel regions (hair top, skin mid-thigh, upper garment, lower garment, vivid accent)
  const sampleRegionAvg = (y0: number, y1: number, xBand = 0.3): [number, number, number] => {
    const ya = frontPanel.box.top + Math.floor(frontPanel.box.height * y0);
    const yb = frontPanel.box.top + Math.floor(frontPanel.box.height * y1);
    const cx = frontPanel.box.left + frontPanel.box.width * 0.5;
    const halfX = frontPanel.box.width * xBand;
    let r = 0, g = 0, b = 0, c = 0;
    for (let y = ya; y <= yb; y += 2) {
      for (let x = Math.floor(cx - halfX); x <= Math.ceil(cx + halfX); x += 2) {
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        if (!mask[y * width + x]) continue;
        const i = (y * width + x) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; c++;
      }
    }
    return c > 0 ? [r / c, g / c, b / c] : [180, 180, 180];
  };

  // Most saturated cluster in chest/head for accent color
  let bestSat = -1;
  let accentRgb: [number, number, number] = [158, 28, 38];
  const ya = frontPanel.box.top + Math.floor(frontPanel.box.height * 0.05);
  const yb = frontPanel.box.top + Math.floor(frontPanel.box.height * 0.45);
  for (let y = ya; y <= yb; y += 3) {
    for (let x = frontPanel.box.left; x < frontPanel.box.left + frontPanel.box.width; x += 3) {
      if (!mask[y * width + x]) continue;
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (sat > bestSat && sat > 45) {
        bestSat = sat;
        accentRgb = [r, g, b];
      }
    }
  }

  const palette: SheetPalette = {
    hair: rgbToHex(...sampleRegionAvg(0.01, 0.05, 0.18)),
    skin: rgbToHex(...sampleRegionAvg(0.58, 0.66, 0.25)),
    primaryGarment: rgbToHex(...sampleRegionAvg(0.20, 0.30, 0.22)),
    secondaryGarment: rgbToHex(...sampleRegionAvg(0.40, 0.50, 0.28)),
    accent: rgbToHex(...accentRgb),
  };

  return {
    panels,
    proportions,
    headRecipe,
    palette,
    warnings,
  };
}
