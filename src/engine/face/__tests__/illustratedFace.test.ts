import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRegularHumanPreset } from '../../body/starters';
import { compileProceduralBody } from '../../procedural/body';
import { makeCharacterDocument, readCharacterDocument } from '../../procedural/document';
import { createProceduralFace } from '../../procedural/face';
import { computeBoneRestWorldPositions } from '../../rig/canonicalRig';
import { CharacterProjectV1Schema, type CharacterProjectV1 } from '../../schema/characterSchema';
import {
  buildIllustratedFaceLayers,
  DEFAULT_ILLUSTRATED_FACE_SPEC,
} from '../illustratedFace';

function makeRegularHumanProject(face: CharacterProjectV1['proceduralBody']['face']): CharacterProjectV1 {
  const preset = createRegularHumanPreset();
  return CharacterProjectV1Schema.parse({
    buildMode: 'procedural',
    proportions: preset.proportions,
    proceduralBody: {
      ...preset.proceduralBody,
      face,
    },
    faceMask: preset.faceMask,
    material: preset.material,
    parts: preset.parts,
  });
}

describe('illustrated human face', () => {
  it('builds individually editable layers with required features and monotonic depth ordering', () => {
    const layers = buildIllustratedFaceLayers(DEFAULT_ILLUSTRATED_FACE_SPEC);
    const parts = new Set(layers.map((l) => l.part));

    expect(parts.has('sclera')).toBe(true);
    expect(parts.has('iris')).toBe(true);
    expect(parts.has('pupil')).toBe(true);
    expect(parts.has('highlight')).toBe(true);
    expect(parts.has('upperLid')).toBe(true);
    expect(parts.has('upperCrease')).toBe(true);
    expect(parts.has('lowerLid')).toBe(true);
    expect(parts.has('brow')).toBe(true);
    expect(parts.has('nose')).toBe(true);
    expect(parts.has('lipUpper')).toBe(true);
    expect(parts.has('lipLower')).toBe(true);
    expect(parts.has('lipLine')).toBe(true);

    const depthOf = (part: string) => layers.find((l) => l.part === part)!.depth;
    expect(depthOf('sclera')).toBeLessThan(depthOf('iris'));
    expect(depthOf('iris')).toBeLessThan(depthOf('pupil'));
    expect(depthOf('pupil')).toBeLessThan(depthOf('highlight'));
    expect(depthOf('highlight')).toBeLessThan(depthOf('upperLid'));
    expect(depthOf('lipLower')).toBeLessThan(depthOf('lipLine'));
    expect(depthOf('lipUpper')).toBeLessThan(depthOf('lipLine'));
  });

  it('projects cleanly onto the Regular Human head with symmetry and tight profile clearance', () => {
    const project = makeRegularHumanProject('illustrated');
    const bodyMeshes = compileProceduralBody(project.proceduralBody, project.proportions);
    const headMesh = bodyMeshes.find((m) => m.slot === 'head');
    expect(headMesh).toBeDefined();

    const headBone = computeBoneRestWorldPositions(project.proportions).head;
    const face = createProceduralFace(bodyMeshes, project);

    const meshNames = face.group.children.map((c) => c.name);
    expect(meshNames).toContain('face_illustrated_sclera');
    expect(meshNames).toContain('face_illustrated_iris');
    expect(meshNames).toContain('face_illustrated_pupil');
    expect(meshNames).toContain('face_illustrated_highlight');
    expect(meshNames).toContain('face_illustrated_upperLid');
    expect(meshNames).toContain('face_illustrated_brow');
    expect(meshNames).toContain('face_illustrated_nose');
    expect(meshNames).toContain('face_illustrated_lipUpper');
    expect(meshNames).toContain('face_illustrated_lipLower');
    expect(meshNames).toContain('face_illustrated_lipLine');

    let totalTris = 0;
    const surface = new THREE.Mesh(headMesh!.geometry, new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster();
    const dir = new THREE.Vector3(0, 0, -1);

    for (const child of face.group.children) {
      const mesh = child as THREE.Mesh;
      const pos = mesh.geometry.getAttribute('position');
      expect(pos.count).toBeGreaterThanOrEqual(3);
      totalTris += pos.count / 3;

      // Verify every vertex sits cleanly in front of the head surface without floating > 6mm
      const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
      expect(Number.isFinite(box.min.x) && Number.isFinite(box.max.x)).toBe(true);

      // Bilateral symmetry check (skip highlight which shares a single key-light direction)
      if (!mesh.name.endsWith('_highlight')) {
        expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.0025);
      }

      // Sample a few vertices for profile clearance
      for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 12))) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        ray.set(new THREE.Vector3(headBone.x + vx, headBone.y + vy, headBone.z + 0.7), dir);
        const hit = ray.intersectObject(surface, false)[0];
        if (hit) {
          const zDelta = vz - (hit.point.z - headBone.z);
          expect(zDelta).toBeGreaterThan(0.0005);
          expect(zDelta).toBeLessThan(0.006);
        }
      }
    }

    // Economical triangle budget for one illustrated face
    expect(totalTris).toBeGreaterThan(150);
    expect(totalTris).toBeLessThan(3500);

    (surface.material as THREE.Material).dispose();
    face.dispose();
    for (const m of bodyMeshes) m.geometry.dispose();
  });

  it('round-trips illustrated face in CharacterDojo documents and preserves legacy face modes', () => {
    const project = makeRegularHumanProject('illustrated');
    const doc = makeCharacterDocument(project);
    const json = JSON.parse(JSON.stringify(doc));
    const parsed = readCharacterDocument(json);
    expect(parsed.project.proceduralBody.face).toBe('illustrated');

    // Legacy modes remain valid and construct geometry cleanly (blank produces empty group)
    const basePreset = createRegularHumanPreset();
    expect(basePreset.proceduralBody.face).toBe('eyes');

    for (const mode of ['eyes', 'visor', 'grin', 'blank'] as const) {
      const legacyProject = makeRegularHumanProject(mode);
      const bodyMeshes = compileProceduralBody(legacyProject.proceduralBody, legacyProject.proportions);
      const face = createProceduralFace(bodyMeshes, legacyProject);
      if (mode === 'blank') {
        expect(face.group.children.length).toBe(0);
      } else {
        expect(face.group.children.length).toBeGreaterThan(0);
      }
      face.dispose();
      for (const m of bodyMeshes) m.geometry.dispose();
    }
  });

  it('applies Symbol Color, Glow, scale, offsetY and tilt controls to the illustrated face', () => {
    const base = makeRegularHumanProject('illustrated');
    const crimson = CharacterProjectV1Schema.parse({
      ...base,
      faceMask: {
        ...base.faceMask,
        color: '#c81e3a',
        emissiveIntensity: 0.0,
      },
    });
    const glowing = CharacterProjectV1Schema.parse({
      ...crimson,
      faceMask: {
        ...crimson.faceMask,
        emissiveIntensity: 2.2,
      },
    });
    const shifted = CharacterProjectV1Schema.parse({
      ...base,
      faceMask: {
        ...base.faceMask,
        scale: 1.25,
        offsetY: 0.12,
        tilt: 12,
      },
    });

    const bodyMeshes = compileProceduralBody(base.proceduralBody, base.proportions);
    const faceBase = createProceduralFace(bodyMeshes, base);
    const faceCrimson = createProceduralFace(bodyMeshes, crimson);
    const faceGlowing = createProceduralFace(bodyMeshes, glowing);
    const faceShifted = createProceduralFace(bodyMeshes, shifted);

    const getColor = (group: THREE.Group, name: string) => {
      const mesh = group.children.find((c) => c.name === name) as THREE.Mesh;
      return (mesh.material as THREE.MeshBasicMaterial).color;
    };

    // Symbol Color changes iris and irisLower while leaving sclera and lips intact
    const baseIris = getColor(faceBase.group, 'face_illustrated_iris');
    const crimsonIris = getColor(faceCrimson.group, 'face_illustrated_iris');
    expect(crimsonIris.r).toBeGreaterThan(baseIris.r + 0.3);
    expect(getColor(faceCrimson.group, 'face_illustrated_sclera').getHex()).toBe(
      getColor(faceBase.group, 'face_illustrated_sclera').getHex(),
    );
    expect(getColor(faceCrimson.group, 'face_illustrated_lipUpper').getHex()).toBe(
      getColor(faceBase.group, 'face_illustrated_lipUpper').getHex(),
    );

    // Glow boosts iris and highlight luminance cleanly
    const glowIris = getColor(faceGlowing.group, 'face_illustrated_iris');
    const glowHighlight = getColor(faceGlowing.group, 'face_illustrated_highlight');
    const matteHighlight = getColor(faceCrimson.group, 'face_illustrated_highlight');
    expect(glowIris.r).toBeGreaterThan(crimsonIris.r * 1.8);
    expect(glowHighlight.r).toBeGreaterThan(matteHighlight.r * 1.3);

    // Scale / offsetY / tilt transform the projected geometry
    const baseBox = new THREE.Box3().setFromObject(faceBase.group);
    const shiftedBox = new THREE.Box3().setFromObject(faceShifted.group);
    expect(shiftedBox.getCenter(new THREE.Vector3()).y).toBeGreaterThan(baseBox.getCenter(new THREE.Vector3()).y + 0.01);
    expect(shiftedBox.getSize(new THREE.Vector3()).x).toBeGreaterThan(baseBox.getSize(new THREE.Vector3()).x);

    faceBase.dispose();
    faceCrimson.dispose();
    faceGlowing.dispose();
    faceShifted.dispose();
    for (const m of bodyMeshes) m.geometry.dispose();
  });
});
