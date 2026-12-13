import * as THREE from 'three';
import type { CanonicalRig } from '../rig/canonicalRig';
import { createXpbdSimulation, makeDistanceConstraint, type DistanceConstraint } from './xpbd';

export interface ProceduralAttachmentOptions {
  hair: 'none' | 'crest' | 'swept';
  cape: boolean;
  headScale: number;
  color: string;
}

export interface ProceduralAttachments {
  update(deltaSeconds: number): void;
  dispose(): void;
}

/** Builds deterministic, runtime-only hair and cloth attachments without external assets. */
export function createProceduralAttachments(rig: CanonicalRig, options: ProceduralAttachmentOptions): ProceduralAttachments {
  const owned: Array<{ group: THREE.Group; geometries: THREE.BufferGeometry[]; materials: THREE.Material[] }> = [];
  const updateFns: Array<(dt: number) => void> = [];
  const hairScale = Math.max(0.1, Number.isFinite(options.headScale) ? options.headScale : 1);
  const color = new THREE.Color(options.color);

  if (options.hair !== 'none') {
    const group = new THREE.Group();
    group.name = `proceduralHair_${options.hair}`;
    // Parent to head so the complete style follows head animation. Coordinates are head-local.
    rig.bones.head.add(group);
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const capGeo = new THREE.SphereGeometry(0.102 * hairScale, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
    capGeo.translate(0, 0.065 * hairScale, 0);
    const hairMat = new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.02, flatShading: true, side: THREE.DoubleSide });
    const cap = new THREE.Mesh(capGeo, hairMat);
    cap.name = 'generatedScalpCap';
    group.add(cap);
    geometries.push(capGeo); materials.push(hairMat);

    // Low-poly swept/crest mass, laid behind the forehead (+Z) and rising from the scalp.
    const massGeo = createHairMass(options.hair, hairScale);
    const mass = new THREE.Mesh(massGeo, hairMat);
    mass.name = `${options.hair}Mass`;
    group.add(mass);
    geometries.push(massGeo);

    // A short guide chain and fine point splats provide a small amount of deterministic secondary motion.
    const guideCount = options.hair === 'crest' ? 5 : 7;
    const nodes = 5;
    const rest = new Float32Array(guideCount * nodes * 3);
    const inverseMass = new Float32Array(guideCount * nodes);
    for (let g = 0; g < guideCount; g++) {
      const u = g / (guideCount - 1);
      const x = (u - 0.5) * (options.hair === 'crest' ? 0.072 : 0.095) * hairScale;
      const y = (0.115 + (options.hair === 'crest' ? 0.025 : 0.012) * Math.sin(u * Math.PI)) * hairScale;
      const z = options.hair === 'crest' ? 0.015 * hairScale : (0.005 - 0.045 * u) * hairScale;
      for (let i = 0; i < nodes; i++) {
        const particle = g * nodes + i;
        rest.set([
          x + i * (u - 0.5) * 0.012 * hairScale,
          y - i * 0.012 * hairScale,
          z - i * 0.034 * hairScale,
        ], particle * 3);
        inverseMass[particle] = i === 0 ? 0 : 1;
      }
    }
    const constraints: DistanceConstraint[] = [];
    for (let g = 0; g < guideCount; g++) {
      for (let i = 0; i < nodes - 1; i++) {
        const a = g * nodes + i;
        constraints.push(makeDistanceConstraint(rest, a, a + 1, 0.000002));
        if (i + 2 < nodes) constraints.push(makeDistanceConstraint(rest, a, a + 2, 0.000009));
      }
    }
    const simulation = createXpbdSimulation({
      rest,
      inverseMass,
      constraints,
      acceleration(particle, time, out) {
        out[0] = Math.sin(time * 3.2 + particle * 0.21) * 1.25;
        out[1] = -0.9;
        out[2] = -0.4 + Math.sin(time * 1.75) * 0.55;
      },
      collide(positions, previous, particle) {
        const at = particle * 3;
        const offset = 0.083 * hairScale;
        const length = Math.hypot(positions[at], positions[at + 1] - offset, positions[at + 2]);
        const radius = 0.098 * hairScale;
        if (length >= radius || length < 1e-8) return;
        const scale = radius / length;
        positions[at] *= scale;
        positions[at + 1] = offset + (positions[at + 1] - offset) * scale;
        positions[at + 2] *= scale;
        previous.set(positions.subarray(at, at + 3), at);
      },
    });
    const dotsPerEdge = 6;
    const pointPositions = new Float32Array(guideCount * (nodes - 1) * dotsPerEdge * 3);
    const tangents = new Float32Array(pointPositions.length);
    const strandGeo = new THREE.BufferGeometry();
    strandGeo.setAttribute('position', new THREE.BufferAttribute(pointPositions, 3).setUsage(THREE.DynamicDrawUsage));
    strandGeo.setAttribute('guideTangent', new THREE.BufferAttribute(tangents, 3).setUsage(THREE.DynamicDrawUsage));
    const strandMat = new THREE.ShaderMaterial({
      uniforms: { tint: { value: color.clone().lerp(new THREE.Color('#e5b986'), 0.24) }, size: { value: 16 * hairScale } },
      vertexShader: `
        attribute vec3 guideTangent;
        uniform float size;
        varying vec2 projectedTangent;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vec3 tangent = mat3(modelViewMatrix) * guideTangent;
          vec2 axis = tangent.xy;
          projectedTangent = length(axis) > 0.0001 ? normalize(axis) : vec2(0.0, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp(size / sqrt(max(1.0, -view.z)), 3.0, 18.0);
        }
      `,
      fragmentShader: `
        uniform vec3 tint;
        varying vec2 projectedTangent;
        void main() {
          vec2 uv = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;
          vec2 perpendicular = vec2(-projectedTangent.y, projectedTangent.x);
          float distanceToStrand = length(vec2(dot(uv, projectedTangent), 3.0 * dot(uv, perpendicular)));
          float alpha = 1.0 - smoothstep(0.55, 1.0, distanceToStrand);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(tint, 0.7 * alpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    const strands = new THREE.Points(strandGeo, strandMat);
    strands.name = 'simulatedHairGuideSplats';
    strands.userData.nativeOnly = true;
    strands.frustumCulled = false;
    group.add(strands);
    geometries.push(strandGeo); materials.push(strandMat);
    const updatePoints = () => {
      let at = 0;
      const guidePositions = simulation.positions;
      for (let g = 0; g < guideCount; g++) {
        for (let i = 0; i < nodes - 1; i++) {
          const a = (g * nodes + i) * 3;
          for (let sample = 0; sample < dotsPerEdge; sample++) {
            const t = sample / dotsPerEdge;
            for (let axis = 0; axis < 3; axis++) {
              const delta = guidePositions[a + 3 + axis] - guidePositions[a + axis];
              pointPositions[at] = guidePositions[a + axis] + delta * t;
              tangents[at++] = delta;
            }
          }
        }
      }
      strandGeo.attributes.position.needsUpdate = true;
      strandGeo.attributes.guideTangent.needsUpdate = true;
    };
    updatePoints();
    updateFns.push((dt) => { if (simulation.update(dt)) updatePoints(); });
    owned.push({ group, geometries, materials });
  }

  if (options.cape) {
    const group = new THREE.Group();
    group.name = 'proceduralCape';
    // Chest bone parenting keeps the pinned edge attached through animation; all cloth coordinates are local.
    rig.bones.chest.add(group);
    const nx = 11, ny = 15, count = nx * ny;
    const rest = new Float32Array(count * 3);
    const inverseMass = new Float32Array(count).fill(1, nx);
    const idx = (x: number, y: number) => y * nx + x;
    for (let y = 0; y < ny; y++) {
      const t = y / (ny - 1);
      const width = 0.30 + 0.13 * t;
      for (let x = 0; x < nx; x++) {
        const k = idx(x, y), u = x / (nx - 1) - 0.5;
        const px = u * width;
        const py = 0.10 - t * 0.59;
        const pz = -0.145 - 0.055 * t + 0.012 * Math.abs(u) * t;
        rest.set([px, py, pz], k * 3);
      }
    }
    const indices: number[] = [];
    for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const a = idx(x,y), b = idx(x+1,y), c = idx(x,y+1), d = idx(x+1,y+1);
      indices.push(a,c,b,b,c,d);
    }
    const constraints: DistanceConstraint[] = [];
    const link = (a: number, b: number, compliance: number) =>
      constraints.push(makeDistanceConstraint(rest, a, b, compliance));
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const a = idx(x, y);
        if (x + 1 < nx) link(a, idx(x + 1, y), 0.000001);
        if (y + 1 < ny) link(a, idx(x, y + 1), 0.000001);
        if (x + 1 < nx && y + 1 < ny) {
          link(a, idx(x + 1, y + 1), 0.00001);
          link(idx(x + 1, y), idx(x, y + 1), 0.00001);
        }
        if (x + 2 < nx) link(a, idx(x + 2, y), 0.0005);
        if (y + 2 < ny) link(a, idx(x, y + 2), 0.0005);
      }
    }
    const root = rig.rootGroup.position;
    const previousRoot = root.clone();
    const movement = new THREE.Vector3();
    const worldToChest = new THREE.Quaternion();
    const simulation = createXpbdSimulation({
      rest,
      inverseMass,
      constraints,
      acceleration(i, time, out) {
        out[0] = Math.sin(time * 2.1 + i * 0.08) * 0.9 - movement.x * 2.0;
        out[1] = -9.81;
        out[2] = Math.sin(time * 1.6 + i * 0.04) * 1.55 - movement.z * 2.8;
      },
      collide(positions, previous, particle) {
        const axis = particle * 3 + 2;
        if (positions[axis] > -0.130) {
          positions[axis] = -0.130;
          previous[axis] = Math.min(previous[axis], positions[axis]);
        }
      },
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(simulation.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.92, side: THREE.DoubleSide, flatShading: true });
    const cloth = new THREE.Mesh(geo, material);
    cloth.name = 'proceduralCapePanel';
    cloth.frustumCulled = false;
    group.add(cloth);
    updateFns.push((dt) => {
      movement.copy(root).sub(previousRoot);
      previousRoot.copy(root);
      if (movement.lengthSq() > 1) {
        simulation.reset();
        movement.set(0, 0, 0);
      } else {
        rig.bones.chest.getWorldQuaternion(worldToChest);
        movement.applyQuaternion(worldToChest.invert()).divideScalar(Math.max(dt, 1 / 120));
      }
      if (!simulation.update(dt)) return;
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    });
    owned.push({ group, geometries: [geo], materials: [material] });
  }

  return {
    update(deltaSeconds) { if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return; for (const fn of updateFns) fn(Math.min(deltaSeconds, 0.1)); },
    dispose() {
      for (const item of owned) {
        item.group.removeFromParent();
        for (const geometry of item.geometries) geometry.dispose();
        for (const material of item.materials) material.dispose();
      }
      owned.length = 0; updateFns.length = 0;
    },
  };
}

function createHairMass(style: 'crest' | 'swept', scale: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, style === 'crest' ? 7 : 9, 5);
  const position = geo.attributes.position as THREE.BufferAttribute;
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
    const front = Math.max(0, z);
    position.setXYZ(i,
      x*(style==='crest'?0.057:0.068)*scale,
      (y*(style==='crest'?0.058:0.048)+(style==='crest'?0.113+front*0.025:0.12+front*0.012))*scale,
      (z*(style==='crest'?0.085:0.082)+(style==='crest'?0.0:-0.012))*scale,
    );
  }
  geo.computeVertexNormals();
  return geo;
}
