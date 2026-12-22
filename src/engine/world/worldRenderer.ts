/**
 * Procedural Three.js world renderer.
 * Zero premade assets, zero GLB, zero textures.
 * Crisp flat-shaded low-poly geometries with emissive accents.
 */

import * as THREE from 'three';
import type { Vec3, ZoneDef } from '../project/projectSchema';
import type { ChunkEntity, CompiledChunk } from './worldCompiler';

export type LightingPresetName = 'daylight' | 'noir' | 'horror' | 'dusk' | 'arena';

export interface LightingPreset {
  name: LightingPresetName;
  background: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  ambientColor: number;
  ambientIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPosition: [number, number, number];
  rimColor: number;
  rimIntensity: number;
}

export const LIGHTING_PRESETS: Record<LightingPresetName, LightingPreset> = {
  daylight: {
    name: 'daylight',
    background: 0xbfd8f0,
    fogColor: 0xc8def4,
    fogNear: 28,
    fogFar: 95,
    ambientColor: 0xffffff,
    ambientIntensity: 0.45,
    hemiSkyColor: 0xdbeeff,
    hemiGroundColor: 0x6f7a62,
    hemiIntensity: 0.75,
    keyColor: 0xfff3d6,
    keyIntensity: 1.85,
    keyPosition: [24, 38, 18],
    rimColor: 0x99c8ff,
    rimIntensity: 0.4,
  },
  noir: {
    name: 'noir',
    background: 0x101319,
    fogColor: 0x12161e,
    fogNear: 12,
    fogFar: 52,
    ambientColor: 0x3b4252,
    ambientIntensity: 0.3,
    hemiSkyColor: 0x4b5563,
    hemiGroundColor: 0x111318,
    hemiIntensity: 0.35,
    keyColor: 0xe5e7eb,
    keyIntensity: 1.9,
    keyPosition: [-18, 28, 14],
    rimColor: 0x93c5fd,
    rimIntensity: 0.55,
  },
  horror: {
    name: 'horror',
    background: 0x09080c,
    fogColor: 0x120a14,
    fogNear: 6,
    fogFar: 32,
    ambientColor: 0x2a1e2e,
    ambientIntensity: 0.22,
    hemiSkyColor: 0x3b2238,
    hemiGroundColor: 0x0b080d,
    hemiIntensity: 0.25,
    keyColor: 0xc9a0dc,
    keyIntensity: 1.15,
    keyPosition: [8, 20, 12],
    rimColor: 0xef4444,
    rimIntensity: 0.5,
  },
  dusk: {
    name: 'dusk',
    background: 0x3c2c44,
    fogColor: 0x684356,
    fogNear: 20,
    fogFar: 78,
    ambientColor: 0x8b6a7a,
    ambientIntensity: 0.4,
    hemiSkyColor: 0xffb380,
    hemiGroundColor: 0x2d2438,
    hemiIntensity: 0.65,
    keyColor: 0xff9b54,
    keyIntensity: 1.75,
    keyPosition: [-30, 18, 22],
    rimColor: 0x7c8cff,
    rimIntensity: 0.48,
  },
  arena: {
    name: 'arena',
    background: 0x1b202c,
    fogColor: 0x212836,
    fogNear: 24,
    fogFar: 82,
    ambientColor: 0xa0aec0,
    ambientIntensity: 0.35,
    hemiSkyColor: 0x90cdf4,
    hemiGroundColor: 0x2d3748,
    hemiIntensity: 0.55,
    keyColor: 0xfff8e7,
    keyIntensity: 2.1,
    keyPosition: [14, 34, 16],
    rimColor: 0xf6ad55,
    rimIntensity: 0.65,
  },
};

function makeMaterial(
  color: number,
  options: { emissive?: number; emissiveIntensity?: number; roughness?: number; metalness?: number } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: options.roughness ?? 0.85,
    metalness: options.metalness ?? 0.08,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });
}

function getZoneTerrainColors(zoneKind: ZoneDef['kind']): { ground: number; accent: number; road: number } {
  switch (zoneKind) {
    case 'hub':
      return { ground: 0x5c7a52, accent: 0x8ea67c, road: 0x8a877e };
    case 'action':
      return { ground: 0x6b6049, accent: 0x8c7b5c, road: 0x6d6a64 };
    case 'duel':
      return { ground: 0x5a5f6b, accent: 0x7d8597, road: 0x434852 };
    case 'crypt':
      return { ground: 0x2a2630, accent: 0x433b4d, road: 0x35313b };
    case 'road':
      return { ground: 0x586b4d, accent: 0x758868, road: 0x5f6266 };
    case 'circuit':
      return { ground: 0x4a6646, accent: 0x678563, road: 0x3b3f46 };
    default:
      return { ground: 0x5b6b5c, accent: 0x7b8c7c, road: 0x707276 };
  }
}

function buildPlacementMesh(entity: ChunkEntity, zoneKind: ZoneDef['kind']): THREE.Object3D {
  const group = new THREE.Group();
  group.name = `entity_${entity.id}`;
  group.position.set(entity.x, entity.y, entity.z);
  group.rotation.y = entity.yaw;
  group.scale.setScalar(entity.scale);

  switch (entity.kind) {
    case 'tree': {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.24, 1.4, 6),
        makeMaterial(zoneKind === 'crypt' ? 0x3b302e : 0x5c4033),
      );
      trunk.position.y = 0.7;
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 2.2, 6),
        makeMaterial(zoneKind === 'crypt' ? 0x2e3b38 : 0x3f6e44),
      );
      crown.position.y = 2.2;
      group.add(trunk, crown);
      break;
    }
    case 'rock': {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.55, 0),
        makeMaterial(zoneKind === 'crypt' ? 0x4c4654 : 0x7a7d80),
      );
      rock.position.y = 0.35;
      rock.scale.set(1.2, 0.8, 1.0);
      group.add(rock);
      break;
    }
    case 'crate': {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.85, 0.85),
        makeMaterial(0x8c6239, { roughness: 0.9 }),
      );
      crate.position.y = 0.425;
      group.add(crate);
      break;
    }
    case 'post': {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6),
        makeMaterial(0x4a433d),
      );
      pole.position.y = 1.1;
      const lantern = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        makeMaterial(0xffd27d, { emissive: 0xffa73b, emissiveIntensity: 1.4, roughness: 0.3 }),
      );
      lantern.position.y = 2.3;
      group.add(pole, lantern);
      break;
    }
    case 'crystal': {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        makeMaterial(0x63e6ff, { emissive: 0x00b4d8, emissiveIntensity: 1.6, roughness: 0.25 }),
      );
      crystal.scale.set(0.7, 1.8, 0.7);
      crystal.position.y = 0.75;
      group.add(crystal);
      break;
    }
    case 'grass':
    case 'tuft': {
      const tuft = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.42, 4),
        makeMaterial(zoneKind === 'crypt' ? 0x3b4248 : 0x568247),
      );
      tuft.position.y = 0.21;
      group.add(tuft);
      break;
    }
    case 'pebble': {
      const pebble = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.16, 0),
        makeMaterial(0x8a8d91),
      );
      pebble.position.y = 0.08;
      group.add(pebble);
      break;
    }
    case 'flower': {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.32, 4),
        makeMaterial(0x3f7044),
      );
      stem.position.y = 0.16;
      const blossom = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.12, 0),
        makeMaterial(0xf7c548, { emissive: 0x6b4d00, emissiveIntensity: 0.35 }),
      );
      blossom.position.y = 0.36;
      group.add(stem, blossom);
      break;
    }
    default: {
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.35, 0),
        makeMaterial(0x9ca3af),
      );
      marker.position.y = 0.4;
      group.add(marker);
    }
  }

  return group;
}

/**
 * Builds a flat-shaded low-poly terrain chunk with stone road strip, crypt walls (for crypt),
 * placements, and dressing.
 */
export function buildChunkMesh(chunk: CompiledChunk, zoneKind: ZoneDef['kind']): THREE.Group {
  const group = new THREE.Group();
  group.name = `chunk_${chunk.zoneId}_${chunk.cx}_${chunk.cz}`;
  const colors = getZoneTerrainColors(zoneKind);

  const size = chunk.size;
  const segments = size;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const stride = size + 1;
  const originX = chunk.cx * size;
  const originZ = chunk.cz * size;

  for (let lz = 0; lz < stride; lz += 1) {
    for (let lx = 0; lx < stride; lx += 1) {
      const vertexIndex = lz * stride + lx;
      const height = chunk.heightGrid[vertexIndex] ?? 0;
      pos.setY(vertexIndex, height);
    }
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();

  const terrain = new THREE.Mesh(geometry, makeMaterial(colors.ground));
  terrain.position.set(originX + size * 0.5, 0, originZ + size * 0.5);
  terrain.receiveShadow = true;
  terrain.name = 'terrain';
  group.add(terrain);

  // Stone road ribbon down x = 0 for hub / road / action zones.
  if ((zoneKind === 'hub' || zoneKind === 'road' || zoneKind === 'action') && chunk.cx === 0) {
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.14, size),
      makeMaterial(colors.road, { roughness: 0.92 }),
    );
    const centerSample = chunk.heightGrid[Math.floor(stride * 0.5) * stride + Math.floor(stride * 0.5)] ?? 0;
    road.position.set(0, centerSample + 0.04, originZ + size * 0.5);
    road.name = 'stone_road';
    group.add(road);
  }

  // Dark crypt perimeter walls.
  if (zoneKind === 'crypt') {
    const wallMat = makeMaterial(0x1f1b24, { roughness: 0.95 });
    const wallH = 4.2;
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(size, wallH, 0.7), wallMat);
    northWall.position.set(originX + size * 0.5, wallH * 0.5, originZ + 0.35);
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(size, wallH, 0.7), wallMat);
    southWall.position.set(originX + size * 0.5, wallH * 0.5, originZ + size - 0.35);
    group.add(northWall, southWall);
  }

  const isClearArena = zoneKind === 'action' || zoneKind === 'duel' || zoneKind === 'hub';
  const isSightlineBlocker = (kind: ChunkEntity['kind']): boolean =>
    kind === 'tree' || kind === 'rock' || kind === 'crate' || kind === 'post';

  for (const entity of chunk.placements) {
    if (isClearArena) {
      const distSq = entity.x * entity.x + entity.z * entity.z;
      if (isSightlineBlocker(entity.kind) && distSq < 13.0 * 13.0) {
        continue;
      }
      if (Math.abs(entity.x) < 3.2) {
        continue;
      }
    }
    group.add(buildPlacementMesh(entity, zoneKind));
  }
  for (const entity of chunk.dressing) {
    if (isClearArena) {
      const distSq = entity.x * entity.x + entity.z * entity.z;
      if (isSightlineBlocker(entity.kind) && distSq < 13.0 * 13.0) {
        continue;
      }
      if (distSq < 6.0 * 6.0) {
        continue;
      }
      if (Math.abs(entity.x) < 3.2) {
        continue;
      }
    }
    group.add(buildPlacementMesh(entity, zoneKind));
  }

  return group;
}

function buildFountain(): THREE.Group {
  const fountain = new THREE.Group();
  fountain.name = 'hub_fountain';

  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.5, 0.7, 8),
    makeMaterial(0x8d9096),
  );
  basin.position.y = 0.35;

  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 1.9, 0.16, 8),
    makeMaterial(0x3b9eff, { emissive: 0x0b5ea8, emissiveIntensity: 0.55, roughness: 0.2 }),
  );
  water.position.y = 0.68;

  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.45, 1.6, 6),
    makeMaterial(0x9ea3ab),
  );
  pillar.position.y = 1.15;

  const spireCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    makeMaterial(0x7beeff, { emissive: 0x00c8ff, emissiveIntensity: 1.5, roughness: 0.2 }),
  );
  spireCrystal.position.y = 2.2;

  fountain.add(basin, water, pillar, spireCrystal);
  return fountain;
}

function buildWeathercockSpire(): THREE.Group {
  const spire = new THREE.Group();
  spire.name = 'weathercock_spire';

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.9, 1.8, 6),
    makeMaterial(0x6b6f78),
  );
  base.position.y = 0.9;

  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 1.25, 8.5, 6),
    makeMaterial(0x7f8590),
  );
  tower.position.y = 5.2;

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(1.15, 2.8, 6),
    makeMaterial(0x465266),
  );
  roof.position.y = 10.6;

  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 1.5, 4),
    makeMaterial(0xd4af37, { metalness: 0.7, roughness: 0.35 }),
  );
  rod.position.y = 12.6;

  const vane = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 0.9, 4),
    makeMaterial(0xffc857, { emissive: 0x8f5b00, emissiveIntensity: 0.6, metalness: 0.6 }),
  );
  vane.rotation.z = Math.PI * 0.5;
  vane.position.set(0.35, 13.1, 0);

  spire.add(base, tower, roof, rod, vane);
  return spire;
}

function buildDoorGroup(id: string, unlocked: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = `door_${id}`;
  group.userData = { doorId: id, unlocked };

  const frameMat = makeMaterial(0x3f434a);
  const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.0, 0.45), frameMat);
  leftPost.position.set(-1.1, 1.5, 0);
  const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.0, 0.45), frameMat);
  rightPost.position.set(1.1, 1.5, 0);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 0.5), frameMat);
  lintel.position.set(0, 3.0, 0);

  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 2.75, 0.18),
    makeMaterial(unlocked ? 0x2f855a : 0x7a3b3b, {
      emissive: unlocked ? 0x1e5638 : 0x451a1a,
      emissiveIntensity: 0.4,
    }),
  );
  panel.name = 'door_panel';
  panel.position.set(0, 1.375, 0);

  const lockGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    makeMaterial(unlocked ? 0x48bb78 : 0xf56565, {
      emissive: unlocked ? 0x2f855a : 0xc53030,
      emissiveIntensity: 1.4,
    }),
  );
  lockGem.name = 'door_lock_gem';
  lockGem.position.set(0, 3.35, 0);

  group.add(leftPost, rightPost, lintel, panel, lockGem);
  updateDoorMesh(group, unlocked);
  return group;
}

/**
 * Updates a door group's visual state (open/closed and lock gem color).
 */
export function updateDoorMesh(group: THREE.Group, unlocked: boolean): void {
  group.userData = { ...group.userData, unlocked };
  const panel = group.getObjectByName('door_panel') as THREE.Mesh | undefined;
  if (panel) {
    panel.position.y = unlocked ? 3.1 : 1.375;
    panel.visible = !unlocked;
    const mat = panel.material as THREE.MeshStandardMaterial;
    mat.color.setHex(unlocked ? 0x2f855a : 0x7a3b3b);
    mat.emissive.setHex(unlocked ? 0x1e5638 : 0x451a1a);
  }
  const gem = group.getObjectByName('door_lock_gem') as THREE.Mesh | undefined;
  if (gem) {
    const mat = gem.material as THREE.MeshStandardMaterial;
    mat.color.setHex(unlocked ? 0x48bb78 : 0xf56565);
    mat.emissive.setHex(unlocked ? 0x2f855a : 0xc53030);
  }
}

/**
 * Builds static zone landmarks, doors, portals, and unclaimed reward crystals.
 */
export function buildZoneStaticProps(
  zone: ZoneDef,
  unlockedDoorIds: readonly string[],
  claimedRewardIds: readonly string[],
): THREE.Group {
  const group = new THREE.Group();
  group.name = `zone_props_${zone.id}`;

  const unlockedSet = new Set(unlockedDoorIds);
  const claimedSet = new Set(claimedRewardIds);

  if (zone.kind === 'hub') {
    const fountain = buildFountain();
    fountain.position.set(5.5, 0, 7.5);
    group.add(fountain);

    const spire = buildWeathercockSpire();
    spire.position.set(0, 0, 18);
    group.add(spire);
  }

  for (const door of zone.doors) {
    const doorMesh = buildDoorGroup(door.id, !door.locked || unlockedSet.has(door.id));
    doorMesh.position.set(door.position.x, door.position.y, door.position.z);
    group.add(doorMesh);
  }

  for (const portal of zone.portals) {
    const portalGroup = new THREE.Group();
    portalGroup.name = `portal_${portal.id}`;
    portalGroup.position.set(portal.position.x, portal.position.y, portal.position.z);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.16, 6, 12),
      makeMaterial(0x7c5cff, { emissive: 0x5a32fa, emissiveIntensity: 1.5, roughness: 0.25 }),
    );
    ring.position.y = 1.4;
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      makeMaterial(0xc4b5fd, { emissive: 0x8b5cf6, emissiveIntensity: 1.8, roughness: 0.2 }),
    );
    core.position.y = 1.4;
    portalGroup.add(ring, core);
    group.add(portalGroup);
  }

  for (let i = 0; i < zone.itemIds.length; i += 1) {
    const itemId = zone.itemIds[i]!;
    if (claimedSet.has(itemId)) continue;
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.35, 0),
      makeMaterial(0x4fd1c5, { emissive: 0x319795, emissiveIntensity: 1.5, roughness: 0.2 }),
    );
    crystal.name = `reward_${itemId}`;
    crystal.position.set((i - (zone.itemIds.length - 1) * 0.5) * 2.2, 0.9, 2.5);
    group.add(crystal);
  }

  return group;
}

/**
 * Builds a sleek low-poly retro arcade racing vehicle aligned along +Z (front nose at +Z).
 */
export function buildVehicleMesh(): THREE.Group {
  const car = new THREE.Group();
  car.name = 'procedural_vehicle';

  const bodyMat = makeMaterial(0xd9383a, { roughness: 0.35, metalness: 0.25 });
  const trimMat = makeMaterial(0x1e242c, { roughness: 0.55, metalness: 0.3 });
  const glassMat = makeMaterial(0x63b3ed, { roughness: 0.15, metalness: 0.65, emissive: 0x0c4a6e, emissiveIntensity: 0.25 });
  const wheelMat = makeMaterial(0x11151a, { roughness: 0.92 });
  const rimMat = makeMaterial(0xcbd5e1, { roughness: 0.3, metalness: 0.6 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.42, 3.6), bodyMat);
  chassis.position.set(0, 0.42, 0);
  chassis.castShadow = true;

  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 1.35), bodyMat);
  hood.position.set(0, 0.6, 0.95);
  hood.rotation.x = 0.14;
  hood.castShadow = true;

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.1, 0.45), trimMat);
  splitter.position.set(0, 0.22, 1.72);
  const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 2.2), trimMat);
  skirtL.position.set(-0.9, 0.26, 0);
  const skirtR = skirtL.clone();
  skirtR.position.x = 0.9;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.48, 1.55), trimMat);
  cabin.position.set(0, 0.86, -0.18);
  cabin.castShadow = true;
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.42, 0.12), glassMat);
  windshield.position.set(0, 0.83, 0.56);
  windshield.rotation.x = -0.58;
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.36, 0.1), glassMat);
  rearGlass.position.set(0, 0.84, -0.92);
  rearGlass.rotation.x = 0.5;

  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.08, 0.38), trimMat);
  wing.position.set(0, 1.06, -1.62);
  const wingAccent = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.1), bodyMat);
  wingAccent.position.set(0, 1.09, -1.78);
  const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.2), trimMat);
  strutL.position.set(-0.56, 0.84, -1.58);
  const strutR = strutL.clone();
  strutR.position.x = 0.56;

  const headMat = makeMaterial(0xfffbeb, { emissive: 0xfde68a, emissiveIntensity: 1.8 });
  const tailMat = makeMaterial(0xff4d4f, { emissive: 0xef4444, emissiveIntensity: 1.6 });
  for (const xOff of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), headMat);
    hl.position.set(xOff, 0.52, 1.82);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), tailMat);
    tl.position.set(xOff, 0.56, -1.82);
    car.add(hl, tl);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 12);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.3, 8);
  hubGeo.rotateZ(Math.PI * 0.5);
  for (const [wx, wy, wz] of [[-0.92, 0.34, 1.08], [0.92, 0.34, 1.08], [-0.92, 0.34, -1.08], [0.92, 0.34, -1.08]] as const) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.position.set(wx, wy, wz);
    wheel.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.position.set(wx, wy, wz);
    car.add(wheel, hub);
  }

  car.add(chassis, hood, splitter, skirtL, skirtR, cabin, windshield, rearGlass, wing, wingAccent, strutL, strutR);
  return car;
}

/**
 * Builds a low-poly procedural enemy placeholder silhouette.
 */
export function buildEnemyPlaceholderMesh(accentColor = 0xe53e3e): THREE.Group {
  const enemy = new THREE.Group();
  enemy.name = 'enemy_placeholder';

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.92, 0.42),
    makeMaterial(0x2d3038),
  );
  torso.position.y = 1.05;

  const head = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    makeMaterial(accentColor, { emissive: accentColor, emissiveIntensity: 0.75 }),
  );
  head.position.y = 1.78;

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.58, 0.24), makeMaterial(0x1f2228));
  leftLeg.position.set(-0.19, 0.29, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.58, 0.24), makeMaterial(0x1f2228));
  rightLeg.position.set(0.19, 0.29, 0);

  enemy.add(torso, head, leftLeg, rightLeg);
  return enemy;
}

/**
 * Builds a low-poly circuit track ribbon with alternating kerbs and checkpoint gates.
 */
export function buildTrackRibbon(
  points: readonly Vec3[],
  width = 6,
  gates: readonly Vec3[] = [],
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'track_ribbon';
  if (points.length < 2) return group;

  const roadMat = makeMaterial(0x3a3e46, { roughness: 0.9 });
  const kerbRedMat = makeMaterial(0xd64545);
  const kerbWhiteMat = makeMaterial(0xe5e7eb);

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.001) continue;

    const seg = new THREE.Group();
    seg.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
    seg.rotation.y = Math.atan2(dx, dz);

    const surface = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, len), roadMat);
    const kerbMat = i % 2 === 0 ? kerbRedMat : kerbWhiteMat;
    const leftKerb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, len), kerbMat);
    leftKerb.position.set(-width * 0.5 - 0.22, 0.03, 0);
    const rightKerb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, len), kerbMat);
    rightKerb.position.set(width * 0.5 + 0.22, 0.03, 0);

    seg.add(surface, leftKerb, rightKerb);
    group.add(seg);
  }

  for (let i = 0; i < gates.length; i += 1) {
    const gatePos = gates[i]!;
    const gate = new THREE.Group();
    gate.name = `track_gate_${i}`;
    gate.position.set(gatePos.x, gatePos.y, gatePos.z);

    const postMat = makeMaterial(0x4a5568);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 0.35), postMat);
    left.position.set(-width * 0.55, 1.8, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 0.35), postMat);
    right.position.set(width * 0.55, 1.8, 0);
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(width * 1.15, 0.4, 0.4),
      makeMaterial(0x38bdf8, { emissive: 0x0284c7, emissiveIntensity: 1.2 }),
    );
    bar.position.set(0, 3.6, 0);

    gate.add(left, right, bar);
    group.add(gate);
  }

  return group;
}

/**
 * Recursively disposes all geometries and materials under an Object3D.
 */
export function disposeObject3D(obj: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        for (const mat of mesh.material) {
          materials.add(mat);
        }
      } else {
        materials.add(mesh.material);
      }
    }
  });

  for (const geo of geometries) {
    geo.dispose();
  }
  for (const mat of materials) {
    mat.dispose();
  }
}
