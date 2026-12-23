import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildInitialHudSnapshot,
  createDefaultSaveForProject,
  createPlayerGame,
  getLightingPresetForZone,
} from '../playerGame';
import type { WrenchProjectDocument } from '../../engine/project/projectSchema';

function makeMinimalProject(): WrenchProjectDocument {
  return {
    format: 'wrench.project',
    version: 1,
    projectId: 'test_proj',
    name: 'Test Project',
    startZoneId: 'hub',
    generatorVersion: '1.0.0',
    seed: 1337,
    characters: [
      {
        id: 'hero',
        name: 'Hero',
      } as WrenchProjectDocument['characters'][number],
    ],
    zones: [
      {
        id: 'hub',
        name: 'Hub Plaza',
        kind: 'hub',
        chunks: ['0,0'],
        bounds: { min: { x: -32, y: 0, z: -32 }, max: { x: 32, y: 16, z: 32 } },
        spawns: [{ id: 's0', position: { x: 1, y: 0, z: 2 }, rotationY: 0 }],
        doors: [],
        npcs: [],
        portals: [],
        encounterIds: [],
        itemIds: [],
        audioCueIds: [],
        tags: [],
      },
      {
        id: 'crypt_hall',
        name: 'Crypt Hall',
        kind: 'crypt',
        chunks: ['0,0'],
        bounds: { min: { x: -24, y: 0, z: -24 }, max: { x: 24, y: 12, z: 24 } },
        spawns: [{ id: 's0', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }],
        doors: [],
        npcs: [],
        portals: [],
        encounterIds: [],
        itemIds: [],
        audioCueIds: [],
        tags: [],
      },
    ],
    encounters: [],
    fighterRules: [],
    raceCourses: [],
    quests: [],
    items: [],
    dialogue: [],
    storyScenes: [],
    audioCueIds: [],
    editorMeta: { createdAt: '', updatedAt: '', notes: '' },
    revision: 1,
  };
}

describe('playerRuntime', () => {
  it('exports createPlayerGame and pure helpers', () => {
    expect(typeof createPlayerGame).toBe('function');
    expect(typeof createDefaultSaveForProject).toBe('function');
    expect(typeof buildInitialHudSnapshot).toBe('function');
    expect(typeof getLightingPresetForZone).toBe('function');
  });

  it('has zero editor or premade asset imports in playerGame.ts', () => {
    const src = readFileSync(resolve(__dirname, '../playerGame.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"][^'"]*App(\.tsx)?['"]/);
    expect(src).not.toMatch(/from\s+['"][^'"]*components\/steps\//);
    expect(src).not.toMatch(/from\s+['"][^'"]*store\//);
    expect(src).not.toMatch(/public\/assets\//);
  });

  it('maps zone kinds to expected lighting presets', () => {
    expect(getLightingPresetForZone('hub')).toBe('daylight');
    expect(getLightingPresetForZone('crypt')).toBe('horror');
    expect(getLightingPresetForZone('duel')).toBe('arena');
    expect(getLightingPresetForZone('road')).toBe('dusk');
    expect(getLightingPresetForZone('circuit')).toBe('daylight');
    expect(getLightingPresetForZone('action')).toBe('daylight');
  });

  it('creates a valid default save and initial HUD snapshot', () => {
    const project = makeMinimalProject();
    const save = createDefaultSaveForProject(project, 'build_42');
    expect(save.format).toBe('wrench.save');
    expect(save.buildId).toBe('build_42');
    expect(save.zoneId).toBe('hub');
    expect(save.position).toEqual({ x: 1, y: 0, z: 2 });

    const hud = buildInitialHudSnapshot(project, project.zones[1], save);
    expect(hud.zoneId).toBe('crypt_hall');
    expect(hud.zoneKind).toBe('crypt');
    expect(hud.cameraMode).toBe('third-person');
    expect(hud.personality).toBe('poised');
    expect(hud.quality).toBe('standard');
    expect(hud.muted).toBe(true);
    expect(hud.netStatus).toBe('disconnected');
  });

  it('wires runtime setLighting updates into playerGame applyLighting for hero and zone actors', () => {
    const src = readFileSync(resolve(__dirname, '../playerGame.ts'), 'utf8');
    expect(src).toMatch(/setLighting\(mode:\s*ViewportLightingMode\):\s*void/);
    expect(src).toMatch(/heroActor\.setLighting\(viewportLighting\)/);
    expect(src).toMatch(/enemyActor\?\.setLighting\(viewportLighting\)/);
    expect(src).toMatch(/npc\.setLighting\(viewportLighting\)/);
    expect(src).toMatch(/remote\.setLighting\(viewportLighting\)/);
  });
});
