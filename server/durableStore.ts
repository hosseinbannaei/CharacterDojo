import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

interface SqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number | bigint };
}

interface DatabaseSyncLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

type DatabaseSyncConstructor = new (dbPath: string) => DatabaseSyncLike;

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: DatabaseSyncConstructor;
};

export interface ProfileRecord {
  playerId: string;
  displayName: string;
  characterDocJson: string | null;
  checkpointJson: string | null;
  updatedAt: number;
}

export interface RewardRecord {
  playerId: string;
  resultId: string;
  itemId: string;
  count: number;
  grantedAt: number;
}

export interface GrantRewardResult {
  granted: boolean;
  reward: RewardRecord;
}

export interface WorldDeltaRecord {
  worldId: string;
  zoneId: string;
  entityId: string;
  patchJson: string;
  revision: number;
  updatedAt: number;
}

export interface DurableStore {
  init(): void;
  getOrCreateProfile(
    playerId: string,
    displayName: string,
    characterDocJson?: string | null,
  ): ProfileRecord;
  saveProfileCheckpoint(playerId: string, checkpoint: unknown): ProfileRecord;
  grantRewardOnce(
    playerId: string,
    resultId: string,
    itemId: string,
    count: number,
  ): GrantRewardResult;
  recordWorldDelta(
    worldId: string,
    zoneId: string,
    entityId: string,
    patchJson: string,
    revision: number,
  ): WorldDeltaRecord;
  getWorldDeltas(worldId: string, zoneId: string): WorldDeltaRecord[];
  getClaimedRewards(playerId: string): RewardRecord[];
  getBuildPin(): string | null;
  setBuildPin(pin: string): void;
  backupTo(backupPath: string): void;
  restoreFrom(backupPath: string): void;
  close(): void;
  getSchemaVersion(): number;
}

const LATEST_SCHEMA_VERSION = 2;

function withTransaction<T>(db: DatabaseSyncLike, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if connection is already aborted
    }
    throw err;
  }
}

function removeIfExists(filePath: string): void {
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

function mapProfileRow(row: Record<string, unknown>): ProfileRecord {
  return {
    playerId: String(row.player_id),
    displayName: String(row.display_name),
    characterDocJson:
      row.character_doc_json === null || row.character_doc_json === undefined
        ? null
        : String(row.character_doc_json),
    checkpointJson:
      row.checkpoint_json === null || row.checkpoint_json === undefined
        ? null
        : String(row.checkpoint_json),
    updatedAt: Number(row.updated_at),
  };
}

function mapRewardRow(row: Record<string, unknown>): RewardRecord {
  return {
    playerId: String(row.player_id),
    resultId: String(row.result_id),
    itemId: String(row.item_id),
    count: Number(row.count),
    grantedAt: Number(row.granted_at),
  };
}

function mapDeltaRow(row: Record<string, unknown>): WorldDeltaRecord {
  return {
    worldId: String(row.world_id),
    zoneId: String(row.zone_id),
    entityId: String(row.entity_id),
    patchJson: String(row.patch_json),
    revision: Number(row.revision),
    updatedAt: Number(row.updated_at),
  };
}

function tableExists(db: DatabaseSyncLike, tableName: string): boolean {
  const row = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
    )
    .get(tableName) as Record<string, unknown> | undefined;
  return Boolean(row);
}

function columnExists(
  db: DatabaseSyncLike,
  tableName: string,
  columnName: string,
): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<
    Record<string, unknown>
  >;
  return rows.some((r) => String(r.name) === columnName);
}

export function createDurableStore(dbPath: string): DurableStore {
  const resolvedPath = path.resolve(dbPath);
  let db: DatabaseSyncLike | null = null;

  function ensureOpen(): DatabaseSyncLike {
    if (!db) {
      throw new Error('DurableStore is not initialized. Call init() first.');
    }
    return db;
  }

  function openConnection(): DatabaseSyncLike {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    const conn = new DatabaseSync(resolvedPath);
    conn.exec('PRAGMA journal_mode = WAL');
    conn.exec('PRAGMA foreign_keys = ON');
    conn.exec('PRAGMA synchronous = NORMAL');
    return conn;
  }

  function getSchemaVersionInternal(conn: DatabaseSyncLike): number {
    if (!tableExists(conn, 'schema_migrations')) {
      return 0;
    }
    const row = conn
      .prepare('SELECT MAX(version) AS version FROM schema_migrations')
      .get() as Record<string, unknown> | undefined;
    if (!row || row.version === null || row.version === undefined) {
      return 0;
    }
    return Number(row.version);
  }

  function applyMigrations(conn: DatabaseSyncLike): void {
    conn.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at INTEGER NOT NULL
      )
    `);

    const currentVersion = getSchemaVersionInternal(conn);

    if (currentVersion < 1) {
      withTransaction(conn, () => {
        conn.exec(`
          CREATE TABLE IF NOT EXISTS profiles (
            player_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            character_doc_json TEXT,
            checkpoint_json TEXT,
            updated_at INTEGER NOT NULL
          );

          CREATE TABLE IF NOT EXISTS rewards (
            player_id TEXT NOT NULL,
            result_id TEXT NOT NULL,
            item_id TEXT NOT NULL,
            count INTEGER NOT NULL,
            granted_at INTEGER NOT NULL,
            UNIQUE(player_id, result_id)
          );

          CREATE TABLE IF NOT EXISTS world_deltas (
            world_id TEXT NOT NULL,
            zone_id TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            patch_json TEXT NOT NULL,
            revision INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (world_id, zone_id, entity_id)
          );

          CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
          );
        `);

        conn
          .prepare(
            'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
          )
          .run(1, Date.now());
      });
    }

    if (currentVersion < 2) {
      withTransaction(conn, () => {
        // v1 -> v2 safe upgrade: ensure optional columns/tables/indexes exist
        if (
          tableExists(conn, 'profiles') &&
          !columnExists(conn, 'profiles', 'checkpoint_json')
        ) {
          conn.exec('ALTER TABLE profiles ADD COLUMN checkpoint_json TEXT');
        }
        if (
          tableExists(conn, 'profiles') &&
          !columnExists(conn, 'profiles', 'character_doc_json')
        ) {
          conn.exec('ALTER TABLE profiles ADD COLUMN character_doc_json TEXT');
        }

        conn.exec(`
          CREATE TABLE IF NOT EXISTS rewards (
            player_id TEXT NOT NULL,
            result_id TEXT NOT NULL,
            item_id TEXT NOT NULL,
            count INTEGER NOT NULL,
            granted_at INTEGER NOT NULL,
            UNIQUE(player_id, result_id)
          );

          CREATE TABLE IF NOT EXISTS world_deltas (
            world_id TEXT NOT NULL,
            zone_id TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            patch_json TEXT NOT NULL,
            revision INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (world_id, zone_id, entity_id)
          );

          CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
          );

          CREATE INDEX IF NOT EXISTS idx_world_deltas_zone
            ON world_deltas (world_id, zone_id);

          CREATE INDEX IF NOT EXISTS idx_rewards_player
            ON rewards (player_id);
        `);

        conn
          .prepare(
            'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
          )
          .run(LATEST_SCHEMA_VERSION, Date.now());
      });
    }
  }

  return {
    init(): void {
      if (db) {
        return;
      }
      db = openConnection();
      applyMigrations(db);
    },

    getOrCreateProfile(
      playerId: string,
      displayName: string,
      characterDocJson: string | null = null,
    ): ProfileRecord {
      const conn = ensureOpen();
      return withTransaction(conn, () => {
        const existing = conn
          .prepare('SELECT * FROM profiles WHERE player_id = ?')
          .get(playerId) as Record<string, unknown> | undefined;
        if (existing) {
          return mapProfileRow(existing);
        }
        const now = Date.now();
        conn
          .prepare(
            `INSERT INTO profiles (player_id, display_name, character_doc_json, checkpoint_json, updated_at)
             VALUES (?, ?, ?, NULL, ?)`,
          )
          .run(playerId, displayName, characterDocJson, now);
        return {
          playerId,
          displayName,
          characterDocJson,
          checkpointJson: null,
          updatedAt: now,
        };
      });
    },

    saveProfileCheckpoint(playerId: string, checkpoint: unknown): ProfileRecord {
      const conn = ensureOpen();
      const checkpointJson = JSON.stringify(checkpoint);
      const now = Date.now();
      return withTransaction(conn, () => {
        const existing = conn
          .prepare('SELECT * FROM profiles WHERE player_id = ?')
          .get(playerId) as Record<string, unknown> | undefined;
        if (!existing) {
          throw new Error(`Profile not found for playerId: ${playerId}`);
        }
        conn
          .prepare(
            `UPDATE profiles SET checkpoint_json = ?, updated_at = ? WHERE player_id = ?`,
          )
          .run(checkpointJson, now, playerId);
        const updated = conn
          .prepare('SELECT * FROM profiles WHERE player_id = ?')
          .get(playerId) as Record<string, unknown>;
        return mapProfileRow(updated);
      });
    },

    grantRewardOnce(
      playerId: string,
      resultId: string,
      itemId: string,
      count: number,
    ): GrantRewardResult {
      const conn = ensureOpen();
      return withTransaction(conn, () => {
        const now = Date.now();
        const info = conn
          .prepare(
            `INSERT OR IGNORE INTO rewards (player_id, result_id, item_id, count, granted_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(playerId, resultId, itemId, count, now);
        const row = conn
          .prepare(
            `SELECT * FROM rewards WHERE player_id = ? AND result_id = ?`,
          )
          .get(playerId, resultId) as Record<string, unknown>;
        return {
          granted: Number(info.changes) > 0,
          reward: mapRewardRow(row),
        };
      });
    },

    recordWorldDelta(
      worldId: string,
      zoneId: string,
      entityId: string,
      patchJson: string,
      revision: number,
    ): WorldDeltaRecord {
      const conn = ensureOpen();
      const now = Date.now();
      return withTransaction(conn, () => {
        conn
          .prepare(
            `INSERT INTO world_deltas (world_id, zone_id, entity_id, patch_json, revision, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT (world_id, zone_id, entity_id)
             DO UPDATE SET
               patch_json = excluded.patch_json,
               revision = excluded.revision,
               updated_at = excluded.updated_at
             WHERE excluded.revision >= world_deltas.revision`,
          )
          .run(worldId, zoneId, entityId, patchJson, revision, now);
        const row = conn
          .prepare(
            `SELECT * FROM world_deltas WHERE world_id = ? AND zone_id = ? AND entity_id = ?`,
          )
          .get(worldId, zoneId, entityId) as Record<string, unknown>;
        return mapDeltaRow(row);
      });
    },

    getWorldDeltas(worldId: string, zoneId: string): WorldDeltaRecord[] {
      const conn = ensureOpen();
      const rows = conn
        .prepare(
          `SELECT * FROM world_deltas WHERE world_id = ? AND zone_id = ? ORDER BY entity_id ASC`,
        )
        .all(worldId, zoneId) as Array<Record<string, unknown>>;
      return rows.map(mapDeltaRow);
    },

    getClaimedRewards(playerId: string): RewardRecord[] {
      const conn = ensureOpen();
      const rows = conn
        .prepare(
          `SELECT * FROM rewards WHERE player_id = ? ORDER BY granted_at ASC, result_id ASC`,
        )
        .all(playerId) as Array<Record<string, unknown>>;
      return rows.map(mapRewardRow);
    },

    getBuildPin(): string | null {
      const conn = ensureOpen();
      const row = conn
        .prepare('SELECT value FROM meta WHERE key = ?')
        .get('build_pin') as Record<string, unknown> | undefined;
      return row ? String(row.value) : null;
    },

    setBuildPin(pin: string): void {
      const conn = ensureOpen();
      const now = Date.now();
      withTransaction(conn, () => {
        conn
          .prepare(
            `INSERT INTO meta (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          )
          .run('build_pin', pin, now);
      });
    },

    backupTo(backupPath: string): void {
      const conn = ensureOpen();
      const resolvedBackup = path.resolve(backupPath);
      fs.mkdirSync(path.dirname(resolvedBackup), { recursive: true });
      conn.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      fs.copyFileSync(resolvedPath, resolvedBackup);
    },

    restoreFrom(backupPath: string): void {
      const resolvedBackup = path.resolve(backupPath);
      if (!fs.existsSync(resolvedBackup)) {
        throw new Error(`Backup file not found: ${resolvedBackup}`);
      }
      if (db) {
        try {
          db.close();
        } catch {
          // Ignore close errors when restoring a corrupted DB
        }
        db = null;
      }
      removeIfExists(`${resolvedPath}-wal`);
      removeIfExists(`${resolvedPath}-shm`);
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
      fs.copyFileSync(resolvedBackup, resolvedPath);
      db = openConnection();
      applyMigrations(db);
    },

    close(): void {
      if (db) {
        try {
          db.exec('PRAGMA wal_checkpoint(PASSIVE)');
        } catch {
          // Ignore checkpoint errors on close
        }
        db.close();
        db = null;
      }
    },

    getSchemaVersion(): number {
      const conn = ensureOpen();
      return getSchemaVersionInternal(conn);
    },
  };
}
