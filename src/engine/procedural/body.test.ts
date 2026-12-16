import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { compileHairRecipe } from '../hair/compiler';
import { emptyHairRecipe, newHairGuide } from '../hair/recipe';
import { CharacterProjectV1Schema, ProceduralBodySchema, ProportionsSchema } from '../schema/characterSchema';
import { compileProceduralBody } from './body';
import { createProceduralFace } from './face';
import { createProceduralActor, makeCharacterDocument } from './runtime';

describe('procedural character', () => {
  it('regenerates a complete segmented body and vector face from JSON alone', () => {
    const project = CharacterProjectV1Schema.parse({ buildMode: 'procedural' });
    const reload = CharacterProjectV1Schema.parse(JSON.parse(JSON.stringify(project)));
    const first = compileProceduralBody(project.proceduralBody, project.proportions);
    const second = compileProceduralBody(reload.proceduralBody, reload.proportions);
    expect(first.map(({ slot }) => slot)).toEqual([
      'pelvis', 'torso', 'torso', 'neck', 'head',
      'upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot',
      'upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot',
    ]);
    for (let i = 0; i < first.length; i++) {
      const geometry = first[i].geometry;
      expect(geometry.getAttribute('position').array).toEqual(second[i].geometry.getAttribute('position').array);
      expect(geometry.getAttribute('_outlineNormal').count).toBe(geometry.getAttribute('position').count);
      expect(geometry.getAttribute('skinWeight').getX(0)).toBe(1);
    }
    const face = createProceduralFace(first, reload);
    expect(face.group.children).toHaveLength(2);
    face.dispose();
    for (const { geometry } of [...first, ...second]) geometry.dispose();
  });

  it('rebuilds authored hair from the character document and moves only its free sections', () => {
    const recipe = { ...emptyHairRecipe(), guides: [newHairGuide('sweep')] };
    const project = CharacterProjectV1Schema.parse({
      buildMode: 'procedural',
      proceduralBody: { hair: 'authored', hairRecipe: recipe, face: 'blank' },
    });
    const saved = JSON.parse(JSON.stringify(makeCharacterDocument(project)));
    const actor = createProceduralActor(saved);
    try {
      const hair = actor.rig.bones.head.getObjectByName('procedural_authored_hair')!;
      expect(hair).toBeDefined();
      const mesh = hair.children[0] as THREE.Mesh;
      const positions = mesh.geometry.getAttribute('position');
      const rest = compileHairRecipe(recipe, 'low');
      expect(positions.array).toEqual(rest.position);
      actor.update(1 / 60);
      actor.object.rotation.y += 0.45;
      actor.update(1 / 60);
      expect(positions.getX(rest.bindings[0].start)).toBe(rest.position[rest.bindings[0].start * 3]);
      expect(positions.array).not.toEqual(rest.position);
    } finally {
      actor.dispose();
    }
  });

  it('meshes continuous mode as a connected closed surface with normalized weights', () => {
    const recipe = ProceduralBodySchema.parse({ topology: 'continuous' });
    const [{ geometry }] = compileProceduralBody(recipe, ProportionsSchema.parse({}));
    const index = geometry.index!;
    const position = geometry.getAttribute('position');
    const weights = geometry.getAttribute('skinWeight');
    const neighborhoods = Array.from({ length: position.count }, () => new Set<number>());
    const edges = new Map<string, { incidence: number; direction: number }>();

    for (let i = 0; i < index.count; i += 3) {
      for (let corner = 0; corner < 3; corner++) {
        const a = index.getX(i + corner);
        const b = index.getX(i + (corner + 1) % 3);
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        const edge = edges.get(key) ?? { incidence: 0, direction: 0 };
        edge.incidence++;
        edge.direction += a < b ? 1 : -1;
        edges.set(key, edge);
        neighborhoods[a].add(b);
        neighborhoods[b].add(a);
      }
    }

    const visited = new Set([0]);
    for (const vertex of visited) for (const neighbor of neighborhoods[vertex]) visited.add(neighbor);
    expect(visited.size).toBe(position.count);
    expect(index.count / 3).toBeLessThan(8000);
    expect([...edges.values()].every(({ incidence, direction }) => incidence === 2 && direction === 0)).toBe(true);
    for (let i = 0; i < position.count; i++) {
      expect(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)).toBeCloseTo(1, 5);
    }
    geometry.dispose();
  });
});
