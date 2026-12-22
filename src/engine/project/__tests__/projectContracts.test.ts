import { describe, expect, it } from 'vitest';
import {
  WrenchProjectDocumentSchema,
  migrateProjectDocument,
  migrateSaveDocument,
  validateProjectDocument,
} from '../projectSchema';
import {
  createReferenceShowcaseProject,
  createSecondTemplateProject,
} from '../referenceProject';
import { createStorageAdapter, type StorageBackend } from '../storageAdapter';

describe('B2 project contracts', () => {
  it('validates both reference showcase and second template projects', () => {
    const showcase = createReferenceShowcaseProject(42);
    const showcaseResult = validateProjectDocument(showcase);
    expect(showcaseResult.valid).toBe(true);
    expect(showcase.zones.map((z) => z.id)).toEqual([
      'hub',
      'action_yard',
      'duel_ring',
      'crypt_hall',
      'high_road',
      'circuit_loop',
    ]);
    const crypt = showcase.zones.find((z) => z.id === 'crypt_hall');
    expect(crypt?.doors[0]?.locked).toBe(true);
    expect(crypt?.doors[0]?.requiredKeyId).toBe('archive_key');
    const highRoad = showcase.zones.find((z) => z.id === 'high_road');
    expect(highRoad?.chunks.length).toBe(2);
    expect(showcase.quests.some((q) => q.id === 'chart_spire')).toBe(true);

    const second = createSecondTemplateProject({ name: 'Custom Sandbox' });
    const secondResult = validateProjectDocument(second);
    expect(secondResult.valid).toBe(true);
    expect(second.name).toBe('Custom Sandbox');
  });

  it('round-trips through exportSourceJson and importSourceJson', () => {
    const adapter = createStorageAdapter();
    const doc = createReferenceShowcaseProject(99);
    const json = adapter.exportSourceJson(doc);
    const imported = adapter.importSourceJson(json);
    const normalizedDoc = WrenchProjectDocumentSchema.parse(JSON.parse(JSON.stringify(doc)));
    const normalizedImported = WrenchProjectDocumentSchema.parse(JSON.parse(JSON.stringify(imported)));
    expect(normalizedImported).toEqual(normalizedDoc);
  });

  it('reports exact field path for missing references', () => {
    const doc = createReferenceShowcaseProject(7);
    const broken = structuredClone(doc);
    broken.zones[3]!.doors[0]!.requiredKeyId = 'missing_key_id';
    const result = validateProjectDocument(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.some((i) => i.path === 'zones[3].doors[0].requiredKeyId')).toBe(true);
    }
  });

  it('rejects duplicate IDs, non-finite coords, and forbidden asset URLs', () => {
    const doc = createReferenceShowcaseProject(11);
    const withUrl = structuredClone(doc);
    withUrl.items[0]!.description = 'https://example.com/mesh.glb';
    const urlRes = validateProjectDocument(withUrl);
    expect(urlRes.valid).toBe(false);
    if (!urlRes.valid) {
      expect(urlRes.issues.some((i) => i.path === 'items[0].description')).toBe(true);
    }

    const withBadCoord = structuredClone(doc);
    withBadCoord.zones[0]!.spawns[0]!.position.x = Number.NaN;
    expect(validateProjectDocument(withBadCoord).valid).toBe(false);

    const withDup = structuredClone(doc);
    withDup.items.push({ ...withDup.items[0]! });
    expect(validateProjectDocument(withDup).valid).toBe(false);
  });

  it('migrates v0 project and save documents', () => {
    const base = createSecondTemplateProject();
    const v0Project = {
      id: 'legacy_proj',
      version: 0,
      name: 'Legacy Project',
      characters: base.characters,
      zones: base.zones,
    };
    const migratedProject = migrateProjectDocument(v0Project);
    expect(migratedProject.format).toBe('wrench.project');
    expect(migratedProject.version).toBe(1);
    expect(migratedProject.projectId).toBe('legacy_proj');

    const v0Save = {
      version: 0,
      zoneId: 'hub',
      position: { x: 1, y: 2, z: 3 },
    };
    const migratedSave = migrateSaveDocument(v0Save);
    expect(migratedSave.format).toBe('wrench.save');
    expect(migratedSave.version).toBe(1);
    expect(migratedSave.migrationsApplied).toContain('v0_to_v1');
  });

  it('recovers latest backup and flags quota errors', () => {
    const adapter = createStorageAdapter();
    const doc = createSecondTemplateProject();
    adapter.saveDraft(doc.projectId, doc);
    const rev2 = adapter.commitRevision(doc.projectId, doc);
    const recovered = adapter.recoverLatest(doc.projectId);
    expect(recovered?.revision).toBe(rev2.revision);

    const failingBackend: StorageBackend = {
      getItem: () => null,
      setItem: () => {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
      removeItem: () => {},
    };
    const quotaAdapter = createStorageAdapter(failingBackend);
    expect(() => quotaAdapter.saveDraft(doc.projectId, doc)).toThrow();
    expect(quotaAdapter.quotaError).toBe(true);
  });
});
