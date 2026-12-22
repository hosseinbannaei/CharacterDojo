import type {
  DoorDef,
  SaveDocument,
  Vec3,
  WrenchProjectDocument,
} from '../project/projectSchema';

export const MAX_RULE_EVENTS_PER_TICK = 16;

export type RuleEvent =
  | { type: 'interact_door'; doorId: string }
  | { type: 'pickup_item'; itemId: string; quantity?: number; pickupId?: string }
  | { type: 'use_resource'; itemId: string; quantity?: number }
  | { type: 'talk_npc'; npcId: string; dialogueId?: string }
  | { type: 'dialogue_choice'; nodeId: string; choiceIndex: number }
  | { type: 'quest_advance'; questId: string; flagKey?: string; complete?: boolean }
  | { type: 'reach_landmark'; landmarkId: string; zoneId?: string }
  | { type: 'grant_reward'; rewardId: string; itemIds?: string[]; flagKey?: string }
  | { type: 'start_story'; sceneId: string }
  | { type: 'skip_story'; sceneId?: string }
  | { type: 'finish_story'; sceneId?: string }
  | { type: 'portal_travel'; portalId: string }
  | { type: 'checkpoint'; checkpointId: string; position?: Vec3; zoneId?: string };

export interface RuleOutcome {
  ok: boolean;
  reason: string;
  save: SaveDocument;
  notifications: string[];
  soundCueId?: string;
  unlockedDoorId?: string;
  travelZoneId?: string;
  rewardGranted?: boolean;
  controlsRestored: boolean;
}

export interface DoorAccessResult {
  allowed: boolean;
  unlocked: boolean;
  reason: string;
  requiredKeyId?: string;
  door?: DoorDef;
}

export type RuleTemplateKind =
  | 'door_with_key'
  | 'pickup_once'
  | 'resource_available'
  | 'quest_flag'
  | 'reward_unclaimed'
  | 'story_active';

export interface RuleTemplateResult {
  matched: boolean;
  reason: string;
}

function cloneSave(save: SaveDocument): SaveDocument {
  return {
    ...save,
    position: { ...save.position },
    inventory: { ...save.inventory },
    questFlags: { ...save.questFlags },
    unlockedDoorIds: [...save.unlockedDoorIds],
    claimedRewardIds: [...save.claimedRewardIds],
    worldDeltas: { ...save.worldDeltas },
    fighterRecord: { ...save.fighterRecord },
    migrationsApplied: [...save.migrationsApplied],
  };
}

function fail(save: SaveDocument, reason: string, controlsRestored = false): RuleOutcome {
  return {
    ok: false,
    reason,
    save,
    notifications: [],
    controlsRestored,
  };
}

function findDoor(project: WrenchProjectDocument, doorId: string): DoorDef | undefined {
  for (const zone of project.zones) {
    const found = zone.doors.find((d) => d.id === doorId);
    if (found) return found;
  }
  return undefined;
}

function getInventoryCount(save: SaveDocument, itemId: string): number {
  const count = save.inventory[itemId];
  return typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

export function checkDoorAccess(
  project: WrenchProjectDocument,
  save: SaveDocument,
  doorId: string,
): DoorAccessResult {
  const door = findDoor(project, doorId);
  if (!door) {
    return {
      allowed: false,
      unlocked: false,
      reason: `Door "${doorId}" not found.`,
    };
  }

  const alreadyUnlocked = !door.locked || save.unlockedDoorIds.includes(door.id);
  if (alreadyUnlocked) {
    return {
      allowed: true,
      unlocked: true,
      reason: `Door "${door.label}" is unlocked.`,
      requiredKeyId: door.requiredKeyId,
      door,
    };
  }

  if (door.requiredKeyId) {
    const keyCount = getInventoryCount(save, door.requiredKeyId);
    if (keyCount >= 1) {
      return {
        allowed: true,
        unlocked: false,
        reason: `Door "${door.label}" can be unlocked with "${door.requiredKeyId}".`,
        requiredKeyId: door.requiredKeyId,
        door,
      };
    }
    return {
      allowed: false,
      unlocked: false,
      reason: `Door "${door.label}" requires key "${door.requiredKeyId}".`,
      requiredKeyId: door.requiredKeyId,
      door,
    };
  }

  return {
    allowed: false,
    unlocked: false,
    reason: `Door "${door.label}" is locked.`,
    door,
  };
}

export function evaluateRuleTemplate(
  kind: RuleTemplateKind,
  params: Record<string, unknown>,
  save: SaveDocument,
): RuleTemplateResult {
  switch (kind) {
    case 'door_with_key': {
      const keyId = typeof params.requiredKeyId === 'string' ? params.requiredKeyId : '';
      const minCount =
        typeof params.minCount === 'number' && Number.isFinite(params.minCount)
          ? Math.max(1, Math.floor(params.minCount))
          : 1;
      if (!keyId) {
        return { matched: false, reason: 'Missing requiredKeyId parameter.' };
      }
      const count = getInventoryCount(save, keyId);
      if (count >= minCount) {
        return { matched: true, reason: `Has ${count}/${minCount} of key "${keyId}".` };
      }
      return { matched: false, reason: `Needs ${minCount} of key "${keyId}" (has ${count}).` };
    }
    case 'pickup_once': {
      const pickupId = typeof params.pickupId === 'string' ? params.pickupId : '';
      if (!pickupId) {
        return { matched: false, reason: 'Missing pickupId parameter.' };
      }
      const claimed = save.claimedRewardIds.includes(pickupId);
      return claimed
        ? { matched: false, reason: `Pickup "${pickupId}" was already claimed.` }
        : { matched: true, reason: `Pickup "${pickupId}" is available.` };
    }
    case 'resource_available': {
      const itemId = typeof params.itemId === 'string' ? params.itemId : '';
      const quantity =
        typeof params.quantity === 'number' && Number.isFinite(params.quantity)
          ? Math.max(1, Math.floor(params.quantity))
          : 1;
      if (!itemId) {
        return { matched: false, reason: 'Missing itemId parameter.' };
      }
      const count = getInventoryCount(save, itemId);
      return count >= quantity
        ? { matched: true, reason: `Resource "${itemId}" available (${count}).` }
        : { matched: false, reason: `Insufficient "${itemId}" (${count}/${quantity}).` };
    }
    case 'quest_flag': {
      const flagKey = typeof params.flagKey === 'string' ? params.flagKey : '';
      const expected = typeof params.expected === 'boolean' ? params.expected : true;
      if (!flagKey) {
        return { matched: false, reason: 'Missing flagKey parameter.' };
      }
      const actual = Boolean(save.questFlags[flagKey]);
      return actual === expected
        ? { matched: true, reason: `Quest flag "${flagKey}" is ${String(actual)}.` }
        : { matched: false, reason: `Quest flag "${flagKey}" is ${String(actual)}, expected ${String(expected)}.` };
    }
    case 'reward_unclaimed': {
      const rewardId = typeof params.rewardId === 'string' ? params.rewardId : '';
      if (!rewardId) {
        return { matched: false, reason: 'Missing rewardId parameter.' };
      }
      const claimed = save.claimedRewardIds.includes(rewardId);
      return claimed
        ? { matched: false, reason: `Reward "${rewardId}" already claimed.` }
        : { matched: true, reason: `Reward "${rewardId}" is unclaimed.` };
    }
    case 'story_active': {
      const activeSceneId = save.worldDeltas.activeStorySceneId;
      const isActive = typeof activeSceneId === 'string' && activeSceneId.length > 0;
      return isActive
        ? { matched: true, reason: `Story scene "${activeSceneId}" is active.` }
        : { matched: false, reason: 'No story scene is currently active.' };
    }
  }
}

export function applyRuleEvent(
  project: WrenchProjectDocument,
  save: SaveDocument,
  event: RuleEvent,
): RuleOutcome {
  switch (event.type) {
    case 'interact_door': {
      const access = checkDoorAccess(project, save, event.doorId);
      if (!access.allowed || !access.door) {
        return fail(save, access.reason);
      }

      const next = cloneSave(save);
      let unlockedDoorId: string | undefined;
      if (!access.unlocked) {
        if (!next.unlockedDoorIds.includes(access.door.id)) {
          next.unlockedDoorIds.push(access.door.id);
        }
        unlockedDoorId = access.door.id;
      }

      const notifications: string[] = [];
      if (unlockedDoorId) {
        notifications.push(`Unlocked ${access.door.label}.`);
      } else {
        notifications.push(`Opened ${access.door.label}.`);
      }

      let travelZoneId: string | undefined;
      if (access.door.targetZoneId) {
        next.zoneId = access.door.targetZoneId;
        travelZoneId = access.door.targetZoneId;
        const targetZone = project.zones.find((z) => z.id === access.door!.targetZoneId);
        const spawn = access.door.targetSpawnId
          ? targetZone?.spawns.find((s) => s.id === access.door!.targetSpawnId)
          : targetZone?.spawns[0];
        if (spawn) {
          next.position = { ...spawn.position };
        }
      }

      return {
        ok: true,
        reason: unlockedDoorId
          ? `Door "${access.door.id}" unlocked.`
          : `Door "${access.door.id}" accessed.`,
        save: next,
        notifications,
        soundCueId: unlockedDoorId ? 'door_unlock' : 'door_open',
        unlockedDoorId,
        travelZoneId,
        controlsRestored: false,
      };
    }

    case 'pickup_item': {
      const quantity =
        typeof event.quantity === 'number' && Number.isFinite(event.quantity)
          ? Math.max(1, Math.floor(event.quantity))
          : 1;
      const item = project.items.find((i) => i.id === event.itemId);
      if (!item) {
        return fail(save, `Item "${event.itemId}" not found.`);
      }

      const claimId = event.pickupId ?? `pickup:${event.itemId}`;
      if (save.claimedRewardIds.includes(claimId)) {
        return fail(save, `Pickup "${claimId}" already claimed.`);
      }

      const next = cloneSave(save);
      next.inventory[item.id] = getInventoryCount(next, item.id) + quantity;
      next.claimedRewardIds.push(claimId);

      return {
        ok: true,
        reason: `Picked up ${quantity}x "${item.name}".`,
        save: next,
        notifications: [`Picked up ${quantity}x ${item.name}.`],
        soundCueId: 'item_pickup',
        rewardGranted: true,
        controlsRestored: false,
      };
    }

    case 'use_resource': {
      const quantity =
        typeof event.quantity === 'number' && Number.isFinite(event.quantity)
          ? Math.max(1, Math.floor(event.quantity))
          : 1;
      const current = getInventoryCount(save, event.itemId);
      if (current < quantity) {
        return fail(save, `Not enough "${event.itemId}" (${current}/${quantity}).`);
      }

      const next = cloneSave(save);
      const remaining = current - quantity;
      next.inventory[event.itemId] = remaining;

      const label = event.itemId === 'medkit'
        ? 'Used medkit.'
        : event.itemId === 'flare'
          ? 'Lit flare.'
          : `Used ${quantity}x ${event.itemId}.`;

      const soundCueId = event.itemId === 'medkit'
        ? 'resource_medkit'
        : event.itemId === 'flare'
          ? 'resource_flare'
          : 'resource_use';

      return {
        ok: true,
        reason: `Consumed ${quantity}x "${event.itemId}" (${remaining} remaining).`,
        save: next,
        notifications: [label],
        soundCueId,
        controlsRestored: false,
      };
    }

    case 'talk_npc': {
      const zone = project.zones.find((z) => z.id === save.zoneId);
      const npc =
        zone?.npcs.find((n) => n.id === event.npcId) ??
        project.zones.flatMap((z) => z.npcs).find((n) => n.id === event.npcId);
      if (!npc) {
        return fail(save, `NPC "${event.npcId}" not found.`);
      }
      const dialogueId = event.dialogueId ?? npc.dialogueId;
      if (!dialogueId) {
        return fail(save, `NPC "${event.npcId}" has no dialogue.`);
      }
      const node = project.dialogue.find((d) => d.id === dialogueId);
      if (!node) {
        return fail(save, `Dialogue node "${dialogueId}" not found.`);
      }

      const next = cloneSave(save);
      next.worldDeltas.activeDialogueNodeId = node.id;
      next.worldDeltas.activeDialogueNpcId = npc.id;
      next.questFlags[`talked:${npc.id}`] = true;

      return {
        ok: true,
        reason: `Started dialogue "${node.id}" with "${npc.id}".`,
        save: next,
        notifications: [node.text],
        soundCueId: node.audioCueId ?? 'dialogue_open',
        controlsRestored: false,
      };
    }

    case 'dialogue_choice': {
      const node = project.dialogue.find((d) => d.id === event.nodeId);
      if (!node) {
        return fail(save, `Dialogue node "${event.nodeId}" not found.`);
      }
      const choice = node.choices[event.choiceIndex];
      if (!choice) {
        return fail(save, `Choice index ${event.choiceIndex} out of range on "${node.id}".`);
      }

      const next = cloneSave(save);
      const notifications: string[] = [];
      if (choice.questId) {
        next.questFlags[`quest:${choice.questId}:active`] = true;
        notifications.push(`Quest started: ${choice.questId}.`);
      }
      if (choice.nextNodeId) {
        next.worldDeltas.activeDialogueNodeId = choice.nextNodeId;
      } else {
        delete next.worldDeltas.activeDialogueNodeId;
      }
      next.questFlags[`dialogue:${node.id}:choice:${event.choiceIndex}`] = true;

      return {
        ok: true,
        reason: `Selected choice "${choice.label}".`,
        save: next,
        notifications,
        soundCueId: 'dialogue_choice',
        controlsRestored: !choice.nextNodeId,
      };
    }

    case 'quest_advance': {
      const quest = project.quests.find((q) => q.id === event.questId);
      if (!quest) {
        return fail(save, `Quest "${event.questId}" not found.`);
      }

      const next = cloneSave(save);
      next.questFlags[`quest:${quest.id}:active`] = true;
      if (event.flagKey) {
        next.questFlags[event.flagKey] = true;
      }

      const notifications: string[] = [];
      if (event.complete) {
        next.questFlags[`quest:${quest.id}:completed`] = true;
        notifications.push(`Quest completed: ${quest.title}.`);
      } else {
        notifications.push(`Quest updated: ${quest.title}.`);
      }

      return {
        ok: true,
        reason: event.complete
          ? `Quest "${quest.id}" completed.`
          : `Quest "${quest.id}" advanced.`,
        save: next,
        notifications,
        soundCueId: event.complete ? 'quest_complete' : 'quest_update',
        controlsRestored: false,
      };
    }

    case 'reach_landmark': {
      if (!event.landmarkId.trim()) {
        return fail(save, 'Landmark ID is required.');
      }
      const next = cloneSave(save);
      const flag = `landmark:${event.landmarkId}`;
      const alreadyVisited = Boolean(next.questFlags[flag]);
      next.questFlags[flag] = true;

      return {
        ok: true,
        reason: alreadyVisited
          ? `Landmark "${event.landmarkId}" revisited.`
          : `Landmark "${event.landmarkId}" reached.`,
        save: next,
        notifications: alreadyVisited ? [] : [`Discovered ${event.landmarkId}.`],
        soundCueId: alreadyVisited ? undefined : 'landmark_reached',
        controlsRestored: false,
      };
    }

    case 'grant_reward': {
      if (!event.rewardId.trim()) {
        return fail(save, 'Reward ID is required.');
      }
      if (save.claimedRewardIds.includes(event.rewardId)) {
        return fail(save, `Reward "${event.rewardId}" already claimed.`);
      }

      const next = cloneSave(save);
      next.claimedRewardIds.push(event.rewardId);
      const notifications: string[] = [];

      if (event.itemIds) {
        for (const itemId of event.itemIds) {
          next.inventory[itemId] = getInventoryCount(next, itemId) + 1;
          notifications.push(`Received ${itemId}.`);
        }
      }
      if (event.flagKey) {
        next.questFlags[event.flagKey] = true;
      }

      return {
        ok: true,
        reason: `Reward "${event.rewardId}" granted.`,
        save: next,
        notifications,
        soundCueId: 'reward_granted',
        rewardGranted: true,
        controlsRestored: false,
      };
    }

    case 'start_story': {
      const scene = project.storyScenes.find((s) => s.id === event.sceneId);
      if (!scene) {
        return fail(save, `Story scene "${event.sceneId}" not found.`);
      }
      const next = cloneSave(save);
      next.worldDeltas.activeStorySceneId = scene.id;
      next.questFlags[`story:${scene.id}:started`] = true;

      return {
        ok: true,
        reason: `Started story scene "${scene.id}".`,
        save: next,
        notifications: [scene.title],
        soundCueId: scene.audioCueId ?? 'story_start',
        controlsRestored: false,
      };
    }

    case 'skip_story': {
      const next = cloneSave(save);
      const activeId =
        event.sceneId ??
        (typeof next.worldDeltas.activeStorySceneId === 'string'
          ? next.worldDeltas.activeStorySceneId
          : undefined);
      delete next.worldDeltas.activeStorySceneId;
      if (activeId) {
        next.questFlags[`story:${activeId}:skipped`] = true;
      }

      return {
        ok: true,
        reason: activeId ? `Skipped story scene "${activeId}".` : 'Skipped active story.',
        save: next,
        notifications: ['Story skipped.'],
        soundCueId: 'story_skip',
        controlsRestored: true,
      };
    }

    case 'finish_story': {
      const next = cloneSave(save);
      const activeId =
        event.sceneId ??
        (typeof next.worldDeltas.activeStorySceneId === 'string'
          ? next.worldDeltas.activeStorySceneId
          : undefined);
      delete next.worldDeltas.activeStorySceneId;
      if (activeId) {
        next.questFlags[`story:${activeId}:completed`] = true;
      }

      return {
        ok: true,
        reason: activeId ? `Finished story scene "${activeId}".` : 'Finished active story.',
        save: next,
        notifications: ['Story finished.'],
        soundCueId: 'story_finish',
        controlsRestored: true,
      };
    }

    case 'portal_travel': {
      const portal = project.zones
        .flatMap((z) => z.portals)
        .find((p) => p.id === event.portalId);
      if (!portal) {
        return fail(save, `Portal "${event.portalId}" not found.`);
      }
      const targetZone = project.zones.find((z) => z.id === portal.targetZoneId);
      if (!targetZone) {
        return fail(save, `Target zone "${portal.targetZoneId}" not found.`);
      }

      const next = cloneSave(save);
      next.zoneId = targetZone.id;
      if (targetZone.spawns[0]) {
        next.position = { ...targetZone.spawns[0].position };
      }

      return {
        ok: true,
        reason: `Traveled via portal "${portal.id}" to "${targetZone.id}".`,
        save: next,
        notifications: [`Entered ${targetZone.name}.`],
        soundCueId: 'portal_travel',
        travelZoneId: targetZone.id,
        controlsRestored: true,
      };
    }

    case 'checkpoint': {
      if (!event.checkpointId.trim()) {
        return fail(save, 'Checkpoint ID is required.');
      }
      const next = cloneSave(save);
      next.checkpointId = event.checkpointId;
      if (event.zoneId) {
        next.zoneId = event.zoneId;
      }
      if (event.position) {
        next.position = { ...event.position };
      }

      return {
        ok: true,
        reason: `Checkpoint "${event.checkpointId}" saved.`,
        save: next,
        notifications: ['Checkpoint saved.'],
        soundCueId: 'checkpoint_save',
        controlsRestored: false,
      };
    }
  }
}
