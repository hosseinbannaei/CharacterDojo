import * as THREE from 'three';

export interface CombatVfxActiveCounts {
  projectiles: number;
  slashArcs: number;
  sparks: number;
  rings: number;
}

export interface CombatVfx {
  spawnProjectile: (
    from: THREE.Vector3,
    to: THREE.Vector3,
    color?: number,
    speed?: number,
    isEnemyOrb?: boolean,
  ) => void;
  spawnSlashArc: (pos: THREE.Vector3, yaw: number, comboStep: number, color?: number) => void;
  spawnHitSparks: (pos: THREE.Vector3, color?: number, count?: number) => void;
  spawnImpactRing: (pos: THREE.Vector3, color?: number) => void;
  update: (dt: number) => void;
  getActiveCounts: () => CombatVfxActiveCounts;
  clear: () => void;
  dispose: () => void;
}

interface DisposableEffect {
  object: THREE.Object3D;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

interface ProjectileEffect extends DisposableEffect {
  direction: THREE.Vector3;
  speed: number;
  traveled: number;
  maxDistance: number;
}

interface SlashArcEffect extends DisposableEffect {
  age: number;
  duration: number;
  comboStep: number;
  baseScale: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
}

interface SparkBurstEffect extends DisposableEffect {
  age: number;
  duration: number;
  particles: SparkParticle[];
}

interface ImpactRingEffect extends DisposableEffect {
  age: number;
  duration: number;
}

const DEFAULT_PLAYER_BOLT_SPEED = 28;
const DEFAULT_ENEMY_ORB_SPEED = 13;
const SLASH_DURATION = 0.22;
const SPARK_DURATION = 0.35;
const SPARK_GRAVITY = -18;
const RING_DURATION = 0.28;
const SLASH_THETA_LENGTH = 2.1;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

function disposeEffect(scene: THREE.Scene, effect: DisposableEffect): void {
  scene.remove(effect.object);
  for (const geometry of effect.geometries) {
    geometry.dispose();
  }
  for (const material of effect.materials) {
    material.dispose();
  }
}

export function createCombatVfx(scene: THREE.Scene): CombatVfx {
  const projectiles: ProjectileEffect[] = [];
  const slashArcs: SlashArcEffect[] = [];
  const sparks: SparkBurstEffect[] = [];
  const rings: ImpactRingEffect[] = [];
  let disposed = false;

  const spawnProjectile = (
    from: THREE.Vector3,
    to: THREE.Vector3,
    color?: number,
    speed?: number,
    isEnemyOrb = false,
  ): void => {
    if (disposed) return;

    const delta = new THREE.Vector3().subVectors(to, from);
    const maxDistance = delta.length();
    if (maxDistance <= 1e-4) return;

    const direction = delta.divideScalar(maxDistance);
    const resolvedSpeed = speed ?? (isEnemyOrb ? DEFAULT_ENEMY_ORB_SPEED : DEFAULT_PLAYER_BOLT_SPEED);
    const resolvedColor = color ?? (isEnemyOrb ? 0xff4d6d : 0x5be7ff);

    const group = new THREE.Group();
    group.position.copy(from);
    group.quaternion.setFromUnitVectors(UP_AXIS, direction);

    const boltGeo = isEnemyOrb
      ? new THREE.CylinderGeometry(0.08, 0.14, 0.55, 8)
      : new THREE.CylinderGeometry(0.035, 0.055, 0.85, 8);
    const boltMat = new THREE.MeshBasicMaterial({
      color: resolvedColor,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const boltMesh = new THREE.Mesh(boltGeo, boltMat);
    group.add(boltMesh);

    const coreGeo = new THREE.OctahedronGeometry(isEnemyOrb ? 0.2 : 0.11, 1);
    const coreMat = new THREE.MeshBasicMaterial({
      color: isEnemyOrb ? 0xffe0e6 : 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.y = isEnemyOrb ? 0 : 0.2;
    group.add(coreMesh);

    scene.add(group);
    projectiles.push({
      object: group,
      geometries: [boltGeo, coreGeo],
      materials: [boltMat, coreMat],
      direction,
      speed: Math.max(0.01, resolvedSpeed),
      traveled: 0,
      maxDistance,
    });
  };

  const spawnSlashArc = (pos: THREE.Vector3, yaw: number, comboStep: number, color?: number): void => {
    if (disposed) return;

    const step = comboStep === 2 ? 2 : comboStep >= 3 ? 3 : 1;
    const isFinisher = step === 3;
    const innerRadius = isFinisher ? 0.95 : 0.75;
    const outerRadius = isFinisher ? 1.95 : 1.35;
    const resolvedColor = color ?? (isFinisher ? 0xff4b2b : step === 2 ? 0xffd166 : 0x7ce8ff);

    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;

    const arcGeo = new THREE.RingGeometry(
      innerRadius,
      outerRadius,
      20,
      1,
      -SLASH_THETA_LENGTH * 0.5,
      SLASH_THETA_LENGTH,
    );
    const arcMat = new THREE.MeshBasicMaterial({
      color: resolvedColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isFinisher ? 0.95 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const arcMesh = new THREE.Mesh(arcGeo, arcMat);
    const geometries: THREE.BufferGeometry[] = [arcGeo];
    const materials: THREE.Material[] = [arcMat];

    if (step === 1) {
      // Horizontal right -> left sweep
      arcMesh.rotation.set(-Math.PI * 0.5, 0, Math.PI * 0.12);
    } else if (step === 2) {
      // Rising diagonal left -> right sweep
      arcMesh.rotation.set(-Math.PI * 0.38, -0.25, -Math.PI * 0.28);
    } else {
      // Huge spinning overhead crimson-gold finisher
      arcMesh.rotation.set(Math.PI * 0.08, 0, Math.PI * 0.5);
      const innerFinisherGeo = new THREE.RingGeometry(
        innerRadius * 0.8,
        outerRadius * 0.88,
        20,
        1,
        -SLASH_THETA_LENGTH * 0.5,
        SLASH_THETA_LENGTH,
      );
      const innerFinisherMat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const innerMesh = new THREE.Mesh(innerFinisherGeo, innerFinisherMat);
      innerMesh.rotation.copy(arcMesh.rotation);
      group.add(innerMesh);
      geometries.push(innerFinisherGeo);
      materials.push(innerFinisherMat);
    }

    group.add(arcMesh);
    scene.add(group);

    slashArcs.push({
      object: group,
      geometries,
      materials,
      age: 0,
      duration: SLASH_DURATION,
      comboStep: step,
      baseScale: isFinisher ? 1.25 : 1,
    });
  };

  const spawnHitSparks = (pos: THREE.Vector3, color = 0xffd166, count = 14): void => {
    if (disposed) return;

    const clampedCount = Math.max(12, Math.min(16, Math.round(count)));
    const group = new THREE.Group();
    group.position.copy(pos);

    const sparkGeo = new THREE.TetrahedronGeometry(0.065, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const particles: SparkParticle[] = [];
    for (let i = 0; i < clampedCount; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat);
      const angle = (i / clampedCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const elevation = 0.2 + Math.random() * 0.95;
      const speed = 3.2 + Math.random() * 4.2;
      const velocity = new THREE.Vector3(
        Math.cos(angle) * speed,
        elevation * speed * 0.9,
        Math.sin(angle) * speed,
      );
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      group.add(mesh);
      particles.push({ mesh, velocity });
    }

    scene.add(group);
    sparks.push({
      object: group,
      geometries: [sparkGeo],
      materials: [sparkMat],
      age: 0,
      duration: SPARK_DURATION,
      particles,
    });
  };

  const spawnImpactRing = (pos: THREE.Vector3, color = 0x7ce8ff): void => {
    if (disposed) return;

    const ringGeo = new THREE.RingGeometry(0.18, 0.34, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.copy(pos);
    ringMesh.rotation.x = -Math.PI * 0.5;

    scene.add(ringMesh);
    rings.push({
      object: ringMesh,
      geometries: [ringGeo],
      materials: [ringMat],
      age: 0,
      duration: RING_DURATION,
    });
  };

  const update = (dt: number): void => {
    if (disposed || dt <= 0) return;

    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      const stepDist = p.speed * dt;
      p.traveled += stepDist;
      p.object.position.addScaledVector(p.direction, stepDist);
      if (p.traveled >= p.maxDistance) {
        disposeEffect(scene, p);
        projectiles.splice(i, 1);
      }
    }

    for (let i = slashArcs.length - 1; i >= 0; i--) {
      const arc = slashArcs[i];
      arc.age += dt;
      const t = Math.min(1, arc.age / arc.duration);
      const scale = arc.baseScale * (1 + t * 0.28);
      arc.object.scale.setScalar(scale);
      if (arc.comboStep === 3) {
        arc.object.rotation.y += dt * 10;
      } else {
        arc.object.rotation.y += dt * (arc.comboStep === 1 ? 3.5 : -3.5);
      }
      const opacity = (1 - t) * (arc.comboStep === 3 ? 0.95 : 0.85);
      for (const mat of arc.materials) {
        if (mat instanceof THREE.MeshBasicMaterial) {
          mat.opacity = opacity;
        }
      }
      if (arc.age >= arc.duration) {
        disposeEffect(scene, arc);
        slashArcs.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const burst = sparks[i];
      burst.age += dt;
      const t = Math.min(1, burst.age / burst.duration);
      for (const particle of burst.particles) {
        particle.velocity.y += SPARK_GRAVITY * dt;
        particle.mesh.position.addScaledVector(particle.velocity, dt);
        particle.mesh.rotation.x += dt * 8;
        particle.mesh.rotation.y += dt * 6;
      }
      const mat = burst.materials[0];
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = 1 - t;
      }
      if (burst.age >= burst.duration) {
        disposeEffect(scene, burst);
        sparks.splice(i, 1);
      }
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.age += dt;
      const t = Math.min(1, ring.age / ring.duration);
      const scale = 1 + t * 3.8;
      ring.object.scale.setScalar(scale);
      const mat = ring.materials[0];
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = (1 - t) * 0.9;
      }
      if (ring.age >= ring.duration) {
        disposeEffect(scene, ring);
        rings.splice(i, 1);
      }
    }
  };

  const getActiveCounts = (): CombatVfxActiveCounts => ({
    projectiles: projectiles.length,
    slashArcs: slashArcs.length,
    sparks: sparks.length,
    rings: rings.length,
  });

  const clear = (): void => {
    for (const p of projectiles) disposeEffect(scene, p);
    for (const arc of slashArcs) disposeEffect(scene, arc);
    for (const burst of sparks) disposeEffect(scene, burst);
    for (const ring of rings) disposeEffect(scene, ring);
    projectiles.length = 0;
    slashArcs.length = 0;
    sparks.length = 0;
    rings.length = 0;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    clear();
  };

  return {
    spawnProjectile,
    spawnSlashArc,
    spawnHitSparks,
    spawnImpactRing,
    update,
    getActiveCounts,
    clear,
    dispose,
  };
}
