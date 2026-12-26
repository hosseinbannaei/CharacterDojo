import * as THREE from 'three';
import type { EvaluatedAnatomy } from './anatomyBuilder';
import type { AnatomyPack } from './anatomyData';

export interface VioletHarlequinOutfitOptions {
  /** Diamond motif accent color (default #111116 dark diamond). */
  diamondDarkColor?: string;
  /** Diamond motif ivory base (default #f0eef5). */
  diamondLightColor?: string;
  /** Violet accent trim / glow color (default #8b3dff). */
  accentVioletColor?: string;
  /** Ruff collar radius multiplier (0.5..1.5). */
  ruffSize?: number;
  /** Puff sleeve fullness multiplier (0.5..1.6). */
  sleevePuff?: number;
  /** Skirt flare multiplier (0.5..1.6). */
  skirtFlare?: number;
  /** Toggle top pleated overskirt independently. */
  showOverskirt?: boolean;
  /** Heel height for lace-up ankle boots. */
  heelHeight?: number;
}

export interface VioletHarlequinOutfitRuntime {
  group: THREE.Group;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  setOverskirtVisible: (v: boolean) => void;
  setDiamondColors: (dark: string, light: string) => void;
  dispose: () => void;
}

function makeDiamondTexture(darkHex: string, lightHex: string, repeatsX = 6, repeatsY = 8): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = lightHex;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = darkHex;
  const n = 4;
  const cell = size / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const cx = (x + 0.5) * cell;
      const cy = (y + 0.5) * cell;
      ctx.beginPath();
      ctx.moveTo(cx, cy - cell * 0.50);
      ctx.lineTo(cx + cell * 0.50, cy);
      ctx.lineTo(cx, cy + cell * 0.50);
      ctx.lineTo(cx - cell * 0.50, cy);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatsX, repeatsY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Extract a clean offset skinned sub-geometry from deformed CC0 body quads. */
function extractPart(
  pack: AnatomyPack,
  anatomy: EvaluatedAnatomy,
  pred: (x: number, y: number, z: number) => boolean,
  offset: number,
  uvMode: 'cyl' | 'leg' = 'cyl',
): THREE.BufferGeometry {
  const pos = anatomy.bodyPositions;
  const nrm = anatomy.bodyNormals;
  const quads = pack.bodyQuadsWeld;
  const qCount = quads.length / 4;
  const mask = new Uint8Array(pack.bodyVertCount);
  for (let i = 0; i < pack.bodyVertCount; i++) {
    if (pred(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])) mask[i] = 1;
  }

  const remap = new Int32Array(pack.bodyVertCount).fill(-1);
  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outIdx: number[] = [];
  const outSkinIdx: number[] = [];
  const outSkinW: number[] = [];

  const getV = (vi: number): number => {
    if (remap[vi] >= 0) return remap[vi];
    const x = pos[vi * 3], y = pos[vi * 3 + 1], z = pos[vi * 3 + 2];
    const nx = nrm[vi * 3], ny = nrm[vi * 3 + 1], nz = nrm[vi * 3 + 2];
    const dst = outPos.length / 3;
    remap[vi] = dst;
    outPos.push(x + nx * offset, y + ny * offset, z + nz * offset);
    outNorm.push(nx, ny, nz);
    if (uvMode === 'leg') {
      const cx = x >= 0 ? 0.095 : -0.095;
      outUv.push(Math.atan2(x - cx, z) / (Math.PI * 2) + 0.5, y * 1.15);
    } else {
      outUv.push(Math.atan2(x, z) / (Math.PI * 2) + 0.5, y * 1.8);
    }
    for (let k = 0; k < 4; k++) {
      outSkinIdx.push(pack.bodyBoneIndices[vi * 4 + k]);
      outSkinW.push(pack.bodyBoneWeights[vi * 4 + k] / 255.0);
    }
    return dst;
  };

  for (let q = 0; q < qCount; q++) {
    const i0 = quads[q * 4], i1 = quads[q * 4 + 1], i2 = quads[q * 4 + 2], i3 = quads[q * 4 + 3];
    if (mask[i0] + mask[i1] + mask[i2] + mask[i3] >= 3) {
      const a = getV(i0), b = getV(i1), c = getV(i2), d = getV(i3);
      outIdx.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinW, 4));
  geo.setIndex(outIdx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build the complete Violet Harlequin (R2) layered costume on the shared 53-bone anatomy skeleton:
 * - Spiked pleated neck ruff clearing chin & neck turn
 * - Diamond corset with pale chest inset & dark front placket
 * - Puff shoulder sleeves transitioning cleanly to mismatched black (right) & ivory (left) gloves
 * - Two-tier pleated flared skirt (toggleable overskirt + dark under-tier)
 * - Mismatched diamond tights (preserving anatomical L/R sides!)
 * - Lace-up heeled ankle boots grounded cleanly on y = 0
 */
export function buildVioletHarlequinOutfit(
  pack: AnatomyPack,
  anatomy: EvaluatedAnatomy,
  opts?: VioletHarlequinOutfitOptions,
): VioletHarlequinOutfitRuntime {
  const darkHex = opts?.diamondDarkColor ?? '#121118';
  const lightHex = opts?.diamondLightColor ?? '#f0eef6';
  const violetHex = opts?.accentVioletColor ?? '#8b3dff';
  const ruffScale = opts?.ruffSize ?? 1.0;
  const puffScale = opts?.sleevePuff ?? 1.0;
  const flareScale = opts?.skirtFlare ?? 1.0;
  const heelH = opts?.heelHeight ?? 0.088;

  const group = new THREE.Group();
  group.name = 'violet_harlequin_outfit';
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const diamondTexCorset = makeDiamondTexture(darkHex, lightHex, 3, 2);
  const diamondTexLegs = makeDiamondTexture(darkHex, lightHex, 2.5, 4.5);

  const matCorset = new THREE.MeshStandardMaterial({
    map: diamondTexCorset,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const matTights = new THREE.MeshStandardMaterial({
    map: diamondTexLegs,
    roughness: 0.68,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const matBlackLatex = new THREE.MeshStandardMaterial({
    color: '#191724',
    roughness: 0.42,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const matFabricPuff = new THREE.MeshStandardMaterial({
    color: '#221f30',
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const matRuffTrim = new THREE.MeshStandardMaterial({
    color: '#342c4a',
    emissive: '#1e1435',
    emissiveIntensity: 0.35,
    roughness: 0.74,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const matIvoryGlove = new THREE.MeshStandardMaterial({
    color: '#eceaf2',
    roughness: 0.56,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const matPleatSkirt = new THREE.MeshStandardMaterial({
    color: '#1d192a',
    roughness: 0.68,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const matVioletTrim = new THREE.MeshStandardMaterial({
    color: violetHex,
    emissive: '#3b1578',
    emissiveIntensity: 0.45,
    roughness: 0.45,
    metalness: 0.15,
  });
  const matBootWhite = new THREE.MeshStandardMaterial({
    color: '#eae7f0',
    roughness: 0.42,
    metalness: 0.10,
  });
  materials.push(matCorset, matTights, matBlackLatex, matFabricPuff, matRuffTrim, matIvoryGlove, matPleatSkirt, matVioletTrim, matBootWhite);

  const { neckBaseY, shoulderY, bustY, waistY, hipY, crotchY, ankleY } = anatomy.landmarks;

  const addSkinned = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.name = name;
    m.frustumCulled = false;
    m.castShadow = true;
    m.receiveShadow = true;
    m.bind(anatomy.skeleton, m.matrixWorld);
    group.add(m);
    geometries.push(geo);
    return m;
  };

  // 1. Diamond corset bodice (waist -> bust)
  const corsetGeo = extractPart(
    pack,
    anatomy,
    (x, y) => Math.abs(x) < 0.18 && y >= hipY + 0.02 && y <= bustY + 0.048,
    0.0052,
    'cyl',
  );
  addSkinned(corsetGeo, matCorset, 'vh_corset');

  // 2. Dark glossy upper shoulder yoke / neckline collar (cleanly above bust apex so zero dark dots poke through diamonds!)
  const yokeGeo = extractPart(
    pack,
    anatomy,
    (x, y) => Math.abs(x) < 0.19 && y >= bustY + 0.040 && y <= shoulderY - 0.012,
    0.0072,
    'cyl',
  );
  addSkinned(yokeGeo, matBlackLatex, 'vh_yoke');

  // 3. Mismatched Diamond Tights (both legs full diamond per R2 front!)
  const tightsGeo = extractPart(
    pack,
    anatomy,
    (_x, y) => y >= ankleY + 0.04 && y <= hipY + 0.03,
    0.0032,
    'leg',
  );
  addSkinned(tightsGeo, matTights, 'vh_diamond_tights');

  // 4. Mismatched Gloves — Anatomical RIGHT (-X, viewer left) = Black latex claw glove;
  //    Anatomical LEFT (+X, viewer right) = Ivory porcelain glove!
  const gloveRGeo = extractPart(
    pack,
    anatomy,
    (x, y) => x < -0.22 && y > hipY - 0.05 && y < shoulderY + 0.02,
    0.0038,
    'cyl',
  );
  addSkinned(gloveRGeo, matBlackLatex, 'vh_glove_right_black');

  const gloveLGeo = extractPart(
    pack,
    anatomy,
    (x, y) => x > 0.22 && y > hipY - 0.05 && y < shoulderY + 0.02,
    0.0038,
    'cyl',
  );
  addSkinned(gloveLGeo, matIvoryGlove, 'vh_glove_left_ivory');

  // 5. High-heeled ankle boots extracted on foot/ankle + grounded heels!
  const bootGeo = extractPart(
    pack,
    anatomy,
    (_x, y) => y <= ankleY + 0.165,
    0.0055,
    'leg',
  );
  addSkinned(bootGeo, matBlackLatex, 'vh_ankle_boots');

  // Rigid attachment group helpers
  const neckBone = anatomy.boneByName.get('neck_01') ?? anatomy.boneByName.get('spine_03');
  const spineBone = anatomy.boneByName.get('spine_02') ?? anatomy.boneByName.get('pelvis');
  const pelvisBone = anatomy.boneByName.get('pelvis');

  // 6. Spiked Pleated Neck Ruff with pale edge contrast (clears charcoal chin & neck cleanly!)
  if (neckBone) {
    const ruffGroup = new THREE.Group();
    ruffGroup.name = 'vh_spiked_ruff';
    const collarY = neckBaseY - anatomy.landmarks.boneWorldHeads[pack.boneIndexByName.get(neckBone.name) ?? 0].y + 0.008;
    ruffGroup.position.set(0, collarY, 0.008);

    // Subtle ivory collar trim ring underneath creates immediate value break against charcoal skin!
    const collarTrimGeo = new THREE.TorusGeometry(0.056 * ruffScale, 0.006, 8, 28);
    collarTrimGeo.rotateX(Math.PI / 2);
    geometries.push(collarTrimGeo);
    const collarTrim = new THREE.Mesh(collarTrimGeo, matIvoryGlove);
    collarTrim.position.set(0, 0.012, 0);
    ruffGroup.add(collarTrim);

    // Gathered matte-cloth ruffle folds alternating dark plum & violet-trimmed pleats
    const foldCount = 18;
    const foldGeo = new THREE.ConeGeometry(0.028 * ruffScale, 0.074 * ruffScale, 5);
    geometries.push(foldGeo);
    for (let i = 0; i < foldCount; i++) {
      const a = (i / foldCount) * Math.PI * 2;
      const m = new THREE.Mesh(foldGeo, i % 2 === 0 ? matRuffTrim : matFabricPuff);
      const r = 0.068 * ruffScale;
      m.position.set(Math.sin(a) * r, -0.008, Math.cos(a) * r);
      m.rotation.order = 'YXZ';
      m.rotation.y = a;
      m.rotation.x = Math.PI * 0.45;
      ruffGroup.add(m);
    }
    // Signature radiating tapered spikes with crisp edge highlight
    const spikeGeo = new THREE.ConeGeometry(0.008 * ruffScale, 0.072 * ruffScale, 6);
    geometries.push(spikeGeo);
    const spikeCount = 8;
    for (let i = 0; i < spikeCount; i++) {
      const a = (i / spikeCount) * Math.PI * 2 + Math.PI / 8;
      const s = new THREE.Mesh(spikeGeo, matRuffTrim);
      const r = 0.114 * ruffScale;
      s.position.set(Math.sin(a) * r, -0.010, Math.cos(a) * r);
      s.rotation.order = 'YXZ';
      s.rotation.y = a;
      s.rotation.x = Math.PI * 0.57;
      ruffGroup.add(s);
    }
    neckBone.add(ruffGroup);
  }

  // 7. Gathered Pleated Fabric Lantern Puff Sleeves (replaces glossy plastic spheres!)
  for (const side of ['l', 'r'] as const) {
    const sgn = side === 'l' ? 1 : -1;
    const uaBone = anatomy.boneByName.get(`upperarm_${side}`);
    if (!uaBone) continue;
    const segs = 28;
    const rows = 8;
    const pleats = 10;
    const sleeveH = 0.112 * puffScale;
    const posArr: number[] = [];
    const uvArr: number[] = [];
    const idxArr: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows; // 0=top gathered shoulder seam, 1=lower gathered cuff
      const y = (0.5 - t) * sleeveH;
      // Lantern puff profile: pinched at top/bottom cuffs, billowing softly in mid-upper-arm
      const bellEnv = Math.sin(Math.pow(t, 0.85) * Math.PI);
      const gather = Math.pow(bellEnv, 0.68);
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = u * Math.PI * 2;
        const fold = Math.sin(a * pleats) * (0.0055 * (0.35 + 0.65 * bellEnv));
        const radX = (0.036 + 0.032 * gather) * puffScale + fold;
        const radZ = (0.036 + 0.028 * gather) * puffScale + fold;
        posArr.push(Math.cos(a) * radX, y, Math.sin(a) * radZ);
        uvArr.push(u, t);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < segs; i++) {
        const a = r * stride + i;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        idxArr.push(a, c, b, b, c, d);
      }
    }
    const puffGeo = new THREE.BufferGeometry();
    puffGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    puffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    puffGeo.setIndex(idxArr);
    puffGeo.computeVertexNormals();
    geometries.push(puffGeo);

    const puff = new THREE.Mesh(puffGeo, matFabricPuff);
    puff.name = `vh_puff_sleeve_${side}`;
    puff.position.set(sgn * 0.018, 0.004, 0);
    puff.rotation.z = sgn * -0.22;
    puff.castShadow = true;
    uaBone.add(puff);

    // Gathered cuff band anchoring sleeve onto the upper arm cleanly
    const cuffBandGeo = new THREE.TorusGeometry(0.036 * puffScale, 0.006, 8, 22);
    cuffBandGeo.rotateX(Math.PI / 2);
    geometries.push(cuffBandGeo);
    const cuffBand = new THREE.Mesh(cuffBandGeo, matVioletTrim);
    cuffBand.position.set(0, -sleeveH * 0.46, 0);
    puff.add(cuffBand);
  }

  // 8. Two-Tier Pleated Harlequin Skirt (pelvis bone — independent overskirt & dark under-tier!)
  const overskirtGroup = new THREE.Group();
  overskirtGroup.name = 'vh_overskirt_tier';
  if (pelvisBone) {
    const pelY = anatomy.landmarks.boneWorldHeads[pack.boneIndexByName.get('pelvis') ?? 0].y;
    const skirtMountY = waistY - pelY + 0.012;

    const buildPleatTier = (
      targetGroup: THREE.Group,
      innerR: number,
      outerR: number,
      height: number,
      pleats: number,
      mat: THREE.Material,
      phase: number,
    ) => {
      const segs = pleats * 4;
      const posArr: number[] = [];
      const uvArr: number[] = [];
      const idxArr: number[] = [];
      for (let row = 0; row <= 3; row++) {
        const t = row / 3;
        const y = skirtMountY - t * height;
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const a = u * Math.PI * 2;
          const wave = Math.sin(a * pleats + phase) * (0.010 + 0.022 * t) * flareScale;
          const r = THREE.MathUtils.lerp(innerR, outerR * flareScale, Math.pow(t, 0.85)) + wave;
          // Elliptical hip profile (wider X than Z)
          posArr.push(Math.sin(a) * r * 1.10, y, Math.cos(a) * r * 0.94);
          uvArr.push(u, t);
        }
      }
      const stride = segs + 1;
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < segs; i++) {
          const a = row * stride + i;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          idxArr.push(a, c, b, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
      geo.setIndex(idxArr);
      geo.computeVertexNormals();
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      targetGroup.add(mesh);
    };

    const underSkirtGroup = new THREE.Group();
    underSkirtGroup.name = 'vh_underskirt_tier';
    buildPleatTier(underSkirtGroup, 0.118, 0.255, 0.25, 14, matBlackLatex, 0.0);
    // Subtle violet trim edge ring on under-skirt
    buildPleatTier(overskirtGroup, 0.118, 0.285, 0.19, 16, matPleatSkirt, Math.PI / 16);

    const trimGeo = new THREE.TorusGeometry(0.118, 0.009, 8, 28);
    trimGeo.rotateX(Math.PI / 2);
    trimGeo.scale(1.12, 1.0, 0.92);
    geometries.push(trimGeo);
    const waistTrim = new THREE.Mesh(trimGeo, matVioletTrim);
    waistTrim.position.set(0, skirtMountY, 0);
    underSkirtGroup.add(waistTrim);

    overskirtGroup.visible = opts?.showOverskirt !== false;
    pelvisBone.add(underSkirtGroup);
    pelvisBone.add(overskirtGroup);
  }

  // Simplified corset lacing strips along front center
  if (spineBone) {
    const laceGeo = new THREE.BoxGeometry(0.016, 0.16, 0.008);
    geometries.push(laceGeo);
    const lace = new THREE.Mesh(laceGeo, matBlackLatex);
    lace.position.set(0, 0.02, 0.115);
    spineBone.add(lace);
  }

  // 9. Grounded white-heeled lace-up boot heels + pointed toes (R2 white heels!)
  for (const side of ['l', 'r'] as const) {
    const footBone = anatomy.boneByName.get(`foot_${side}`);
    const ballBone = anatomy.boneByName.get(`ball_${side}`);
    if (!footBone || !ballBone) continue;
    const hGeo = new THREE.CylinderGeometry(0.013, 0.009, heelH * 1.05, 12);
    geometries.push(hGeo);
    const heel = new THREE.Mesh(hGeo, matBootWhite);
    heel.position.set(0, -heelH * 0.50 - 0.015, -0.032);
    heel.rotation.x = -0.32;
    footBone.add(heel);

    const vGeo = new THREE.SphereGeometry(0.044, 16, 12);
    vGeo.scale(0.96, 0.56, 1.75);
    geometries.push(vGeo);
    const vamp = new THREE.Mesh(vGeo, matBlackLatex);
    vamp.position.set(0, -0.006, 0.022);
    ballBone.add(vamp);
  }

  // Reference unused destructured crotchY so strict TS stays clean
  void crotchY;

  return {
    group,
    materials,
    geometries,
    setOverskirtVisible(v: boolean) {
      overskirtGroup.visible = v;
    },
    setDiamondColors(dark: string, light: string) {
      const n1 = makeDiamondTexture(dark, light, 3, 2);
      const n2 = makeDiamondTexture(dark, light, 2.5, 4.5);
      matCorset.map?.dispose();
      matTights.map?.dispose();
      matCorset.map = n1;
      matTights.map = n2;
      matCorset.needsUpdate = true;
      matTights.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) {
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      }
      // Also clear any bone-attached helper groups we mounted!
      for (const name of ['vh_spiked_ruff', 'vh_underskirt_tier', 'vh_overskirt_tier', 'vh_puff_sleeve_l', 'vh_puff_sleeve_r']) {
        const found = anatomy.rootBone.getObjectByName(name);
        found?.removeFromParent();
      }
    },
  };
}
