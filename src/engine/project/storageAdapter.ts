import {
  migrateProjectDocument,
  validateProjectDocument,
  type WrenchProjectDocument,
} from './projectSchema';

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys?(): string[];
}

export interface StorageQuotaError extends Error {
  code: 'QUOTA_EXCEEDED';
}

export function createQuotaError(message = 'Storage quota exceeded.'): StorageQuotaError {
  const err = new Error(message) as StorageQuotaError;
  err.name = 'StorageQuotaError';
  err.code = 'QUOTA_EXCEEDED';
  return err;
}

export function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: string; code?: string | number };
  return (
    e.code === 'QUOTA_EXCEEDED' ||
    e.code === 22 ||
    e.code === 1014 ||
    e.name === 'QuotaExceededError' ||
    e.name === 'StorageQuotaError'
  );
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function createMemoryBackend(): StorageBackend {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    keys: () => [...map.keys()],
  };
}

export interface StorageAdapter {
  saveDraft(projectId: string, doc: WrenchProjectDocument): void;
  loadDraft(projectId: string): WrenchProjectDocument | null;
  commitRevision(projectId: string, doc: WrenchProjectDocument): WrenchProjectDocument;
  createBackup(projectId: string, doc: WrenchProjectDocument): string;
  recoverLatest(projectId: string): WrenchProjectDocument | null;
  quotaError: boolean;
  exportSourceJson(doc: WrenchProjectDocument): string;
  importSourceJson(json: string): WrenchProjectDocument;
}

const DRAFT_PREFIX = 'wrench:draft:';
const REVISION_PREFIX = 'wrench:rev:';
const BACKUP_PREFIX = 'wrench:backup:';
const BACKUP_INDEX_PREFIX = 'wrench:backups:';

export function createStorageAdapter(backend?: StorageBackend): StorageAdapter {
  const store = backend ?? createMemoryBackend();
  let lastQuotaError = false;

  const safeSetItem = (key: string, value: string): void => {
    try {
      store.setItem(key, value);
      lastQuotaError = false;
    } catch (err) {
      if (isQuotaError(err)) {
        lastQuotaError = true;
        throw createQuotaError(err instanceof Error ? err.message : undefined);
      }
      throw err;
    }
  };

  const readBackupIndex = (projectId: string): string[] => {
    const raw = store.getItem(`${BACKUP_INDEX_PREFIX}${projectId}`);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
    } catch {
      return [];
    }
  };

  const adapter: StorageAdapter = {
    saveDraft(projectId, doc) {
      const validated = validateProjectDocument(doc);
      if (!validated.valid) {
        throw new Error(`Invalid project draft: ${validated.issues[0]?.path} ${validated.issues[0]?.message}`);
      }
      safeSetItem(`${DRAFT_PREFIX}${projectId}`, JSON.stringify(validated.document));
    },

    loadDraft(projectId) {
      const raw = store.getItem(`${DRAFT_PREFIX}${projectId}`);
      if (!raw) return null;
      return migrateProjectDocument(JSON.parse(raw));
    },

    commitRevision(projectId, doc) {
      const committed: WrenchProjectDocument = {
        ...doc,
        revision: (doc.revision ?? 0) + 1,
      };
      const validated = validateProjectDocument(committed);
      if (!validated.valid) {
        throw new Error(`Invalid project revision: ${validated.issues[0]?.path} ${validated.issues[0]?.message}`);
      }
      const json = JSON.stringify(validated.document);
      safeSetItem(`${REVISION_PREFIX}${projectId}:${validated.document.revision}`, json);
      safeSetItem(`${DRAFT_PREFIX}${projectId}`, json);
      adapter.createBackup(projectId, validated.document);
      return validated.document;
    },

    createBackup(projectId, doc) {
      const validated = validateProjectDocument(doc);
      if (!validated.valid) {
        throw new Error(`Invalid project backup: ${validated.issues[0]?.path} ${validated.issues[0]?.message}`);
      }
      const index = readBackupIndex(projectId);
      const key = `${BACKUP_PREFIX}${projectId}:${Date.now()}:${index.length}`;
      safeSetItem(key, JSON.stringify(validated.document));
      index.push(key);
      safeSetItem(`${BACKUP_INDEX_PREFIX}${projectId}`, JSON.stringify(index));
      return key;
    },

    recoverLatest(projectId) {
      const index = readBackupIndex(projectId);
      for (let i = index.length - 1; i >= 0; i--) {
        const raw = store.getItem(index[i]!);
        if (!raw) continue;
        try {
          return migrateProjectDocument(JSON.parse(raw));
        } catch {
          continue;
        }
      }
      return adapter.loadDraft(projectId);
    },

    get quotaError() {
      return lastQuotaError;
    },

    exportSourceJson(doc) {
      const validated = validateProjectDocument(doc);
      if (!validated.valid) {
        throw new Error(`Cannot export invalid project: ${validated.issues[0]?.path} ${validated.issues[0]?.message}`);
      }
      return JSON.stringify(stripUndefined(validated.document), null, 2);
    },

    importSourceJson(json) {
      const parsed = JSON.parse(json);
      const migrated = migrateProjectDocument(parsed);
      const validated = validateProjectDocument(migrated);
      if (!validated.valid) {
        throw new Error(`Imported project is invalid: ${validated.issues[0]?.path} ${validated.issues[0]?.message}`);
      }
      return stripUndefined(validated.document);
    },
  };

  return adapter;
}
