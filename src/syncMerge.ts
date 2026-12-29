import type { BackupPayload } from './storage';
import type {
  ActiveCook,
  ArchivedCook,
  CookPreset,
  PitTempEvent,
  ProbeDefinition,
  SmokerCalibration,
  TelemetryLog,
} from './types';

/**
 * Conflict-free two-way merge between local and remote BackupPayloads.
 */
export function mergeBackupPayloads(
  local: BackupPayload,
  remote: BackupPayload
): BackupPayload {
  const localTs = local.updatedAt ?? local.exportedAt ?? 0;
  const remoteTs = remote.updatedAt ?? remote.exportedAt ?? 0;
  const remoteIsNewer = remoteTs > localTs;

  // 1. Merge Cook Archive by ID
  const archiveMap = new Map<string, ArchivedCook>();
  for (const item of [...(remote.archive || []), ...(local.archive || [])]) {
    const existing = archiveMap.get(item.id);
    if (!existing) {
      archiveMap.set(item.id, item);
      continue;
    }
    const useIncoming =
      item.finishedAt > existing.finishedAt ||
      (item.finishedAt === existing.finishedAt &&
        (item.notes?.length ?? 0) > (existing.notes?.length ?? 0)) ||
      item.logs.length > existing.logs.length;

    if (useIncoming) {
      archiveMap.set(item.id, {
        ...item,
        notes:
          (item.notes?.trim().length ?? 0) >= (existing.notes?.trim().length ?? 0)
            ? item.notes
            : existing.notes,
      });
    }
  }

  const mergedArchive = Array.from(archiveMap.values()).sort(
    (a, b) => b.startedAt - a.startedAt
  );
  const archivedIds = new Set(mergedArchive.map((c) => c.id));

  // 2. Resolve Active Cook (never resurrect a cook already in mergedArchive)
  const localActive =
    local.activeCook && !archivedIds.has(local.activeCook.id) ? local.activeCook : null;
  const remoteActive =
    remote.activeCook && !archivedIds.has(remote.activeCook.id) ? remote.activeCook : null;

  let mergedActive: ActiveCook | null = null;
  if (localActive && remoteActive) {
    if (localActive.id === remoteActive.id) {
      mergedActive = mergeSameActiveCook(localActive, remoteActive, remoteIsNewer);
    } else {
      mergedActive =
        remoteActive.startedAt > localActive.startedAt ? remoteActive : localActive;
    }
  } else {
    mergedActive = localActive ?? remoteActive;
  }

  // 3. Merge Calibration + Presets
  const presetMap = new Map<string, CookPreset>();
  for (const preset of [
    ...(remote.calibration?.presets || []),
    ...(local.calibration?.presets || []),
  ]) {
    const prev = presetMap.get(preset.id);
    if (!prev || preset.createdAt >= prev.createdAt) {
      presetMap.set(preset.id, preset);
    }
  }
  const baseCal: SmokerCalibration = remoteIsNewer ? remote.calibration : local.calibration;
  const mergedCalibration: SmokerCalibration = {
    ...baseCal,
    presets: Array.from(presetMap.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 12),
  };

  const now = Date.now();
  return {
    version: 1,
    exportedAt: now,
    updatedAt: now,
    activeCook: mergedActive,
    archive: mergedArchive,
    calibration: mergedCalibration,
  };
}

function mergeSameActiveCook(
  local: ActiveCook,
  remote: ActiveCook,
  remoteIsNewer: boolean
): ActiveCook {
  const probeMap = new Map<string, ProbeDefinition>();
  for (const p of [...remote.probes, ...local.probes]) {
    probeMap.set(p.id, p);
  }

  const logMap = new Map<string, TelemetryLog>();
  for (const l of [...remote.logs, ...local.logs]) {
    logMap.set(l.id, l);
  }

  const pitMap = new Map<string, PitTempEvent>();
  for (const evt of [...remote.pitEvents, ...local.pitEvents]) {
    pitMap.set(`${evt.timestamp}:${evt.pitTempF}`, evt);
  }

  const actualWrap =
    local.actualWrap && remote.actualWrap
      ? remote.actualWrap.timestamp >= local.actualWrap.timestamp
        ? remote.actualWrap
        : local.actualWrap
      : local.actualWrap ?? remote.actualWrap;

  const newer = remoteIsNewer ? remote : local;
  const older = remoteIsNewer ? local : remote;
  const mergedConfig = {
    ...older.config,
    ...newer.config,
    doneness: newer.config.doneness ?? older.config.doneness,
    reverseSear: newer.config.reverseSear ?? older.config.reverseSear,
    searMethod: newer.config.searMethod ?? older.config.searMethod,
    searMinutes: newer.config.searMinutes ?? older.config.searMinutes,
  };

  return {
    ...newer,
    config: mergedConfig,
    probes: Array.from(probeMap.values()),
    logs: Array.from(logMap.values()).sort((a, b) => a.timestamp - b.timestamp),
    pitEvents: Array.from(pitMap.values()).sort((a, b) => a.timestamp - b.timestamp),
    actualWrap,
  };
}
