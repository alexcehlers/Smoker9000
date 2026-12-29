import { describe, expect, it } from 'vitest';
import { DEFAULT_CALIBRATION } from './storage';
import type { BackupPayload } from './storage';
import { mergeBackupPayloads } from './syncMerge';
import type { ActiveCook, ArchivedCook, CookConfig } from './types';

const baseConfig: CookConfig = {
  category: 'beef',
  cut: 'full_packer',
  attribute: 'prime',
  wrapStrategy: 'paper',
  weightLb: 13,
  pitTempF: 225,
  startingTempF: 40,
  restMinutes: 120,
  wrapTriggerTempF: 165,
  environment: { altitudeFt: 500, humidityPct: 45, windMph: 5, ambientTempF: 68 },
  targetPullTempF: 203,
};

function makeArchived(id: string, startedAt: number, notes = ''): ArchivedCook {
  return {
    id,
    startedAt,
    finishedAt: startedAt + 10 * 3_600_000,
    durationHours: 10,
    config: baseConfig,
    probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
    logs: [{ id: `l-${id}`, timestamp: startedAt + 3_600_000, probeId: 'probe-1', tempF: 110 }],
    pitEvents: [{ timestamp: startedAt, pitTempF: 225 }],
    finalPullTempF: 203,
    projectedServeAt: startedAt + 12 * 3_600_000,
    restMinutes: 120,
    carryoverEstimateF: 4.5,
    notes,
    observedDiffusivityRatio: 1.0,
  };
}

function makeActive(id: string, startedAt: number): ActiveCook {
  return {
    id,
    config: baseConfig,
    startedAt,
    probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
    trackingMode: 'primary',
    logs: [{ id: 'log-1', timestamp: startedAt + 3_600_000, probeId: 'probe-1', tempF: 95 }],
    pitEvents: [{ timestamp: startedAt, pitTempF: 225 }],
    calibrationSnapshot: DEFAULT_CALIBRATION,
  };
}

describe('mergeBackupPayloads', () => {
  it('merges disjoint cook archives without loss and sorts newest-first', () => {
    const local: BackupPayload = {
      version: 1,
      exportedAt: 1000,
      updatedAt: 1000,
      activeCook: null,
      archive: [makeArchived('cook-a', 100_000, 'great bark')],
      calibration: DEFAULT_CALIBRATION,
    };
    const remote: BackupPayload = {
      version: 1,
      exportedAt: 2000,
      updatedAt: 2000,
      activeCook: null,
      archive: [makeArchived('cook-b', 200_000, 'juicy flat')],
      calibration: DEFAULT_CALIBRATION,
    };

    const merged = mergeBackupPayloads(local, remote);
    expect(merged.archive.map((c) => c.id)).toEqual(['cook-b', 'cook-a']);
  });

  it('merges probe logs and pit events when both devices have the same activeCook', () => {
    const start = 500_000;
    const localActive = makeActive('cook-live', start);
    localActive.logs.push({
      id: 'log-local',
      timestamp: start + 7_200_000,
      probeId: 'probe-1',
      tempF: 142,
    });

    const remoteActive = makeActive('cook-live', start);
    remoteActive.logs.push({
      id: 'log-remote',
      timestamp: start + 9_000_000,
      probeId: 'probe-1',
      tempF: 158,
    });
    remoteActive.pitEvents.push({ timestamp: start + 9_000_000, pitTempF: 275 });

    const merged = mergeBackupPayloads(
      {
        version: 1,
        exportedAt: 1000,
        updatedAt: 1000,
        activeCook: localActive,
        archive: [],
        calibration: DEFAULT_CALIBRATION,
      },
      {
        version: 1,
        exportedAt: 2000,
        updatedAt: 2000,
        activeCook: remoteActive,
        archive: [],
        calibration: DEFAULT_CALIBRATION,
      }
    );

    expect(merged.activeCook?.logs.map((l) => l.id)).toEqual(['log-1', 'log-local', 'log-remote']);
    expect(merged.activeCook?.pitEvents).toHaveLength(2);
    expect(merged.activeCook?.pitEvents[1].pitTempF).toBe(275);
  });

  it('prevents resurrecting an activeCook that has already been archived on the other device', () => {
    const start = 300_000;
    const merged = mergeBackupPayloads(
      {
        version: 1,
        exportedAt: 1000,
        updatedAt: 1000,
        activeCook: makeActive('cook-done', start),
        archive: [],
        calibration: DEFAULT_CALIBRATION,
      },
      {
        version: 1,
        exportedAt: 2000,
        updatedAt: 2000,
        activeCook: null,
        archive: [makeArchived('cook-done', start, 'finished on phone')],
        calibration: DEFAULT_CALIBRATION,
      }
    );

    expect(merged.activeCook).toBeNull();
    expect(merged.archive).toHaveLength(1);
    expect(merged.archive[0].notes).toBe('finished on phone');
  });

  it('hydrates an empty fresh device from remote activeCook and archive', () => {
    const start = 400_000;
    const merged = mergeBackupPayloads(
      {
        version: 1,
        exportedAt: 1000,
        updatedAt: 1000,
        activeCook: null,
        archive: [],
        calibration: DEFAULT_CALIBRATION,
      },
      {
        version: 1,
        exportedAt: 2000,
        updatedAt: 2000,
        activeCook: makeActive('cook-live', start),
        archive: [makeArchived('cook-old', 100_000)],
        calibration: DEFAULT_CALIBRATION,
      }
    );

    expect(merged.activeCook?.id).toBe('cook-live');
    expect(merged.archive).toHaveLength(1);
  });

  it('preserves doneness, reverseSear, and searMinutes across activeCook sync merges', () => {
    const start = 600_000;
    const localActive: ActiveCook = {
      ...makeActive('cook-rib', start),
      config: {
        ...baseConfig,
        cut: 'rib_roast',
        wrapStrategy: 'bare',
        doneness: 'medium_rare',
        reverseSear: false,
        searMethod: 'gas_grill',
        searMinutes: 8,
      },
    };
    const remoteActive: ActiveCook = {
      ...makeActive('cook-rib', start),
      config: {
        ...baseConfig,
        cut: 'rib_roast',
        wrapStrategy: 'bare',
      },
    };

    const merged = mergeBackupPayloads(
      {
        version: 1,
        exportedAt: 1000,
        updatedAt: 1000,
        activeCook: localActive,
        archive: [],
        calibration: DEFAULT_CALIBRATION,
      },
      {
        version: 1,
        exportedAt: 2000,
        updatedAt: 2000,
        activeCook: remoteActive,
        archive: [],
        calibration: DEFAULT_CALIBRATION,
      }
    );

    expect(merged.activeCook?.config.doneness).toBe('medium_rare');
    expect(merged.activeCook?.config.reverseSear).toBe(false);
    expect(merged.activeCook?.config.searMethod).toBe('gas_grill');
    expect(merged.activeCook?.config.searMinutes).toBe(8);
  });
});
