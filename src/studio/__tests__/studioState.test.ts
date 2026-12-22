import { describe, expect, it } from 'vitest';
import { createReferenceShowcaseProject } from '../../engine/project/referenceProject';
import {
  addDoorWithKey,
  computeExportSummary,
  createStudioHistory,
  duplicateTemplateVariant,
  pushStudioEdit,
  redoStudio,
  undoStudio,
  updateEncounterRule,
  updateEntityPosition,
} from '../studioState';

describe('studioState', () => {
  it('supports undo and redo history transitions', () => {
    const base = createReferenceShowcaseProject(1337);
    let history = createStudioHistory(base);

    const moved = updateEntityPosition(
      history.present,
      'hub',
      'spawn',
      'hub_spawn',
      { x: 2.3, y: 0.1, z: -4.7 },
      0.5,
    );
    history = pushStudioEdit(history, moved, 'Move hub spawn');
    expect(history.present.zones[0]!.spawns[0]!.position).toEqual({ x: 2.5, y: 0, z: -4.5 });
    expect(history.past.length).toBe(1);

    history = undoStudio(history);
    expect(history.present.zones[0]!.spawns[0]!.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(history.future.length).toBe(1);

    history = redoStudio(history);
    expect(history.present.zones[0]!.spawns[0]!.position).toEqual({ x: 2.5, y: 0, z: -4.5 });
  });

  it('snaps entity positions to the requested grid increment', () => {
    const base = createReferenceShowcaseProject(42);
    const updated = updateEntityPosition(
      base,
      'crypt_hall',
      'door',
      'crypt_vault_door',
      { x: 1.24, y: 0.26, z: -8.76 },
      0.5,
    );
    const door = updated.zones.find((z) => z.id === 'crypt_hall')!.doors[0]!;
    expect(door.position).toEqual({ x: 1, y: 0.5, z: -9 });
  });

  it('adds a locked door paired with a key item in the zone', () => {
    const base = createReferenceShowcaseProject(42);
    const updated = addDoorWithKey(base, 'hub', 'north_gate', 'north_key', { x: 0, y: 0, z: -12 });
    const hub = updated.zones.find((z) => z.id === 'hub')!;
    expect(hub.doors.some((d) => d.id === 'north_gate' && d.requiredKeyId === 'north_key')).toBe(true);
    expect(hub.itemIds).toContain('north_key');
    expect(updated.items.some((i) => i.id === 'north_key' && i.kind === 'key')).toBe(true);
  });

  it('updates encounter rules without mutating source document', () => {
    const base = createReferenceShowcaseProject(42);
    const updated = updateEncounterRule(base, 'yard_skirmish', { name: 'Yard Ambush', waves: 4 });
    expect(base.encounters[0]!.waves).toBe(2);
    expect(updated.encounters[0]!.waves).toBe(4);
    expect(updated.encounters[0]!.name).toBe('Yard Ambush');
  });

  it('duplicates a template variant with a fresh id and revision', () => {
    const base = createReferenceShowcaseProject(77);
    const variant = duplicateTemplateVariant(base, 'Night Vault Remix');
    expect(variant.name).toBe('Night Vault Remix');
    expect(variant.projectId).toBe('night_vault_remix_77');
    expect(variant.revision).toBe(1);
    expect(variant.projectId).not.toBe(base.projectId);
  });

  it('rejects export summary when project contains broken references', () => {
    const base = createReferenceShowcaseProject(42);
    base.startZoneId = 'missing_zone';
    const summary = computeExportSummary(base, 'build_bad');
    expect(summary.valid).toBe(false);
    expect(summary.issues.some((i) => i.path === 'startZoneId')).toBe(true);
  });

  it('produces valid export summary for the reference showcase', () => {
    const base = createReferenceShowcaseProject(42);
    const summary = computeExportSummary(base, 'build_ok');
    expect(summary.valid).toBe(true);
    expect(summary.bundleScan.ok).toBe(true);
    expect(summary.manifest.buildId).toBe('build_ok');
    expect(summary.manifest.zoneIds.length).toBe(6);
  });
});
