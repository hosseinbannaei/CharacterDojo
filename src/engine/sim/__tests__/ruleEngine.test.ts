import { describe, expect, it } from 'vitest';
import type { SaveDocument, WrenchProjectDocument } from '../../project/projectSchema';
import {
  MAX_RULE_EVENTS_PER_TICK,
  applyRuleEvent,
  checkDoorAccess,
  evaluateRuleTemplate,
} from '../ruleEngine';

function createProject(): WrenchProjectDocument {
  return {
    format: 'wrench.project',
    version: 1,
    projectId: 'proj_test',
    name: 'Test Project',
    startZoneId: 'hub',
    generatorVersion: '1.0.0',
    seed: 1337,
    characters: [{} as WrenchProjectDocument['characters'][number]],
    zones: [
      {
        id: 'hub',
        name: 'Hub',
        kind: 'hub',
        chunks: ['hub_0'],
        bounds: { min: { x: -10, y: 0, z: -10 }, max: { x: 10, y: 5, z: 10 } },
        spawns: [{ id: 's_hub', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }],
        doors: [
          {
            id: 'door_locked',
            label: 'Crypt Gate',
            position: { x: 2, y: 0, z: 0 },
            locked: true,
            requiredKeyId: 'iron_key',
            targetZoneId: 'crypt',
          },
          {
            id: 'door_open',
            label: 'Courtyard Door',
            position: { x: -2, y: 0, z: 0 },
            locked: false,
          },
        ],
        npcs: [
          {
            id: 'npc_guide',
            characterId: 'guide',
            position: { x: 1, y: 0, z: 1 },
            dialogueId: 'dlg_1',
          },
        ],
        portals: [{ id: 'portal_crypt', targetZoneId: 'crypt', position: { x: 5, y: 0, z: 0 } }],
        encounterIds: [],
        itemIds: ['iron_key', 'medkit', 'flare'],
        audioCueIds: [],
        tags: [],
      },
      {
        id: 'crypt',
        name: 'Crypt',
        kind: 'crypt',
        chunks: ['crypt_0'],
        bounds: { min: { x: -10, y: 0, z: -10 }, max: { x: 10, y: 5, z: 10 } },
        spawns: [{ id: 's_crypt', position: { x: 0, y: 0, z: 2 }, rotationY: 0 }],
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
    quests: [
      {
        id: 'q_crypt',
        title: 'Enter the Crypt',
        startZoneId: 'hub',
        objectives: ['Find the key', 'Unlock the gate'],
        rewardItemIds: ['medkit'],
      },
    ],
    items: [
      { id: 'iron_key', name: 'Iron Key', kind: 'key', description: '', stackable: false },
      { id: 'medkit', name: 'Medkit', kind: 'consumable', description: '', stackable: true },
      { id: 'flare', name: 'Flare', kind: 'consumable', description: '', stackable: true },
    ],
    dialogue: [
      {
        id: 'dlg_1',
        text: 'Take this quest.',
        choices: [{ label: 'Accept', questId: 'q_crypt' }],
      },
    ],
    storyScenes: [
      {
        id: 'scene_intro',
        title: 'Intro',
        zoneId: 'hub',
        castCharacterIds: [],
        dialogueNodeIds: ['dlg_1'],
      },
    ],
    audioCueIds: [],
    editorMeta: { createdAt: '', updatedAt: '', notes: '' },
    revision: 1,
  };
}

function createSave(): SaveDocument {
  return {
    format: 'wrench.save',
    version: 1,
    buildId: 'build_1',
    generatorVersion: '1.0.0',
    zoneId: 'hub',
    position: { x: 0, y: 0, z: 0 },
    inventory: { medkit: 1 },
    questFlags: {},
    unlockedDoorIds: [],
    claimedRewardIds: [],
    worldDeltas: {},
    bestLapMs: null,
    fighterRecord: { wins: 0, losses: 0 },
    migrationsApplied: [],
  };
}

describe('ruleEngine', () => {
  it('exports MAX_RULE_EVENTS_PER_TICK as 16', () => {
    expect(MAX_RULE_EVENTS_PER_TICK).toBe(16);
  });

  it('rejects locked door without key and does not mutate input save', () => {
    const project = createProject();
    const save = createSave();
    const snapshot = structuredClone(save);

    const access = checkDoorAccess(project, save, 'door_locked');
    expect(access.allowed).toBe(false);

    const outcome = applyRuleEvent(project, save, { type: 'interact_door', doorId: 'door_locked' });
    expect(outcome.ok).toBe(false);
    expect(save).toEqual(snapshot);
  });

  it('unlocks locked door when key is present and travels to target zone', () => {
    const project = createProject();
    const save = createSave();
    save.inventory.iron_key = 1;

    expect(evaluateRuleTemplate('door_with_key', { requiredKeyId: 'iron_key' }, save).matched).toBe(true);
    const outcome = applyRuleEvent(project, save, { type: 'interact_door', doorId: 'door_locked' });
    expect(outcome.ok).toBe(true);
    expect(outcome.unlockedDoorId).toBe('door_locked');
    expect(outcome.travelZoneId).toBe('crypt');
    expect(outcome.save.unlockedDoorIds).toContain('door_locked');
    expect(save.unlockedDoorIds).toEqual([]);
  });

  it('enforces once-only item pickup', () => {
    const project = createProject();
    const save = createSave();

    const first = applyRuleEvent(project, save, { type: 'pickup_item', itemId: 'flare', pickupId: 'flare_1' });
    expect(first.ok).toBe(true);
    expect(first.save.inventory.flare).toBe(1);

    const second = applyRuleEvent(project, first.save, { type: 'pickup_item', itemId: 'flare', pickupId: 'flare_1' });
    expect(second.ok).toBe(false);
    expect(second.save.inventory.flare).toBe(1);
  });

  it('consumes resources and rejects when empty without mutation', () => {
    const project = createProject();
    const save = createSave();

    const used = applyRuleEvent(project, save, { type: 'use_resource', itemId: 'medkit' });
    expect(used.ok).toBe(true);
    expect(used.save.inventory.medkit).toBe(0);

    const snapshot = structuredClone(used.save);
    const empty = applyRuleEvent(project, used.save, { type: 'use_resource', itemId: 'medkit' });
    expect(empty.ok).toBe(false);
    expect(used.save).toEqual(snapshot);
  });

  it('tracks dialogue choice and quest completion', () => {
    const project = createProject();
    const save = createSave();

    const talk = applyRuleEvent(project, save, { type: 'talk_npc', npcId: 'npc_guide' });
    expect(talk.ok).toBe(true);

    const choice = applyRuleEvent(project, talk.save, { type: 'dialogue_choice', nodeId: 'dlg_1', choiceIndex: 0 });
    expect(choice.ok).toBe(true);
    expect(choice.save.questFlags['quest:q_crypt:active']).toBe(true);
    expect(choice.controlsRestored).toBe(true);

    const done = applyRuleEvent(project, choice.save, { type: 'quest_advance', questId: 'q_crypt', complete: true });
    expect(done.ok).toBe(true);
    expect(done.save.questFlags['quest:q_crypt:completed']).toBe(true);
  });

  it('rejects duplicate rewards via claimedRewardIds', () => {
    const project = createProject();
    const save = createSave();

    const first = applyRuleEvent(project, save, {
      type: 'grant_reward',
      rewardId: 'reward_crypt',
      itemIds: ['flare'],
      flagKey: 'crypt_rewarded',
    });
    expect(first.ok).toBe(true);
    expect(first.rewardGranted).toBe(true);

    const dup = applyRuleEvent(project, first.save, {
      type: 'grant_reward',
      rewardId: 'reward_crypt',
      itemIds: ['flare'],
    });
    expect(dup.ok).toBe(false);
    expect(dup.save.inventory.flare).toBe(1);
  });

  it('guarantees skip_story always restores controls', () => {
    const project = createProject();
    const save = createSave();

    const started = applyRuleEvent(project, save, { type: 'start_story', sceneId: 'scene_intro' });
    expect(started.ok).toBe(true);
    expect(started.controlsRestored).toBe(false);
    expect(started.save.worldDeltas.activeStorySceneId).toBe('scene_intro');

    const skipped = applyRuleEvent(project, started.save, { type: 'skip_story' });
    expect(skipped.ok).toBe(true);
    expect(skipped.controlsRestored).toBe(true);
    expect(skipped.save.worldDeltas.activeStorySceneId).toBeUndefined();
    expect(skipped.save.questFlags['story:scene_intro:skipped']).toBe(true);
  });
});
