import type {
  ActiveCook,
  ArchivedCook,
  CookPreset,
  EnvironmentConditions,
  SmokerCalibration,
} from './types';

const DB_NAME = 'smoker9000-db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

const LS_ACTIVE_KEY = 'smoker9000:active_cook';
const LS_ARCHIVE_KEY = 'smoker9000:archive';
const LS_CALIBRATION_KEY = 'smoker9000:calibration';

export const DEFAULT_CALIBRATION: SmokerCalibration = {
  smokerName: 'Pellet Smoker',
  pitOffsetF: 0,
  thermalFactor: 1.0,
  waterPan: false,
  convectionMultiplier: 1.12,
  presets: [],
};

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function lsGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function lsSet<T>(key: string, value: T): void {
  try {
    if (value === null || value === undefined) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadActiveCookSync(): ActiveCook | null {
  return lsGet<ActiveCook>(LS_ACTIVE_KEY);
}

export async function loadActiveCook(): Promise<ActiveCook | null> {
  const local = lsGet<ActiveCook>(LS_ACTIVE_KEY);
  const idb = await idbGet<ActiveCook>('activeCook');
  if (idb && (!local || idb.startedAt >= local.startedAt)) {
    lsSet(LS_ACTIVE_KEY, idb);
    return idb;
  }
  return local;
}

export async function saveActiveCook(cook: ActiveCook | null): Promise<void> {
  lsSet(LS_ACTIVE_KEY, cook);
  await idbSet('activeCook', cook);
}

export function loadArchiveSync(): ArchivedCook[] {
  return lsGet<ArchivedCook[]>(LS_ARCHIVE_KEY) ?? [];
}

export async function loadArchive(): Promise<ArchivedCook[]> {
  const local = lsGet<ArchivedCook[]>(LS_ARCHIVE_KEY);
  const idb = await idbGet<ArchivedCook[]>('archive');
  if (idb && idb.length >= (local?.length ?? 0)) {
    lsSet(LS_ARCHIVE_KEY, idb);
    return idb;
  }
  return local ?? [];
}

export async function saveArchive(archive: ArchivedCook[]): Promise<void> {
  lsSet(LS_ARCHIVE_KEY, archive);
  await idbSet('archive', archive);
}

export function loadCalibrationSync(): SmokerCalibration {
  const raw = lsGet<Partial<SmokerCalibration>>(LS_CALIBRATION_KEY);
  return normalizeCalibration(raw);
}

export async function loadCalibration(): Promise<SmokerCalibration> {
  const local = lsGet<Partial<SmokerCalibration>>(LS_CALIBRATION_KEY);
  const idb = await idbGet<Partial<SmokerCalibration>>('calibration');
  const merged = normalizeCalibration(idb ?? local);
  lsSet(LS_CALIBRATION_KEY, merged);
  return merged;
}

export async function saveCalibration(cal: SmokerCalibration): Promise<void> {
  const normalized = normalizeCalibration(cal);
  lsSet(LS_CALIBRATION_KEY, normalized);
  await idbSet('calibration', normalized);
}

function normalizeCalibration(raw: Partial<SmokerCalibration> | null | undefined): SmokerCalibration {
  if (!raw) return { ...DEFAULT_CALIBRATION, presets: [] };
  return {
    smokerName: raw.smokerName || 'Pellet Smoker',
    pitOffsetF: Number.isFinite(raw.pitOffsetF) ? Number(raw.pitOffsetF) : 0,
    thermalFactor: Number.isFinite(raw.thermalFactor) ? Number(raw.thermalFactor) : 1.0,
    waterPan: Boolean(raw.waterPan),
    convectionMultiplier: Number.isFinite(raw.convectionMultiplier)
      ? Number(raw.convectionMultiplier)
      : 1.12,
    presets: Array.isArray(raw.presets) ? (raw.presets as CookPreset[]) : [],
  };
}

export interface BackupPayload {
  version: number;
  exportedAt: number;
  updatedAt?: number;
  activeCook: ActiveCook | null;
  archive: ArchivedCook[];
  calibration: SmokerCalibration;
}

export interface CloudSyncMeta {
  lastSyncedAt: number | null;
}

const LS_SYNC_KEY = 'smoker9000:sync_meta';
const LS_LAST_ENV_KEY = 'smoker9000:last_env';

export function loadLastEnvironment(): EnvironmentConditions | null {
  const stored = lsGet<Partial<EnvironmentConditions>>(LS_LAST_ENV_KEY);
  if (
    !stored ||
    typeof stored.altitudeFt !== 'number' ||
    !Number.isFinite(stored.altitudeFt) ||
    typeof stored.humidityPct !== 'number' ||
    !Number.isFinite(stored.humidityPct) ||
    typeof stored.windMph !== 'number' ||
    !Number.isFinite(stored.windMph) ||
    typeof stored.ambientTempF !== 'number' ||
    !Number.isFinite(stored.ambientTempF)
  ) {
    return null;
  }
  return {
    altitudeFt: Math.max(0, Math.round(stored.altitudeFt)),
    humidityPct: Math.min(100, Math.max(1, Math.round(stored.humidityPct))),
    windMph: Math.max(0, Math.round(stored.windMph * 10) / 10),
    ambientTempF: Math.round(stored.ambientTempF),
    ...(typeof stored.syncedAt === 'number' && Number.isFinite(stored.syncedAt)
      ? { syncedAt: stored.syncedAt }
      : {}),
    ...(typeof stored.locationLabel === 'string' ? { locationLabel: stored.locationLabel } : {}),
  };
}

export function saveLastEnvironment(env: EnvironmentConditions): void {
  lsSet(LS_LAST_ENV_KEY, env);
}

export function loadSyncMeta(): CloudSyncMeta {
  const stored = lsGet<Partial<CloudSyncMeta>>(LS_SYNC_KEY);
  return {
    lastSyncedAt: typeof stored?.lastSyncedAt === 'number' ? stored.lastSyncedAt : null,
  };
}

export function saveSyncMeta(meta: CloudSyncMeta): void {
  lsSet(LS_SYNC_KEY, meta);
}

export async function applyBackupPayload(payload: BackupPayload): Promise<BackupPayload> {
  const normalized: BackupPayload = {
    version: 1,
    exportedAt: payload.exportedAt ?? Date.now(),
    updatedAt: payload.updatedAt ?? Date.now(),
    activeCook: payload.activeCook ?? null,
    archive: Array.isArray(payload.archive) ? payload.archive : [],
    calibration: normalizeCalibration(payload.calibration),
  };

  await Promise.all([
    saveActiveCook(normalized.activeCook),
    saveArchive(normalized.archive),
    saveCalibration(normalized.calibration),
  ]);

  return normalized;
}

export async function exportAllDataJson(): Promise<string> {
  const [activeCook, archive, calibration] = await Promise.all([
    loadActiveCook(),
    loadArchive(),
    loadCalibration(),
  ]);
  const now = Date.now();
  const payload: BackupPayload = {
    version: 1,
    exportedAt: now,
    updatedAt: now,
    activeCook,
    archive,
    calibration,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importAllDataJson(jsonText: string): Promise<BackupPayload> {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.archive)) {
    throw new Error('Invalid Meat Master backup file.');
  }
  return applyBackupPayload({
    version: 1,
    exportedAt: parsed.exportedAt ?? Date.now(),
    updatedAt: parsed.updatedAt ?? Date.now(),
    activeCook: parsed.activeCook ?? null,
    archive: parsed.archive,
    calibration: normalizeCalibration(parsed.calibration),
  });
}
