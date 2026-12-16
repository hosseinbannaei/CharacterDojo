import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';
import type { CharacterProjectV1 } from '../schema/characterSchema';

export interface RuffleCostumeRecipe {
  ruff: number;
  skirt: number;
  diamonds: number;
  contrastGlove: boolean;
}

/** Shadow harlequin costume built from small, rig-attached procedural meshes. */
export function createRuffleCostume(
  rig: CanonicalRig,
  project: CharacterProjectV1,
  recipe: RuffleCostumeRecipe,
): { dispose(): void; update(dt: number): void } {
  const meshes: THREE.Mesh[] = [];
  const dark = new THREE.MeshStandardMaterial({ color: '#171522', roughness: 0.72, side: THREE.DoubleSide });
  const mid = new THREE.MeshStandardMaterial({ color: '#39233f', roughness: 0.66, side: THREE.DoubleSide });
  const violet = new THREE.MeshStandardMaterial({ color: '#8b3b78', roughness: 0.56, side: THREE.DoubleSide });
  const pale = new THREE.MeshStandardMaterial({ color: '#d8c7dc', roughness: 0.62, side: THREE.DoubleSide });
  const gunmetal = new THREE.MeshStandardMaterial({ color: '#777583', metalness: 0.48, roughness: 0.42 });
  const checkerMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 });
  const materials = [dark, mid, violet, pale, gunmetal, checkerMat];
  const scale = project.proportions;
  const factor = (v: number, fallback = 0.5) => THREE.MathUtils.clamp(Number.isFinite(v) ? v : fallback, 0, 1.5);
  const ruff = factor(recipe.ruff);
  const skirt = factor(recipe.skirt);
  const diamondTiles = Math.round(THREE.MathUtils.clamp(Number.isFinite(recipe.diamonds) ? recipe.diamonds : 6, 2, 12));
  const add = (bone: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bone.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  // Pleated overskirt: a sculpted, flared ring with alternating raised folds.
  const skirtGroup = new THREE.Group();
  skirtGroup.name = 'harlequin_pleated_skirt';
  rig.bones.hips.add(skirtGroup);
  const pleats = 24;
  const radial = 4;
  const verts: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  for (let row = 0; row <= radial; row++) {
    const t = row / radial;
    for (let i = 0; i <= pleats * 2; i++) {
      const a = (i / (pleats * 2)) * Math.PI * 2;
      const fold = Math.cos((i / 2) * Math.PI) * 0.009 * (0.45 + skirt);
      const radius = (0.135 + 0.085 * t + fold) * scale.bulk * (0.85 + 0.15 * scale.hipWidth);
      verts.push(Math.sin(a) * radius, -0.055 - t * (0.19 + 0.07 * skirt), Math.cos(a) * radius);
      const c = ((i >> 1) % 2 === 0) ? new THREE.Color('#24182d') : new THREE.Color('#6d2d67');
      colors.push(c.r, c.g, c.b);
    }
  }
  const rowSize = pleats * 2 + 1;
  for (let row = 0; row < radial; row++) for (let i = 0; i < pleats * 2; i++) {
    const a = row * rowSize + i, b = a + 1, c = a + rowSize, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  skirtGeo.setIndex(indices);
  skirtGeo.computeVertexNormals();
  const skirtMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
  add(skirtGroup, skirtGeo, skirtMat, 'pleated_skirt_shell');
  // A shorter scalloped underskirt peeks below the outer pleats.
  const underPts: number[] = [], underIdx: number[] = [];
  const underSegments = 48;
  for (let row = 0; row < 2; row++) for (let i = 0; i <= underSegments; i++) {
    const a = i / underSegments * Math.PI * 2;
    const scallop = row === 1 ? Math.cos(a * 12) * 0.012 : 0;
    const radius = (row === 0 ? 0.176 : 0.205 + scallop) * scale.bulk;
    underPts.push(Math.sin(a) * radius, row === 0 ? -0.19 : -0.30 - 0.025 * skirt, Math.cos(a) * radius);
  }
  for (let i = 0; i < underSegments; i++) underIdx.push(i, i + 1, underSegments + 1 + i, i + 1, underSegments + 2 + i, underSegments + 1 + i);
  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.Float32BufferAttribute(underPts, 3)); underGeo.setIndex(underIdx); underGeo.computeVertexNormals();
  add(skirtGroup, underGeo, mid, 'contrasting_scalloped_underskirt');
  // Decorative scalloped hem and waist band.
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.22 * scale.bulk, 0.01, 6, 64), pale);
  hem.name = 'skirt_hem_trim'; hem.position.y = -0.25 - 0.07 * skirt; hem.rotation.x = Math.PI / 2; skirtGroup.add(hem);
  meshes.push(hem);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.14 * scale.bulk, 0.014, 6, 48), violet);
  belt.name = 'violet_waistband'; belt.rotation.x = Math.PI / 2; belt.position.y = -0.06; skirtGroup.add(belt); meshes.push(belt);

  // Bodice: fitted faceted shell, with an inset diamond harlequin panel.
  const bodiceGeo = new THREE.CylinderGeometry(0.105, 0.14, 0.29, 12, 3, true);
  const bodice = add(rig.bones.chest, bodiceGeo, mid, 'shadow_diamond_bodice');
  bodice.position.set(0, -0.01, 0);
  bodice.scale.set(scale.bulk * scale.torsoBulk, scale.torsoLength, scale.bulk * scale.torsoBulk);
  // Separate filled rhombi sit on a subtly curved front, avoiding interpolated stripes.
  const panelGeo = new THREE.BufferGeometry();
  const pp: number[] = []; const pc: number[] = []; const pi: number[] = [];
  const panelRows = 7, panelCols = 5;
  for (let row = 0; row < panelRows; row++) for (let col = 0; col < panelCols; col++) {
    const cx = (col / (panelCols - 1) - 0.5) * 0.128;
    const cy = -0.115 + (row + 0.5) / panelRows * 0.23;
    const halfW = 0.0122, halfH = 0.015;
    const z = (x: number) => (0.109 + Math.max(0, 0.016 - Math.abs(x) * 0.16)) * scale.bulk;
    const base = pp.length / 3;
    pp.push(cx, cy + halfH, z(cx), cx + halfW, cy, z(cx + halfW), cx, cy - halfH, z(cx), cx - halfW, cy, z(cx - halfW));
    const colr = new THREE.Color((row + col) % 2 === 0 ? '#e5dbea' : '#201722');
    for (let i = 0; i < 4; i++) pc.push(colr.r, colr.g, colr.b);
    pi.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  panelGeo.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
  panelGeo.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3)); panelGeo.setIndex(pi); panelGeo.computeVertexNormals();
  const panelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
  const bodicePanel = add(rig.bones.chest, panelGeo, panelMat, 'bodice_harlequin_diamonds');
  bodicePanel.scale.set(scale.bulk * scale.torsoBulk, scale.torsoLength, scale.bulk * scale.torsoBulk);
  const collar = add(rig.bones.chest, new THREE.TorusGeometry(0.105, 0.018 + ruff * 0.009, 5, 32), pale, 'ruff_collar');
  collar.position.y = 0.16; collar.rotation.x = Math.PI / 2; collar.scale.set(1, 0.72, 1);
  // Pleated standing ruff petals fan out around the neckline.
  const petalGeo = new THREE.ConeGeometry(0.035 + ruff * 0.015, 0.09 + ruff * 0.04, 4);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI * 2 / 16;
    const petal = add(rig.bones.chest, petalGeo.clone(), i % 2 === 0 ? mid : pale, `ruff_pleat_${i}`);
    petal.position.set(Math.sin(a) * 0.105, 0.145 + Math.sin(a) * 0.012, Math.cos(a) * 0.105);
    petal.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a) * 0.78, 0.38, Math.cos(a) * 0.78).normalize());
    petal.scale.set(1, 1 + ruff * 0.55, 0.72);
  }

  // Puff sleeves, lace cuffs, checker tights and little heeled ankle boots.
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    const upper = rig.bones[`upperArm.${side}`];
    const puff = add(upper, new THREE.SphereGeometry(0.085 + ruff * 0.018, 10, 8), mid, `puff_sleeve_${side}`);
    puff.position.y = -0.045; puff.scale.set(1.05, 0.78, 1.0);
    const cuff = add(rig.bones[`lowerArm.${side}`], new THREE.TorusGeometry(0.052, 0.012, 5, 16), pale, `lace_cuff_${side}`);
    cuff.position.y = -0.215; cuff.rotation.x = Math.PI / 2;
    const gloveMat = recipe.contrastGlove && side === 'L' ? pale : dark;
    const glove = add(rig.bones[`hand.${side}`], new THREE.SphereGeometry(0.055, 8, 6), gloveMat, `glove_shell_${side}`);
    glove.position.y = -0.035; glove.scale.set(0.82, 1.25, 0.82);

    const upperLeg = rig.bones[`upperLeg.${side}`];
    // Full-length tights use discrete vertex-colored harlequin tiles, no texture map.
    const rows = diamondTiles * 2;
    const cols = diamondTiles * 4;
    const tp: number[] = [];
    for (let row = 0; row <= rows; row++) {
      const y = -0.45 * row / rows;
      const radius = THREE.MathUtils.lerp(0.075, 0.055, row / rows) + 0.002;
      for (let col = 0; col <= cols; col++) {
        const angle = col / cols * Math.PI * 2;
        tp.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
      }
    }
    // Duplicate cell vertices so each check remains sharply colored at its edge.
    const tileGeo = new THREE.BufferGeometry();
    const cp: number[] = [], cc: number[] = [];
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const a = row * (cols + 1) + col, b = a + 1, c = a + cols + 1, d = c + 1;
      const color = new THREE.Color((row + col) % 2 === 0 ? '#e5dbea' : '#24172d');
      for (const idx of [a, b, c, b, d, c]) { cp.push(tp[idx * 3], tp[idx * 3 + 1], tp[idx * 3 + 2]); cc.push(color.r, color.g, color.b); }
    }
    tileGeo.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    tileGeo.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); tileGeo.computeVertexNormals();
    const tights = add(upperLeg, tileGeo, checkerMat, `diamond_tights_${side}`);
    tights.position.y = -0.01; tights.scale.set(scale.bulk * scale.legThickness, scale.legLength, scale.bulk * scale.legThickness);
    const boot = add(rig.bones[`lowerLeg.${side}`], new THREE.CylinderGeometry(0.066, 0.073, 0.2, 8), dark, `ankle_boot_${side}`);
    boot.position.set(0, -0.28, 0.015); boot.scale.set(scale.bulk * scale.legThickness, 1, scale.bulk * scale.legThickness);
    const bootCuff = add(rig.bones[`lowerLeg.${side}`], new THREE.TorusGeometry(0.065, 0.01, 5, 16), gunmetal, `boot_buckle_${side}`);
    bootCuff.position.y = -0.19; bootCuff.rotation.x = Math.PI / 2;
    const heel = add(rig.bones[`lowerLeg.${side}`], new THREE.BoxGeometry(0.045, 0.085, 0.09), gunmetal, `ankle_boot_heel_${side}`);
    heel.position.set(0, -0.385, -0.018); heel.scale.set(scale.bulk * scale.legThickness, 1, scale.bulk * scale.legThickness);
    // Pleated sleeve rosette adds a silhouette break at each shoulder.
    const rosette = add(upper, new THREE.TorusGeometry(0.055, 0.012, 5, 18), violet, `sleeve_rosette_${side}`);
    rosette.position.set(sign * 0.015, 0.005, 0.035);
  }

  let time = 0;
  return {
    update(dt: number) {
      time += Math.max(0, Number.isFinite(dt) ? dt : 0);
      skirtGroup.rotation.z = Math.sin(time * 1.4) * 0.018;
    },
    dispose() {
      skirtGroup.removeFromParent();
      for (const mesh of meshes) { mesh.removeFromParent(); mesh.geometry.dispose(); }
      for (const material of materials) material.dispose();
      skirtMat.dispose(); panelMat.dispose();
    },
  };
}
