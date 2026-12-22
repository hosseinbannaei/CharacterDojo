import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDurableStore } from '../durableStore';

interface DatabaseSyncLike {
  exec(sql: string): void;
  close(): void;
}

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (dbPath: string) => DatabaseSyncLike;
};

describe('durableStore (node:sqlite)', () => {
  let tempDir: string;
  let dbPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'characterdojo-durable-'));
    dbPath = path.join(tempDir, 'state.sqlite');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates a profile, saves a checkpoint, and reloads it after reopen', () => {
    const store = createDurableStore(dbPath);
    store.init();

    const created = store.getOrCreateProfile(
      'p1',
      'Aria',
      JSON.stringify({ body: 'regular' }),
    );
    expect(created.playerId).toBe('p1');
    expect(created.displayName).toBe('Aria');
    expect(created.checkpointJson).toBeNull();

    const saved = store.saveProfileCheckpoint('p1', {
      zoneId: 'town',
      x: 12,
      y: 0,
      z: -4,
    });
    expect(saved.checkpointJson).toBe(
      JSON.stringify({ zoneId: 'town', x: 12, y: 0, z: -4 }),
    );
    store.setBuildPin('build-001');
    store.close();

    const reopened = createDurableStore(dbPath);
    reopened.init();
    const loaded = reopened.getOrCreateProfile('p1', 'IgnoredNewName');
    expect(loaded.displayName).toBe('Aria');
    expect(loaded.characterDocJson).toBe(JSON.stringify({ body: 'regular' }));
    expect(loaded.checkpointJson).toBe(
      JSON.stringify({ zoneId: 'town', x: 12, y: 0, z: -4 }),
    );
    expect(reopened.getBuildPin()).toBe('build-001');
    expect(reopened.getSchemaVersion()).toBe(2);
    reopened.close();
  });

  it('enforces idempotent once-only rewards on duplicate (player_id, result_id)', () => {
    const store = createDurableStore(dbPath);
    store.init();
    store.getOrCreateProfile('p1', 'Aria');

    const first = store.grantRewardOnce('p1', 'match-1', 'gold', 100);
    const second = store.grantRewardOnce('p1', 'match-1', 'gold', 999);
    const otherMatch = store.grantRewardOnce('p1', 'match-2', 'gem', 2);

    expect(first.granted).toBe(true);
    expect(first.reward.count).toBe(100);
    expect(second.granted).toBe(false);
    expect(second.reward.count).toBe(100);
    expect(otherMatch.granted).toBe(true);

    const claimed = store.getClaimedRewards('p1');
    expect(claimed).toHaveLength(2);
    expect(claimed.map((r) => r.resultId)).toEqual(['match-1', 'match-2']);
    store.close();
  });

  it('persists sparse world deltas across close and reopen without regressing revisions', () => {
    const store = createDurableStore(dbPath);
    store.init();

    store.recordWorldDelta('w1', 'zone-a', 'door-1', '{"open":true}', 3);
    store.recordWorldDelta('w1', 'zone-a', 'door-1', '{"open":false}', 2);
    store.recordWorldDelta('w1', 'zone-a', 'crate-9', '{"broken":true}', 1);
    store.recordWorldDelta('w1', 'zone-b', 'lamp-1', '{"on":true}', 1);
    store.close();

    const reopened = createDurableStore(dbPath);
    reopened.init();
    const zoneADeltas = reopened.getWorldDeltas('w1', 'zone-a');
    expect(zoneADeltas).toHaveLength(2);
    expect(zoneADeltas[0].entityId).toBe('crate-9');
    expect(zoneADeltas[1].entityId).toBe('door-1');
    expect(zoneADeltas[1].revision).toBe(3);
    expect(zoneADeltas[1].patchJson).toBe('{"open":true}');
    reopened.close();
  });

  it('upgrades an old v1 fixture DB safely to v2 while preserving data', () => {
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb.exec(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at INTEGER NOT NULL
      );
      INSERT INTO schema_migrations (version, applied_at) VALUES (1, 1000);
      CREATE TABLE profiles (
        player_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      INSERT INTO profiles (player_id, display_name, updated_at) VALUES ('legacy-1', 'OldHero', 1000);
    `);
    legacyDb.close();

    const store = createDurableStore(dbPath);
    store.init();

    expect(store.getSchemaVersion()).toBe(2);
    const profile = store.getOrCreateProfile('legacy-1', 'Fallback');
    expect(profile.displayName).toBe('OldHero');
    expect(profile.checkpointJson).toBeNull();
    store.saveProfileCheckpoint('legacy-1', { step: 5 });
    expect(store.getOrCreateProfile('legacy-1', 'Fallback').checkpointJson).toBe(
      JSON.stringify({ step: 5 }),
    );
    store.close();
  });

  it('recovers from simulated corruption via backupTo and restoreFrom', () => {
    const backupPath = path.join(tempDir, 'backup', 'state.bak.sqlite');
    const store = createDurableStore(dbPath);
    store.init();
    store.getOrCreateProfile('p1', 'Aria');
    store.saveProfileCheckpoint('p1', { hp: 80 });
    store.grantRewardOnce('p1', 'quest-1', 'sword', 1);
    store.backupTo(backupPath);
    store.close();

    // Simulate file corruption
    fs.writeFileSync(dbPath, Buffer.from('not-a-valid-sqlite-database-header'));

    const recovered = createDurableStore(dbPath);
    recovered.restoreFrom(backupPath);
    expect(recovered.getOrCreateProfile('p1', 'Other').checkpointJson).toBe(
      JSON.stringify({ hp: 80 }),
    );
    expect(recovered.getClaimedRewards('p1')).toHaveLength(1);
    expect(recovered.getSchemaVersion()).toBe(2);
    recovered.close();
  });
});
