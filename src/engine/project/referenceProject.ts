import { createRegularHumanPreset } from '../body/starters';
import { createMidnightDuchessProject } from '../procedural/midnightDuchessProject';
import { CharacterProjectV1Schema, type CharacterProjectV1 } from '../schema/characterSchema';
import { WrenchProjectDocumentSchema, type WrenchProjectDocument } from './projectSchema';

function buildRegularHumanProject(): CharacterProjectV1 {
  const preset = createRegularHumanPreset();
  return CharacterProjectV1Schema.parse({
    id: preset.id,
    name: preset.label,
    buildMode: 'procedural',
    proportions: preset.proportions,
    proceduralBody: preset.proceduralBody,
    material: preset.material,
    faceMask: preset.faceMask,
    parts: preset.parts,
  });
}

export function createReferenceShowcaseProject(seed = 1337): WrenchProjectDocument {
  const regularHuman = buildRegularHumanProject();
  const midnightDuchess = createMidnightDuchessProject();

  return WrenchProjectDocumentSchema.parse({
    format: 'wrench.project',
    version: 1,
    projectId: 'wrench_reference_showcase',
    name: 'Wrench Reference Showcase',
    startZoneId: 'hub',
    generatorVersion: '1.0.0',
    seed,
    characters: [midnightDuchess, regularHuman],
    items: [
      {
        id: 'archive_key',
        name: 'Archive Key',
        kind: 'key',
        description: 'Unlocks the sealed door inside Crypt Hall.',
        stackable: false,
      },
      {
        id: 'spire_chart',
        name: 'Spire Chart',
        kind: 'trophy',
        description: 'Survey notes from the High Road spire.',
        stackable: false,
      },
    ],
    dialogue: [
      {
        id: 'high_road_guide_intro',
        speakerCharacterId: midnightDuchess.id,
        text: 'Chart the spire across the northern ridge to prove the route is clear.',
        choices: [
          {
            label: 'Accept Chart Spire',
            questId: 'chart_spire',
          },
        ],
      },
    ],
    quests: [
      {
        id: 'chart_spire',
        title: 'Chart the Spire',
        startZoneId: 'high_road',
        giverCharacterId: midnightDuchess.id,
        dialogueId: 'high_road_guide_intro',
        objectives: ['Cross both High Road chunks', 'Survey the spire marker'],
        rewardItemIds: ['spire_chart'],
      },
    ],
    encounters: [
      {
        id: 'yard_skirmish',
        name: 'Action Yard Skirmish',
        zoneId: 'action_yard',
        enemyCharacterIds: [midnightDuchess.id],
        rewardItemIds: ['archive_key'],
        waves: 2,
        audioCueId: 'cue_combat_stinger',
      },
    ],
    fighterRules: [
      {
        id: 'duel_ring_standard',
        name: 'Duel Ring Standard',
        zoneId: 'duel_ring',
        roundsToWin: 2,
        roundTimeSec: 99,
        ringRadius: 8,
        allowedCharacterIds: [regularHuman.id, midnightDuchess.id],
      },
    ],
    raceCourses: [
      {
        id: 'circuit_loop_main',
        name: 'Circuit Loop Main',
        zoneId: 'circuit_loop',
        laps: 3,
        checkpoints: [
          { x: 0, y: 0, z: 0 },
          { x: 24, y: 0, z: 0 },
          { x: 24, y: 0, z: 24 },
          { x: 0, y: 0, z: 24 },
        ],
        targetTimeMs: 45_000,
      },
    ],
    storyScenes: [
      {
        id: 'crypt_reveal',
        title: 'Crypt Hall Reveal',
        zoneId: 'crypt_hall',
        castCharacterIds: [regularHuman.id, midnightDuchess.id],
        dialogueNodeIds: ['high_road_guide_intro'],
        audioCueId: 'cue_crypt_ambience',
      },
    ],
    audioCueIds: [
      'cue_hub_ambience',
      'cue_combat_stinger',
      'cue_crypt_ambience',
      'cue_race_countdown',
    ],
    zones: [
      {
        id: 'hub',
        name: 'Hub',
        kind: 'hub',
        chunks: ['hub_0_0'],
        bounds: { min: { x: -16, y: -2, z: -16 }, max: { x: 16, y: 12, z: 16 } },
        spawns: [{ id: 'hub_spawn', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }],
        doors: [],
        npcs: [],
        portals: [
          { id: 'to_action_yard', targetZoneId: 'action_yard', position: { x: 10, y: 0, z: 0 } },
          { id: 'to_duel_ring', targetZoneId: 'duel_ring', position: { x: -10, y: 0, z: 0 } },
          { id: 'to_crypt_hall', targetZoneId: 'crypt_hall', position: { x: 0, y: 0, z: 10 } },
          { id: 'to_high_road', targetZoneId: 'high_road', position: { x: 0, y: 0, z: -10 } },
          { id: 'to_circuit_loop', targetZoneId: 'circuit_loop', position: { x: 10, y: 0, z: 10 } },
        ],
        encounterIds: [],
        itemIds: [],
        audioCueIds: ['cue_hub_ambience'],
        tags: ['start', 'safe'],
      },
      {
        id: 'action_yard',
        name: 'Action Yard',
        kind: 'action',
        chunks: ['action_yard_0_0'],
        bounds: { min: { x: -20, y: -2, z: -20 }, max: { x: 20, y: 14, z: 20 } },
        spawns: [{ id: 'action_spawn', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }],
        doors: [],
        npcs: [],
        portals: [{ id: 'action_to_hub', targetZoneId: 'hub', position: { x: -16, y: 0, z: 0 } }],
        encounterIds: ['yard_skirmish'],
        itemIds: ['archive_key'],
        audioCueIds: ['cue_combat_stinger'],
        tags: ['combat'],
      },
      {
        id: 'duel_ring',
        name: 'Duel Ring',
        kind: 'duel',
        chunks: ['duel_ring_0_0'],
        bounds: { min: { x: -12, y: -2, z: -12 }, max: { x: 12, y: 12, z: 12 } },
        spawns: [
          { id: 'fighter_a', position: { x: -4, y: 0, z: 0 }, rotationY: Math.PI / 2 },
          { id: 'fighter_b', position: { x: 4, y: 0, z: 0 }, rotationY: -Math.PI / 2 },
        ],
        doors: [],
        npcs: [],
        portals: [{ id: 'duel_to_hub', targetZoneId: 'hub', position: { x: 0, y: 0, z: -10 } }],
        encounterIds: [],
        itemIds: [],
        audioCueIds: [],
        tags: ['duel'],
      },
      {
        id: 'crypt_hall',
        name: 'Crypt Hall',
        kind: 'crypt',
        chunks: ['crypt_hall_0_0'],
        bounds: { min: { x: -16, y: -2, z: -24 }, max: { x: 16, y: 10, z: 16 } },
        spawns: [{ id: 'crypt_spawn', position: { x: 0, y: 0, z: 8 }, rotationY: Math.PI }],
        doors: [
          {
            id: 'crypt_vault_door',
            label: 'Archive Vault Door',
            position: { x: 0, y: 0, z: -8 },
            locked: true,
            requiredKeyId: 'archive_key',
            targetZoneId: 'hub',
          },
        ],
        npcs: [],
        portals: [{ id: 'crypt_to_hub', targetZoneId: 'hub', position: { x: 0, y: 0, z: 14 } }],
        encounterIds: [],
        itemIds: ['archive_key'],
        audioCueIds: ['cue_crypt_ambience'],
        tags: ['crypt', 'locked_door'],
      },
      {
        id: 'high_road',
        name: 'High Road',
        kind: 'road',
        chunks: ['high_road_0_0', 'high_road_1_0'],
        bounds: { min: { x: -16, y: -2, z: -16 }, max: { x: 48, y: 20, z: 16 } },
        spawns: [{ id: 'road_spawn', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }],
        doors: [],
        npcs: [
          {
            id: 'spire_scout',
            characterId: midnightDuchess.id,
            position: { x: 24, y: 0, z: 2 },
            dialogueId: 'high_road_guide_intro',
          },
        ],
        portals: [{ id: 'road_to_hub', targetZoneId: 'hub', position: { x: -12, y: 0, z: 0 } }],
        encounterIds: [],
        itemIds: [],
        audioCueIds: [],
        tags: ['quest', 'multi_chunk'],
      },
      {
        id: 'circuit_loop',
        name: 'Circuit Loop',
        kind: 'circuit',
        chunks: ['circuit_loop_0_0'],
        bounds: { min: { x: -10, y: -2, z: -10 }, max: { x: 36, y: 12, z: 36 } },
        spawns: [{ id: 'race_grid', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }],
        doors: [],
        npcs: [],
        portals: [{ id: 'race_to_hub', targetZoneId: 'hub', position: { x: -6, y: 0, z: 0 } }],
        encounterIds: [],
        itemIds: [],
        audioCueIds: ['cue_race_countdown'],
        tags: ['race'],
      },
    ],
    editorMeta: {
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
      notes: 'Reference showcase template with 6 procedural zones.',
      templateId: 'reference_showcase_v1',
    },
    revision: 1,
  });
}

export function createSecondTemplateProject(
  overrides: Partial<WrenchProjectDocument> = {},
): WrenchProjectDocument {
  const regularHuman = buildRegularHumanProject();
  const base: WrenchProjectDocument = {
    format: 'wrench.project',
    version: 1,
    projectId: 'wrench_minimal_sandbox',
    name: 'Minimal Sandbox Template',
    startZoneId: 'hub',
    generatorVersion: '1.0.0',
    seed: 2026,
    characters: [regularHuman],
    zones: [
      {
        id: 'hub',
        name: 'Sandbox Hub',
        kind: 'hub',
        chunks: ['sandbox_0_0'],
        bounds: { min: { x: -12, y: -2, z: -12 }, max: { x: 12, y: 10, z: 12 } },
        spawns: [{ id: 'spawn_default', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }],
        doors: [],
        npcs: [],
        portals: [],
        encounterIds: [],
        itemIds: [],
        audioCueIds: [],
        tags: ['template'],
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
    editorMeta: {
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
      notes: 'Minimal second project template for authoring tests.',
      templateId: 'minimal_sandbox_v1',
    },
    revision: 1,
  };

  return WrenchProjectDocumentSchema.parse({
    ...base,
    ...overrides,
  });
}
