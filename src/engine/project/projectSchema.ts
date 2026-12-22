import { z } from 'zod';
import { CharacterProjectV1Schema } from '../schema/characterSchema';

const FORBIDDEN_ASSET_URL_RE = /\.(glb|png|mp3|wav)(?:$|[?#])/i;

function isSafeStringValue(value: string): boolean {
  return !FORBIDDEN_ASSET_URL_RE.test(value.trim());
}

export const FiniteNumberSchema = z.number().finite();

export const Vec3Schema = z.object({
  x: FiniteNumberSchema,
  y: FiniteNumberSchema,
  z: FiniteNumberSchema,
});
export type Vec3 = z.infer<typeof Vec3Schema>;

export const DoorDefSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  position: Vec3Schema,
  locked: z.boolean().default(false),
  requiredKeyId: z.string().min(1).optional(),
  targetZoneId: z.string().min(1).optional(),
  targetSpawnId: z.string().min(1).optional(),
});
export type DoorDef = z.infer<typeof DoorDefSchema>;

export const SpawnPointDefSchema = z.object({
  id: z.string().min(1),
  position: Vec3Schema,
  rotationY: FiniteNumberSchema.default(0),
});
export type SpawnPointDef = z.infer<typeof SpawnPointDefSchema>;

export const ZoneNpcRefSchema = z.object({
  id: z.string().min(1),
  characterId: z.string().min(1),
  position: Vec3Schema,
  dialogueId: z.string().min(1).optional(),
});
export type ZoneNpcRef = z.infer<typeof ZoneNpcRefSchema>;

export const ZonePortalDefSchema = z.object({
  id: z.string().min(1),
  targetZoneId: z.string().min(1),
  position: Vec3Schema,
});
export type ZonePortalDef = z.infer<typeof ZonePortalDefSchema>;

export const ZoneDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['hub', 'action', 'duel', 'crypt', 'road', 'circuit', 'custom']).default('custom'),
  chunks: z.array(z.string().min(1)).min(1),
  bounds: z.object({
    min: Vec3Schema,
    max: Vec3Schema,
  }),
  spawns: z.array(SpawnPointDefSchema).default([]),
  doors: z.array(DoorDefSchema).default([]),
  npcs: z.array(ZoneNpcRefSchema).default([]),
  portals: z.array(ZonePortalDefSchema).default([]),
  encounterIds: z.array(z.string().min(1)).default([]),
  itemIds: z.array(z.string().min(1)).default([]),
  audioCueIds: z.array(z.string().min(1)).default([]),
  tags: z.array(z.string()).default([]),
});
export type ZoneDef = z.infer<typeof ZoneDefSchema>;

export const EncounterDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  zoneId: z.string().min(1),
  enemyCharacterIds: z.array(z.string().min(1)).min(1),
  rewardItemIds: z.array(z.string().min(1)).default([]),
  waves: z.number().int().min(1).default(1),
  audioCueId: z.string().min(1).optional(),
});
export type EncounterDef = z.infer<typeof EncounterDefSchema>;

export const FighterRuleDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  zoneId: z.string().min(1),
  roundsToWin: z.number().int().min(1).max(7).default(2),
  roundTimeSec: FiniteNumberSchema.positive().default(99),
  ringRadius: FiniteNumberSchema.positive().default(8),
  allowedCharacterIds: z.array(z.string().min(1)).default([]),
});
export type FighterRuleDef = z.infer<typeof FighterRuleDefSchema>;

export const RaceCourseDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  zoneId: z.string().min(1),
  laps: z.number().int().min(1).max(20).default(3),
  checkpoints: z.array(Vec3Schema).min(2),
  targetTimeMs: FiniteNumberSchema.positive().default(60_000),
});
export type RaceCourseDef = z.infer<typeof RaceCourseDefSchema>;

export const QuestDefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  startZoneId: z.string().min(1),
  giverCharacterId: z.string().min(1).optional(),
  dialogueId: z.string().min(1).optional(),
  objectives: z.array(z.string().min(1)).min(1),
  rewardItemIds: z.array(z.string().min(1)).default([]),
});
export type QuestDef = z.infer<typeof QuestDefSchema>;

export const ItemDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['key', 'consumable', 'trophy', 'gear', 'misc']).default('misc'),
  description: z.string().default(''),
  stackable: z.boolean().default(false),
});
export type ItemDef = z.infer<typeof ItemDefSchema>;

export const DialogueNodeDefSchema = z.object({
  id: z.string().min(1),
  speakerCharacterId: z.string().min(1).optional(),
  text: z.string().min(1),
  nextNodeId: z.string().min(1).optional(),
  choices: z.array(z.object({
    label: z.string().min(1),
    nextNodeId: z.string().min(1).optional(),
    questId: z.string().min(1).optional(),
  })).default([]),
  audioCueId: z.string().min(1).optional(),
});
export type DialogueNodeDef = z.infer<typeof DialogueNodeDefSchema>;

export const StorySceneDefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  zoneId: z.string().min(1),
  castCharacterIds: z.array(z.string().min(1)).default([]),
  dialogueNodeIds: z.array(z.string().min(1)).default([]),
  audioCueId: z.string().min(1).optional(),
});
export type StorySceneDef = z.infer<typeof StorySceneDefSchema>;

export const EditorMetaSchema = z.object({
  createdAt: z.string().default(''),
  updatedAt: z.string().default(''),
  notes: z.string().default(''),
  templateId: z.string().optional(),
}).default({});
export type EditorMeta = z.infer<typeof EditorMetaSchema>;

export const WrenchProjectDocumentSchema = z.object({
  format: z.literal('wrench.project'),
  version: z.literal(1),
  projectId: z.string().min(1),
  name: z.string().min(1),
  startZoneId: z.string().min(1),
  generatorVersion: z.string().min(1).default('1.0.0'),
  seed: z.number().int().finite().default(1337),
  characters: z.array(CharacterProjectV1Schema).min(1),
  zones: z.array(ZoneDefSchema).min(1),
  encounters: z.array(EncounterDefSchema).default([]),
  fighterRules: z.array(FighterRuleDefSchema).default([]),
  raceCourses: z.array(RaceCourseDefSchema).default([]),
  quests: z.array(QuestDefSchema).default([]),
  items: z.array(ItemDefSchema).default([]),
  dialogue: z.array(DialogueNodeDefSchema).default([]),
  storyScenes: z.array(StorySceneDefSchema).default([]),
  audioCueIds: z.array(z.string().min(1)).default([]),
  editorMeta: EditorMetaSchema,
  revision: z.number().int().min(0).default(1),
});
export type WrenchProjectDocument = z.infer<typeof WrenchProjectDocumentSchema>;

export const BuildManifestSchema = z.object({
  format: z.literal('wrench.build'),
  version: z.literal(1),
  buildId: z.string().min(1),
  projectId: z.string().min(1),
  projectRevision: z.number().int().min(0),
  generatorVersion: z.string().min(1),
  seed: z.number().int().finite(),
  zoneIds: z.array(z.string().min(1)).min(1),
  checksum: z.string().min(1),
  createdAt: z.string().min(1),
});
export type BuildManifest = z.infer<typeof BuildManifestSchema>;

export const SaveDocumentSchema = z.object({
  format: z.literal('wrench.save'),
  version: z.literal(1),
  buildId: z.string().min(1),
  generatorVersion: z.string().min(1),
  zoneId: z.string().min(1),
  checkpointId: z.string().min(1).optional(),
  position: Vec3Schema,
  inventory: z.record(z.string(), z.number().int().min(0)).default({}),
  questFlags: z.record(z.string(), z.boolean()).default({}),
  unlockedDoorIds: z.array(z.string().min(1)).default([]),
  claimedRewardIds: z.array(z.string().min(1)).default([]),
  worldDeltas: z.record(z.string(), z.unknown()).default({}),
  bestLapMs: FiniteNumberSchema.positive().nullable().default(null),
  fighterRecord: z.object({
    wins: z.number().int().min(0).default(0),
    losses: z.number().int().min(0).default(0),
  }).default({ wins: 0, losses: 0 }),
  migrationsApplied: z.array(z.string()).default([]),
});
export type SaveDocument = z.infer<typeof SaveDocumentSchema>;

export interface ProjectValidationIssue {
  path: string;
  message: string;
}

export type ProjectValidationResult =
  | { valid: true; document: WrenchProjectDocument; issues: [] }
  | { valid: false; issues: ProjectValidationIssue[] };

function scanForbiddenUrls(value: unknown, path: string, issues: ProjectValidationIssue[]): void {
  if (typeof value === 'string') {
    if (!isSafeStringValue(value)) {
      issues.push({ path, message: `Forbidden external asset URL: "${value}"` });
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanForbiddenUrls(value[i], `${path}[${i}]`, issues);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      scanForbiddenUrls(entry, path ? `${path}.${key}` : key, issues);
    }
  }
}

function checkDuplicateIds<T extends { id: string }>(
  items: T[],
  basePath: string,
  issues: ProjectValidationIssue[],
): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const id = items[i]!.id;
    if (seen.has(id)) {
      issues.push({ path: `${basePath}[${i}].id`, message: `Duplicate ID "${id}"` });
    } else {
      seen.add(id);
    }
  }
  return seen;
}

function checkDuplicateStrings(
  items: string[],
  basePath: string,
  issues: ProjectValidationIssue[],
): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const id = items[i]!;
    if (seen.has(id)) {
      issues.push({ path: `${basePath}[${i}]`, message: `Duplicate ID "${id}"` });
    } else {
      seen.add(id);
    }
  }
  return seen;
}

export function validateProjectDocument(doc: unknown): ProjectValidationResult {
  const issues: ProjectValidationIssue[] = [];
  scanForbiddenUrls(doc, '', issues);

  const parsed = WrenchProjectDocumentSchema.safeParse(doc);
  if (!parsed.success) {
    for (const err of parsed.error.issues) {
      issues.push({
        path: err.path.join('.') || '<root>',
        message: err.message,
      });
    }
    return { valid: false, issues };
  }

  const project = parsed.data;
  const characterIds = checkDuplicateIds(project.characters, 'characters', issues);
  const zoneIds = checkDuplicateIds(project.zones, 'zones', issues);
  const encounterIds = checkDuplicateIds(project.encounters, 'encounters', issues);
  checkDuplicateIds(project.fighterRules, 'fighterRules', issues);
  checkDuplicateIds(project.raceCourses, 'raceCourses', issues);
  const questIds = checkDuplicateIds(project.quests, 'quests', issues);
  const itemIds = checkDuplicateIds(project.items, 'items', issues);
  const dialogueIds = checkDuplicateIds(project.dialogue, 'dialogue', issues);
  checkDuplicateIds(project.storyScenes, 'storyScenes', issues);
  const audioCueIds = checkDuplicateStrings(project.audioCueIds, 'audioCueIds', issues);

  if (!zoneIds.has(project.startZoneId)) {
    issues.push({
      path: 'startZoneId',
      message: `Missing zone reference "${project.startZoneId}"`,
    });
  }

  for (let zi = 0; zi < project.zones.length; zi++) {
    const zone = project.zones[zi]!;
    for (let di = 0; di < zone.doors.length; di++) {
      const door = zone.doors[di]!;
      if (door.requiredKeyId && !itemIds.has(door.requiredKeyId)) {
        issues.push({
          path: `zones[${zi}].doors[${di}].requiredKeyId`,
          message: `Missing item reference "${door.requiredKeyId}"`,
        });
      }
      if (door.targetZoneId && !zoneIds.has(door.targetZoneId)) {
        issues.push({
          path: `zones[${zi}].doors[${di}].targetZoneId`,
          message: `Missing zone reference "${door.targetZoneId}"`,
        });
      }
    }
    for (let ni = 0; ni < zone.npcs.length; ni++) {
      const npc = zone.npcs[ni]!;
      if (!characterIds.has(npc.characterId)) {
        issues.push({
          path: `zones[${zi}].npcs[${ni}].characterId`,
          message: `Missing character reference "${npc.characterId}"`,
        });
      }
      if (npc.dialogueId && !dialogueIds.has(npc.dialogueId)) {
        issues.push({
          path: `zones[${zi}].npcs[${ni}].dialogueId`,
          message: `Missing dialogue reference "${npc.dialogueId}"`,
        });
      }
    }
    for (let pi = 0; pi < zone.portals.length; pi++) {
      const portal = zone.portals[pi]!;
      if (!zoneIds.has(portal.targetZoneId)) {
        issues.push({
          path: `zones[${zi}].portals[${pi}].targetZoneId`,
          message: `Missing zone reference "${portal.targetZoneId}"`,
        });
      }
    }
    for (let ei = 0; ei < zone.encounterIds.length; ei++) {
      const eid = zone.encounterIds[ei]!;
      if (!encounterIds.has(eid)) {
        issues.push({
          path: `zones[${zi}].encounterIds[${ei}]`,
          message: `Missing encounter reference "${eid}"`,
        });
      }
    }
    for (let ii = 0; ii < zone.itemIds.length; ii++) {
      const iid = zone.itemIds[ii]!;
      if (!itemIds.has(iid)) {
        issues.push({
          path: `zones[${zi}].itemIds[${ii}]`,
          message: `Missing item reference "${iid}"`,
        });
      }
    }
    for (let ai = 0; ai < zone.audioCueIds.length; ai++) {
      const aid = zone.audioCueIds[ai]!;
      if (!audioCueIds.has(aid)) {
        issues.push({
          path: `zones[${zi}].audioCueIds[${ai}]`,
          message: `Missing audio cue reference "${aid}"`,
        });
      }
    }
  }

  for (let i = 0; i < project.encounters.length; i++) {
    const enc = project.encounters[i]!;
    if (!zoneIds.has(enc.zoneId)) {
      issues.push({ path: `encounters[${i}].zoneId`, message: `Missing zone reference "${enc.zoneId}"` });
    }
    for (let ci = 0; ci < enc.enemyCharacterIds.length; ci++) {
      const cid = enc.enemyCharacterIds[ci]!;
      if (!characterIds.has(cid)) {
        issues.push({ path: `encounters[${i}].enemyCharacterIds[${ci}]`, message: `Missing character reference "${cid}"` });
      }
    }
    for (let ri = 0; ri < enc.rewardItemIds.length; ri++) {
      const rid = enc.rewardItemIds[ri]!;
      if (!itemIds.has(rid)) {
        issues.push({ path: `encounters[${i}].rewardItemIds[${ri}]`, message: `Missing item reference "${rid}"` });
      }
    }
    if (enc.audioCueId && !audioCueIds.has(enc.audioCueId)) {
      issues.push({ path: `encounters[${i}].audioCueId`, message: `Missing audio cue reference "${enc.audioCueId}"` });
    }
  }

  for (let i = 0; i < project.fighterRules.length; i++) {
    const rule = project.fighterRules[i]!;
    if (!zoneIds.has(rule.zoneId)) {
      issues.push({ path: `fighterRules[${i}].zoneId`, message: `Missing zone reference "${rule.zoneId}"` });
    }
    for (let ci = 0; ci < rule.allowedCharacterIds.length; ci++) {
      const cid = rule.allowedCharacterIds[ci]!;
      if (!characterIds.has(cid)) {
        issues.push({ path: `fighterRules[${i}].allowedCharacterIds[${ci}]`, message: `Missing character reference "${cid}"` });
      }
    }
  }

  for (let i = 0; i < project.raceCourses.length; i++) {
    const course = project.raceCourses[i]!;
    if (!zoneIds.has(course.zoneId)) {
      issues.push({ path: `raceCourses[${i}].zoneId`, message: `Missing zone reference "${course.zoneId}"` });
    }
  }

  for (let i = 0; i < project.quests.length; i++) {
    const quest = project.quests[i]!;
    if (!zoneIds.has(quest.startZoneId)) {
      issues.push({ path: `quests[${i}].startZoneId`, message: `Missing zone reference "${quest.startZoneId}"` });
    }
    if (quest.giverCharacterId && !characterIds.has(quest.giverCharacterId)) {
      issues.push({ path: `quests[${i}].giverCharacterId`, message: `Missing character reference "${quest.giverCharacterId}"` });
    }
    if (quest.dialogueId && !dialogueIds.has(quest.dialogueId)) {
      issues.push({ path: `quests[${i}].dialogueId`, message: `Missing dialogue reference "${quest.dialogueId}"` });
    }
    for (let ri = 0; ri < quest.rewardItemIds.length; ri++) {
      const rid = quest.rewardItemIds[ri]!;
      if (!itemIds.has(rid)) {
        issues.push({ path: `quests[${i}].rewardItemIds[${ri}]`, message: `Missing item reference "${rid}"` });
      }
    }
  }

  for (let i = 0; i < project.dialogue.length; i++) {
    const node = project.dialogue[i]!;
    if (node.speakerCharacterId && !characterIds.has(node.speakerCharacterId)) {
      issues.push({ path: `dialogue[${i}].speakerCharacterId`, message: `Missing character reference "${node.speakerCharacterId}"` });
    }
    if (node.nextNodeId && !dialogueIds.has(node.nextNodeId)) {
      issues.push({ path: `dialogue[${i}].nextNodeId`, message: `Missing dialogue reference "${node.nextNodeId}"` });
    }
    for (let ci = 0; ci < node.choices.length; ci++) {
      const choice = node.choices[ci]!;
      if (choice.nextNodeId && !dialogueIds.has(choice.nextNodeId)) {
        issues.push({ path: `dialogue[${i}].choices[${ci}].nextNodeId`, message: `Missing dialogue reference "${choice.nextNodeId}"` });
      }
      if (choice.questId && !questIds.has(choice.questId)) {
        issues.push({ path: `dialogue[${i}].choices[${ci}].questId`, message: `Missing quest reference "${choice.questId}"` });
      }
    }
    if (node.audioCueId && !audioCueIds.has(node.audioCueId)) {
      issues.push({ path: `dialogue[${i}].audioCueId`, message: `Missing audio cue reference "${node.audioCueId}"` });
    }
  }

  for (let i = 0; i < project.storyScenes.length; i++) {
    const scene = project.storyScenes[i]!;
    if (!zoneIds.has(scene.zoneId)) {
      issues.push({ path: `storyScenes[${i}].zoneId`, message: `Missing zone reference "${scene.zoneId}"` });
    }
    for (let ci = 0; ci < scene.castCharacterIds.length; ci++) {
      const cid = scene.castCharacterIds[ci]!;
      if (!characterIds.has(cid)) {
        issues.push({ path: `storyScenes[${i}].castCharacterIds[${ci}]`, message: `Missing character reference "${cid}"` });
      }
    }
    for (let di = 0; di < scene.dialogueNodeIds.length; di++) {
      const did = scene.dialogueNodeIds[di]!;
      if (!dialogueIds.has(did)) {
        issues.push({ path: `storyScenes[${i}].dialogueNodeIds[${di}]`, message: `Missing dialogue reference "${did}"` });
      }
    }
    if (scene.audioCueId && !audioCueIds.has(scene.audioCueId)) {
      issues.push({ path: `storyScenes[${i}].audioCueId`, message: `Missing audio cue reference "${scene.audioCueId}"` });
    }
  }

  if (issues.length > 0) {
    return { valid: false, issues };
  }
  return { valid: true, document: project, issues: [] };
}

export function migrateProjectDocument(input: unknown): WrenchProjectDocument {
  if (!input || typeof input !== 'object') {
    throw new Error('Invalid project document: expected object.');
  }
  const raw = input as Record<string, unknown>;
  const version = raw.version;

  if (version === 1 && raw.format === 'wrench.project') {
    return WrenchProjectDocumentSchema.parse(raw);
  }

  if (version === 0 || version === undefined || raw.format !== 'wrench.project') {
    const migrated: Record<string, unknown> = {
      format: 'wrench.project',
      version: 1,
      projectId: typeof raw.projectId === 'string' && raw.projectId ? raw.projectId : (typeof raw.id === 'string' && raw.id ? raw.id : 'migrated_project'),
      name: typeof raw.name === 'string' && raw.name ? raw.name : 'Migrated Project',
      startZoneId: typeof raw.startZoneId === 'string' && raw.startZoneId ? raw.startZoneId : (Array.isArray(raw.zones) && raw.zones[0] && typeof (raw.zones[0] as Record<string, unknown>).id === 'string' ? (raw.zones[0] as Record<string, unknown>).id : 'hub'),
      generatorVersion: typeof raw.generatorVersion === 'string' && raw.generatorVersion ? raw.generatorVersion : '1.0.0',
      seed: typeof raw.seed === 'number' && Number.isFinite(raw.seed) ? Math.trunc(raw.seed) : 1337,
      characters: Array.isArray(raw.characters) ? raw.characters : [],
      zones: Array.isArray(raw.zones) ? raw.zones : [],
      encounters: Array.isArray(raw.encounters) ? raw.encounters : [],
      fighterRules: Array.isArray(raw.fighterRules) ? raw.fighterRules : [],
      raceCourses: Array.isArray(raw.raceCourses) ? raw.raceCourses : [],
      quests: Array.isArray(raw.quests) ? raw.quests : [],
      items: Array.isArray(raw.items) ? raw.items : [],
      dialogue: Array.isArray(raw.dialogue) ? raw.dialogue : [],
      storyScenes: Array.isArray(raw.storyScenes) ? raw.storyScenes : [],
      audioCueIds: Array.isArray(raw.audioCueIds) ? raw.audioCueIds : [],
      editorMeta: raw.editorMeta && typeof raw.editorMeta === 'object' ? raw.editorMeta : {},
      revision: typeof raw.revision === 'number' && Number.isFinite(raw.revision) ? Math.max(0, Math.trunc(raw.revision)) : 1,
    };
    return WrenchProjectDocumentSchema.parse(migrated);
  }

  throw new Error(`Unsupported project document version: ${String(version)}`);
}

export function migrateSaveDocument(input: unknown): SaveDocument {
  if (!input || typeof input !== 'object') {
    throw new Error('Invalid save document: expected object.');
  }
  const raw = input as Record<string, unknown>;
  const version = raw.version;

  if (version === 1 && raw.format === 'wrench.save') {
    return SaveDocumentSchema.parse(raw);
  }

  if (version === 0 || version === undefined || raw.format !== 'wrench.save') {
    const existingMigrations = Array.isArray(raw.migrationsApplied)
      ? raw.migrationsApplied.filter((m): m is string => typeof m === 'string')
      : [];
    const migrated: Record<string, unknown> = {
      format: 'wrench.save',
      version: 1,
      buildId: typeof raw.buildId === 'string' && raw.buildId ? raw.buildId : 'build_v0_migrated',
      generatorVersion: typeof raw.generatorVersion === 'string' && raw.generatorVersion ? raw.generatorVersion : '1.0.0',
      zoneId: typeof raw.zoneId === 'string' && raw.zoneId ? raw.zoneId : 'hub',
      checkpointId: typeof raw.checkpointId === 'string' ? raw.checkpointId : undefined,
      position: raw.position && typeof raw.position === 'object' ? raw.position : { x: 0, y: 0, z: 0 },
      inventory: raw.inventory && typeof raw.inventory === 'object' ? raw.inventory : {},
      questFlags: raw.questFlags && typeof raw.questFlags === 'object' ? raw.questFlags : {},
      unlockedDoorIds: Array.isArray(raw.unlockedDoorIds) ? raw.unlockedDoorIds : [],
      claimedRewardIds: Array.isArray(raw.claimedRewardIds) ? raw.claimedRewardIds : [],
      worldDeltas: raw.worldDeltas && typeof raw.worldDeltas === 'object' ? raw.worldDeltas : {},
      bestLapMs: typeof raw.bestLapMs === 'number' && Number.isFinite(raw.bestLapMs) && raw.bestLapMs > 0 ? raw.bestLapMs : null,
      fighterRecord: raw.fighterRecord && typeof raw.fighterRecord === 'object' ? raw.fighterRecord : { wins: 0, losses: 0 },
      migrationsApplied: [...existingMigrations, 'v0_to_v1'],
    };
    return SaveDocumentSchema.parse(migrated);
  }

  throw new Error(`Unsupported save document version: ${String(version)}`);
}
