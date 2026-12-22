import type {
  DoorDef,
  EncounterDef,
  ItemDef,
  ProjectValidationIssue,
  Vec3,
  WrenchProjectDocument,
  ZoneDef,
} from '../engine/project/projectSchema';
import { validateProjectDocument } from '../engine/project/projectSchema';
import {
  scanBundleFiles,
  type BundleFileEntry,
  type BundleScanResult,
} from '../player/releaseGate';

export type StudioEntityType = 'spawn' | 'door' | 'npc' | 'portal';

export interface StudioCommand {
  label: string;
  timestamp: number;
  doc: WrenchProjectDocument;
}

export interface StudioHistory {
  past: StudioCommand[];
  present: WrenchProjectDocument;
  future: StudioCommand[];
  lastLabel: string;
}

export interface ExportManifest {
  format: 'wrench.build';
  version: 1;
  buildId: string;
  projectId: string;
  projectRevision: number;
  generatorVersion: string;
  seed: number;
  zoneIds: string[];
  checksum: string;
  createdAt: string;
}

export interface ExportSummary {
  buildId: string;
  valid: boolean;
  issues: ProjectValidationIssue[];
  bundleScan: BundleScanResult;
  packJson: string;
  manifest: ExportManifest;
  sourceJson: string;
}

function cloneDoc<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapValue(v: number, snap: number): number {
  if (!Number.isFinite(snap) || snap <= 0) return v;
  return Math.round(v / snap) * snap;
}

function simpleChecksum(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function createStudioHistory(initialDoc: WrenchProjectDocument): StudioHistory {
  return {
    past: [],
    present: cloneDoc(initialDoc),
    future: [],
    lastLabel: 'init',
  };
}

export function pushStudioEdit(
  history: StudioHistory,
  nextDoc: WrenchProjectDocument,
  label: string,
): StudioHistory {
  return {
    past: [
      ...history.past,
      {
        label,
        timestamp: Date.now(),
        doc: cloneDoc(history.present),
      },
    ],
    present: cloneDoc(nextDoc),
    future: [],
    lastLabel: label,
  };
}

export function undoStudio(history: StudioHistory): StudioHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present: cloneDoc(previous.doc),
    future: [
      {
        label: history.lastLabel,
        timestamp: Date.now(),
        doc: cloneDoc(history.present),
      },
      ...history.future,
    ],
    lastLabel: previous.label,
  };
}

export function redoStudio(history: StudioHistory): StudioHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0]!;
  return {
    past: [
      ...history.past,
      {
        label: history.lastLabel,
        timestamp: Date.now(),
        doc: cloneDoc(history.present),
      },
    ],
    present: cloneDoc(next.doc),
    future: history.future.slice(1),
    lastLabel: next.label,
  };
}

export function duplicateTemplateVariant(
  doc: WrenchProjectDocument,
  name: string,
): WrenchProjectDocument {
  const next = cloneDoc(doc);
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  next.projectId = `${slug || 'variant'}_${next.seed}`;
  next.name = name;
  next.revision = 1;
  next.editorMeta = {
    ...next.editorMeta,
    updatedAt: new Date().toISOString(),
    templateId: doc.editorMeta?.templateId ?? doc.projectId,
  };
  return next;
}

export function updateEntityPosition(
  doc: WrenchProjectDocument,
  zoneId: string,
  entityType: StudioEntityType,
  entityId: string,
  pos: Vec3,
  snap = 0.5,
): WrenchProjectDocument {
  const next = cloneDoc(doc);
  const zone = next.zones.find((z: ZoneDef) => z.id === zoneId);
  if (!zone) return next;

  const snapped: Vec3 = {
    x: snapValue(pos.x, snap),
    y: snapValue(pos.y, snap),
    z: snapValue(pos.z, snap),
  };

  if (entityType === 'spawn') {
    const target = zone.spawns.find((s) => s.id === entityId);
    if (target) target.position = snapped;
  } else if (entityType === 'door') {
    const target = zone.doors.find((d) => d.id === entityId);
    if (target) target.position = snapped;
  } else if (entityType === 'npc') {
    const target = zone.npcs.find((n) => n.id === entityId);
    if (target) target.position = snapped;
  } else if (entityType === 'portal') {
    const target = zone.portals.find((p) => p.id === entityId);
    if (target) target.position = snapped;
  }

  return next;
}

export function addDoorWithKey(
  doc: WrenchProjectDocument,
  zoneId: string,
  doorId: string,
  keyItemId: string,
  pos: Vec3,
): WrenchProjectDocument {
  const next = cloneDoc(doc);
  const zone = next.zones.find((z: ZoneDef) => z.id === zoneId);
  if (!zone) return next;

  if (!next.items.some((i: ItemDef) => i.id === keyItemId)) {
    next.items.push({
      id: keyItemId,
      name: keyItemId.replaceAll('_', ' '),
      kind: 'key',
      description: `Key for ${doorId}`,
      stackable: false,
    });
  }

  if (!zone.itemIds.includes(keyItemId)) {
    zone.itemIds.push(keyItemId);
  }

  if (!zone.doors.some((d: DoorDef) => d.id === doorId)) {
    zone.doors.push({
      id: doorId,
      label: doorId.replaceAll('_', ' '),
      position: { x: pos.x, y: pos.y, z: pos.z },
      locked: true,
      requiredKeyId: keyItemId,
    });
  }

  return next;
}

export interface EncounterRulePatch {
  name?: string;
  waves?: number;
  enemyCharacterIds?: string[];
  rewardItemIds?: string[];
  audioCueId?: string;
  // Extended studio authoring metadata fields
  hp?: number;
  damage?: number;
  telegraphMs?: number;
}

export function updateEncounterRule(
  doc: WrenchProjectDocument,
  encounterId: string,
  patch: EncounterRulePatch,
): WrenchProjectDocument {
  const next = cloneDoc(doc);
  const enc = next.encounters.find((e: EncounterDef) => e.id === encounterId);
  if (!enc) return next;

  if (patch.name !== undefined) enc.name = patch.name;
  if (patch.waves !== undefined) enc.waves = Math.max(1, Math.trunc(patch.waves));
  if (patch.enemyCharacterIds !== undefined) enc.enemyCharacterIds = [...patch.enemyCharacterIds];
  if (patch.rewardItemIds !== undefined) enc.rewardItemIds = [...patch.rewardItemIds];
  if (patch.audioCueId !== undefined) enc.audioCueId = patch.audioCueId;

  return next;
}

export function computeExportSummary(
  doc: WrenchProjectDocument,
  buildId: string,
): ExportSummary {
  const validation = validateProjectDocument(doc);
  const packJson = JSON.stringify(doc, null, 2);
  const sourceJson = JSON.stringify(doc, null, 2);
  const manifest: ExportManifest = {
    format: 'wrench.build',
    version: 1,
    buildId,
    projectId: doc.projectId,
    projectRevision: doc.revision,
    generatorVersion: doc.generatorVersion,
    seed: doc.seed,
    zoneIds: doc.zones.map((z) => z.id),
    checksum: simpleChecksum(packJson),
    createdAt: new Date().toISOString(),
  };
  const manifestJson = JSON.stringify(manifest, null, 2);

  const files: BundleFileEntry[] = [
    { path: 'project.pack.json', bytes: packJson.length, text: packJson },
    { path: 'manifest.json', bytes: manifestJson.length, text: manifestJson },
    { path: `${doc.projectId}.wrench.json`, bytes: sourceJson.length, text: sourceJson },
  ];
  const bundleScan = scanBundleFiles(files);

  return {
    buildId,
    valid: validation.valid && bundleScan.ok,
    issues: validation.issues,
    bundleScan,
    packJson,
    manifest,
    sourceJson,
  };
}
