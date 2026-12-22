import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCombatVfx } from '../combatVfx';

describe('createCombatVfx', () => {
  it('increments active counts when spawning each effect type', () => {
    const scene = new THREE.Scene();
    const vfx = createCombatVfx(scene);

    expect(vfx.getActiveCounts()).toEqual({
      projectiles: 0,
      slashArcs: 0,
      sparks: 0,
      rings: 0,
    });

    vfx.spawnProjectile(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 14));
    vfx.spawnProjectile(new THREE.Vector3(2, 1, 0), new THREE.Vector3(2, 1, 6.5), 0xff4d6d, undefined, true);
    vfx.spawnSlashArc(new THREE.Vector3(0, 1, 0), 0, 1);
    vfx.spawnSlashArc(new THREE.Vector3(0, 1, 0), 0.5, 2);
    vfx.spawnSlashArc(new THREE.Vector3(0, 1, 0), -0.5, 3);
    vfx.spawnHitSparks(new THREE.Vector3(0, 1, 0));
    vfx.spawnImpactRing(new THREE.Vector3(0, 0.05, 0));

    expect(vfx.getActiveCounts()).toEqual({
      projectiles: 2,
      slashArcs: 3,
      sparks: 1,
      rings: 1,
    });
    expect(scene.children.length).toBe(7);

    vfx.dispose();
  });

  it('expires all effects cleanly back to 0 during update(dt)', () => {
    const scene = new THREE.Scene();
    const vfx = createCombatVfx(scene);

    vfx.spawnProjectile(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 14), undefined, 28);
    vfx.spawnSlashArc(new THREE.Vector3(0, 1, 0), 0, 3);
    vfx.spawnHitSparks(new THREE.Vector3(0, 1, 0), 0xffaa00, 15);
    vfx.spawnImpactRing(new THREE.Vector3(0, 0, 0));

    vfx.update(0.1);
    expect(vfx.getActiveCounts()).toEqual({
      projectiles: 1,
      slashArcs: 1,
      sparks: 1,
      rings: 1,
    });

    vfx.update(0.5);
    expect(vfx.getActiveCounts()).toEqual({
      projectiles: 0,
      slashArcs: 0,
      sparks: 0,
      rings: 0,
    });
    expect(scene.children.length).toBe(0);

    vfx.dispose();
  });

  it('dispose() removes all active children and prevents further spawns', () => {
    const scene = new THREE.Scene();
    const vfx = createCombatVfx(scene);

    vfx.spawnProjectile(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 0, 0));
    vfx.spawnSlashArc(new THREE.Vector3(0, 1, 0), 0, 1);
    vfx.spawnHitSparks(new THREE.Vector3(0, 1, 0));
    vfx.spawnImpactRing(new THREE.Vector3(0, 0, 0));

    expect(scene.children.length).toBe(4);

    vfx.dispose();

    expect(scene.children.length).toBe(0);
    expect(vfx.getActiveCounts()).toEqual({
      projectiles: 0,
      slashArcs: 0,
      sparks: 0,
      rings: 0,
    });

    vfx.spawnImpactRing(new THREE.Vector3(0, 0, 0));
    expect(scene.children.length).toBe(0);
  });
});
