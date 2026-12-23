import * as THREE from 'three';

export interface WeaponPreset {
  id: string;
  name: string;
  createGeometry: () => THREE.BufferGeometry;
}

function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];

  for (const raw of geos) {
    const g = raw.index ? raw.toNonIndexed() : raw;
    g.computeVertexNormals();
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    raw.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return out;
}

export const WEAPON_PRESETS: WeaponPreset[] = [
  {
    id: 'weapon/none',
    name: 'None',
    createGeometry: () => new THREE.BufferGeometry(),
  },
  {
    id: 'weapon/greatsword',
    name: 'Obsidian Greatsword',
    createGeometry: () => {
      const handle = new THREE.CylinderGeometry(0.018, 0.02, 0.24, 6);
      handle.rotateX(Math.PI / 2);
      handle.translate(0, 0, 0.04);

      const guard = new THREE.BoxGeometry(0.24, 0.04, 0.05);
      guard.translate(0, 0, 0.16);

      const blade = new THREE.BoxGeometry(0.10, 0.025, 0.85);
      blade.translate(0, 0, 0.60);

      const tip = new THREE.ConeGeometry(0.06, 0.18, 4);
      tip.rotateX(Math.PI / 2);
      tip.rotateZ(Math.PI / 4);
      tip.translate(0, 0, 1.11);

      return mergeGeometries([handle, guard, blade, tip]);
    },
  },
  {
    id: 'weapon/dagger',
    name: 'Shadow Dagger',
    createGeometry: () => {
      const handle = new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6);
      handle.rotateX(Math.PI / 2);
      handle.translate(0, 0, 0.02);

      const guard = new THREE.BoxGeometry(0.11, 0.025, 0.03);
      guard.translate(0, 0, 0.10);

      const blade = new THREE.ConeGeometry(0.038, 0.42, 4);
      blade.rotateX(Math.PI / 2);
      blade.translate(0, 0, 0.32);

      return mergeGeometries([handle, guard, blade]);
    },
  },
  {
    id: 'weapon/staff',
    name: 'Arcane Staff',
    createGeometry: () => {
      const shaft = new THREE.CylinderGeometry(0.02, 0.024, 1.55, 6);
      shaft.rotateX(Math.PI / 2);
      shaft.translate(0, 0, 0.45);

      const head = new THREE.OctahedronGeometry(0.11, 0);
      head.translate(0, 0, 1.30);

      const ring = new THREE.TorusGeometry(0.14, 0.018, 4, 8);
      ring.translate(0, 0, 1.30);

      return mergeGeometries([shaft, head, ring]);
    },
  },
  {
    id: 'weapon/hammer',
    name: 'Titan Maul',
    createGeometry: () => {
      const shaft = new THREE.CylinderGeometry(0.022, 0.022, 1.1, 6);
      shaft.rotateX(Math.PI / 2);
      shaft.translate(0, 0, 0.40);

      const head = new THREE.BoxGeometry(0.34, 0.24, 0.26);
      head.translate(0, 0, 0.96);

      return mergeGeometries([shaft, head]);
    },
  },
  {
    id: 'weapon/rifle',
    name: 'Noir Carbine',
    createGeometry: () => {
      const stock = new THREE.BoxGeometry(0.05, 0.12, 0.28);
      stock.translate(0, -0.02, -0.04);

      const body = new THREE.BoxGeometry(0.06, 0.11, 0.42);
      body.translate(0, 0.02, 0.26);

      const barrel = new THREE.CylinderGeometry(0.018, 0.02, 0.48, 6);
      barrel.rotateX(Math.PI / 2);
      barrel.translate(0, 0.04, 0.66);

      return mergeGeometries([stock, body, barrel]);
    },
  },
  {
    id: 'weapon/pistol',
    name: 'Noir Pistol',
    createGeometry: () => {
      const grip = new THREE.BoxGeometry(0.036, 0.12, 0.05);
      grip.rotateX(-0.22);
      grip.translate(0, -0.055, -0.01);

      const frame = new THREE.BoxGeometry(0.038, 0.045, 0.19);
      frame.translate(0, 0.005, 0.075);

      const slide = new THREE.BoxGeometry(0.04, 0.048, 0.21);
      slide.translate(0, 0.042, 0.075);

      const barrel = new THREE.CylinderGeometry(0.011, 0.012, 0.05, 6);
      barrel.rotateX(Math.PI / 2);
      barrel.translate(0, 0.042, 0.195);

      const triggerGuard = new THREE.BoxGeometry(0.018, 0.028, 0.048);
      triggerGuard.translate(0, -0.025, 0.045);

      return mergeGeometries([grip, frame, slide, barrel, triggerGuard]);
    },
  },
];
