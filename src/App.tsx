import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Flame } from 'lucide-react';
import { ActiveCookDashboard } from './components/ActiveCookDashboard';
import { CloudSyncModal } from './components/CloudSyncModal';
import { CookConfigScreen } from './components/CookConfigScreen';
import { IdleDashboard } from './components/IdleDashboard';
import {
  applyBackupPayload,
  loadActiveCook,
  loadActiveCookSync,
  loadArchive,
  loadArchiveSync,
  loadCalibration,
  loadCalibrationSync,
  loadSyncMeta,
  saveActiveCook,
  saveArchive,
  saveCalibration,
  saveSyncMeta,
} from './storage';
import type { BackupPayload, CloudSyncMeta } from './storage';
import {
  deleteArchivedCookFromSupabase,
  getCurrentUser,
  pushPayloadToSupabase,
  signOutSupabase,
  subscribeAuthState,
  syncWithSupabase,
} from './supabaseSync';
import { predictCook, resolveReverseSear } from './thermodynamics';
import type {
  ActiveCook,
  ArchivedCook,
  CookConfig,
  EnvironmentConditions,
  ProbeTrackingMode,
  SmokerCalibration,
  WrapStrategy,
} from './types';

type ScreenView = 'dashboard' | 'config';

const DEFAULT_ENV: EnvironmentConditions = {
  altitudeFt: 500,
  humidityPct: 45,
  windMph: 5,
  ambientTempF: 68,
};

export const App: React.FC = () => {
  const [activeCook, setActiveCook] = useState<ActiveCook | null>(() => loadActiveCookSync());
  const [archive, setArchive] = useState<ArchivedCook[]>(() => loadArchiveSync());
  const [calibration, setCalibration] = useState<SmokerCalibration>(() => loadCalibrationSync());
  const [syncMeta, setSyncMeta] = useState<CloudSyncMeta>(() => loadSyncMeta());
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [screen, setScreen] = useState<ScreenView>('dashboard');
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);

  const dataUpdatedAtRef = useRef<number>(Date.now());
  const autoPushTimerRef = useRef<number | null>(null);
  const isApplyingRemoteRef = useRef(false);
  const initialSyncedUserIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' = 'ok') => {
    setToast({ text, tone });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  // Rehydrate from IndexedDB on mount in case iOS cleared or updated IDB
  useEffect(() => {
    let mounted = true;
    Promise.all([loadActiveCook(), loadArchive(), loadCalibration()]).then(
      ([cook, arch, cal]) => {
        if (!mounted) return;
        if (cook) setActiveCook(cook);
        if (arch.length > 0) setArchive(arch);
        setCalibration(cal);
      }
    );
    return () => {
      mounted = false;
    };
  }, []);

  const buildLocalPayload = useCallback(
    (): BackupPayload => ({
      version: 1,
      exportedAt: Date.now(),
      updatedAt: dataUpdatedAtRef.current,
      activeCook,
      archive,
      calibration,
    }),
    [activeCook, archive, calibration]
  );

  const runCloudSync = useCallback(
    async (userId: string, silent = false) => {
      setCloudSyncing(true);
      try {
        const { mergedPayload, syncedAt } = await syncWithSupabase(userId, buildLocalPayload());
        isApplyingRemoteRef.current = true;
        const applied = await applyBackupPayload(mergedPayload);
        dataUpdatedAtRef.current = applied.updatedAt ?? Date.now();
        setActiveCook(applied.activeCook);
        setArchive(applied.archive);
        setCalibration(applied.calibration);

        const nextMeta: CloudSyncMeta = { lastSyncedAt: syncedAt };
        setSyncMeta(nextMeta);
        saveSyncMeta(nextMeta);
        if (!silent) {
          showToast('Synced with Supabase');
        }
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Supabase sync failed',
            'warn'
          );
          throw err;
        }
      } finally {
        setCloudSyncing(false);
      }
    },
    [buildLocalPayload, showToast]
  );

  // Restore Supabase session & subscribe to auth changes
  useEffect(() => {
    let mounted = true;
    getCurrentUser().then((user) => {
      if (!mounted) return;
      setAuthUser(user);
    });
    const unsubscribe = subscribeAuthState((user) => {
      if (!mounted) return;
      setAuthUser(user);
      if (!user) {
        initialSyncedUserIdRef.current = null;
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Automatically sync once whenever a user session becomes active
  useEffect(() => {
    if (!authUser) return;
    if (initialSyncedUserIdRef.current === authUser.id) return;
    initialSyncedUserIdRef.current = authUser.id;
    void runCloudSync(authUser.id, true);
  }, [authUser, runCloudSync]);

  // Debounced auto-push local changes to Supabase while signed in
  useEffect(() => {
    if (isApplyingRemoteRef.current) {
      isApplyingRemoteRef.current = false;
      return;
    }
    if (!authUser) return;

    if (autoPushTimerRef.current) {
      window.clearTimeout(autoPushTimerRef.current);
    }
    autoPushTimerRef.current = window.setTimeout(async () => {
      try {
        setCloudSyncing(true);
        const syncedAt = await pushPayloadToSupabase(authUser.id, buildLocalPayload());
        const nextMeta: CloudSyncMeta = { lastSyncedAt: syncedAt };
        setSyncMeta(nextMeta);
        saveSyncMeta(nextMeta);
      } catch {
        // Keep local-first state intact if offline; next manual/online sync reconciles
      } finally {
        setCloudSyncing(false);
      }
    }, 1200);

    return () => {
      if (autoPushTimerRef.current) {
        window.clearTimeout(autoPushTimerRef.current);
      }
    };
  }, [activeCook, archive, calibration, authUser, buildLocalPayload]);

  const handleCloudSyncNow = async () => {
    if (!authUser) return;
    await runCloudSync(authUser.id, false);
  };

  const handleCloudAuthSuccess = async (user: User) => {
    setAuthUser(user);
    initialSyncedUserIdRef.current = user.id;
    await runCloudSync(user.id, false);
  };

  const handleCloudSignOut = async () => {
    await signOutSupabase();
    setAuthUser(null);
    initialSyncedUserIdRef.current = null;
    showToast('Signed out of Supabase', 'warn');
  };

  const persistActiveCook = (next: ActiveCook | null) => {
    dataUpdatedAtRef.current = Date.now();
    setActiveCook(next);
    void saveActiveCook(next);
  };

  const persistArchive = (next: ArchivedCook[]) => {
    dataUpdatedAtRef.current = Date.now();
    setArchive(next);
    void saveArchive(next);
  };

  const persistCalibration = (next: SmokerCalibration) => {
    dataUpdatedAtRef.current = Date.now();
    setCalibration(next);
    void saveCalibration(next);
  };

  const handleStartCook = (config: CookConfig) => {
    const now = Date.now();
    const newCook: ActiveCook = {
      id: `cook-${now}`,
      config,
      startedAt: now,
      probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
      trackingMode: 'primary',
      logs: [],
      pitEvents: [{ timestamp: now, pitTempF: config.pitTempF }],
      calibrationSnapshot: calibration,
    };
    persistActiveCook(newCook);
    setScreen('dashboard');
    showToast('Live cook started');
  };

  const handleLogTemp = (
    probeId: string,
    tempF: number,
    timestampMs: number,
    events?: { pitTempF?: number; wrapStrategy?: WrapStrategy }
  ) => {
    if (!activeCook) return;
    const probeName = activeCook.probes.find((p) => p.id === probeId)?.name ?? 'Probe 1';
    const nextLogs = [
      ...activeCook.logs,
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: timestampMs,
        probeId,
        tempF,
        ...(events?.pitTempF !== undefined ? { pitTempF: events.pitTempF } : {}),
      },
    ].sort((a, b) => a.timestamp - b.timestamp);

    const nextPitEvents =
      events?.pitTempF !== undefined
        ? [...activeCook.pitEvents, { timestamp: timestampMs, pitTempF: events.pitTempF }].sort(
            (a, b) => a.timestamp - b.timestamp
          )
        : activeCook.pitEvents;

    const nextWrap =
      events?.wrapStrategy !== undefined
        ? { strategy: events.wrapStrategy, timestamp: timestampMs }
        : activeCook.actualWrap;

    persistActiveCook({
      ...activeCook,
      logs: nextLogs,
      pitEvents: nextPitEvents,
      ...(nextWrap ? { actualWrap: nextWrap } : {}),
    });

    const extras: string[] = [];
    if (events?.pitTempF !== undefined) extras.push(`pit ${events.pitTempF}°F`);
    if (events?.wrapStrategy !== undefined) extras.push(`wrap ${events.wrapStrategy.toUpperCase()}`);
    showToast(
      extras.length > 0
        ? `Logged ${tempF}°F (${probeName}) + ${extras.join(', ')}`
        : `Logged ${tempF}°F on ${probeName}`
    );
  };

  const handleRemoveLog = (logId: string) => {
    if (!activeCook) return;
    persistActiveCook({
      ...activeCook,
      logs: activeCook.logs.filter((l) => l.id !== logId),
    });
    showToast('Reading removed', 'warn');
  };

  const handleAddProbe = () => {
    if (!activeCook || activeCook.probes.length >= 4) return;
    const idx = activeCook.probes.length + 1;
    const colors = ['#FFFFFF', '#38BDF8', '#FBBF24', '#C084FC'];
    persistActiveCook({
      ...activeCook,
      probes: [
        ...activeCook.probes,
        {
          id: `probe-${idx}`,
          name: `Probe ${idx}`,
          color: colors[(idx - 1) % colors.length],
          isPrimary: false,
        },
      ],
    });
    showToast(`Added Probe ${idx}`);
  };

  const handleRenameProbe = (probeId: string, name: string) => {
    if (!activeCook) return;
    persistActiveCook({
      ...activeCook,
      probes: activeCook.probes.map((p) => (p.id === probeId ? { ...p, name } : p)),
    });
  };

  const handleRemoveProbe = (probeId: string) => {
    if (!activeCook || activeCook.probes.length <= 1) return;
    const remaining = activeCook.probes.filter((p) => p.id !== probeId);
    if (!remaining.some((p) => p.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    persistActiveCook({
      ...activeCook,
      probes: remaining,
    });
    showToast('Probe removed', 'warn');
  };

  const handleSetTrackingMode = (trackingMode: ProbeTrackingMode) => {
    if (!activeCook) return;
    persistActiveCook({ ...activeCook, trackingMode });
  };

  const handleLogPitTemp = (pitTempF: number, timestampMs: number) => {
    if (!activeCook) return;
    const nextEvents = [...activeCook.pitEvents, { timestamp: timestampMs, pitTempF }].sort(
      (a, b) => a.timestamp - b.timestamp
    );
    persistActiveCook({ ...activeCook, pitEvents: nextEvents });
    showToast(`Pit temp updated to ${pitTempF}°F`);
  };

  const handleMarkWrapped = (strategy: WrapStrategy, timestampMs: number) => {
    if (!activeCook) return;
    persistActiveCook({
      ...activeCook,
      actualWrap: { strategy, timestamp: timestampMs },
    });
    showToast(`Wrap set to ${strategy.toUpperCase()}`);
  };

  const handleClearWrap = () => {
    if (!activeCook) return;
    const { actualWrap: _removed, ...rest } = activeCook;
    persistActiveCook(rest);
    showToast(`Reverted to auto-wrap (${activeCook.config.wrapStrategy.toUpperCase()})`);
  };

  const handleUpdateRestMinutes = (restMinutes: number) => {
    if (!activeCook) return;
    persistActiveCook({
      ...activeCook,
      config: { ...activeCook.config, restMinutes },
    });
    showToast(`Rest hold updated to ${restMinutes}m`);
  };

  const handleUpdateActiveConfig = (patch: {
    weightLb?: number;
    targetPullTempF?: number;
    restMinutes?: number;
    startedAt?: number;
  }) => {
    if (!activeCook) return;
    const nextStartedAt = patch.startedAt ?? activeCook.startedAt;
    const nextPitEvents =
      patch.startedAt !== undefined && activeCook.pitEvents.length > 0
        ? [
            { ...activeCook.pitEvents[0], timestamp: nextStartedAt },
            ...activeCook.pitEvents.slice(1),
          ]
        : activeCook.pitEvents;

    persistActiveCook({
      ...activeCook,
      startedAt: nextStartedAt,
      pitEvents: nextPitEvents,
      config: {
        ...activeCook.config,
        weightLb: patch.weightLb ?? activeCook.config.weightLb,
        targetPullTempF: patch.targetPullTempF ?? activeCook.config.targetPullTempF,
        restMinutes: patch.restMinutes ?? activeCook.config.restMinutes,
      },
    });
  };

  const handleFinishCook = (notes: string) => {
    if (!activeCook) return;
    const finishedAt = Date.now();
    const prediction = predictCook(activeCook, finishedAt);
    const primaryProbeId =
      activeCook.probes.find((p) => p.isPrimary)?.id ?? activeCook.probes[0]?.id ?? 'probe-1';
    const lastPrimaryLog = [...activeCook.logs]
      .filter((l) => l.probeId === primaryProbeId)
      .sort((a, b) => b.timestamp - a.timestamp)[0];

    const finalPullTempF = lastPrimaryLog
      ? lastPrimaryLog.tempF
      : activeCook.config.targetPullTempF;
    const durationHours = Math.max(0.1, (finishedAt - activeCook.startedAt) / 3_600_000);

    const { enabled: searOn, searMinutes } = resolveReverseSear(activeCook.config);
    const archived: ArchivedCook = {
      id: activeCook.id,
      startedAt: activeCook.startedAt,
      finishedAt,
      durationHours,
      config: activeCook.config,
      probes: activeCook.probes,
      logs: activeCook.logs,
      pitEvents: activeCook.pitEvents,
      actualWrap: activeCook.actualWrap,
      finalPullTempF,
      projectedServeAt: finishedAt + (activeCook.config.restMinutes + (searOn ? searMinutes : 0)) * 60_000,
      restMinutes: activeCook.config.restMinutes,
      carryoverEstimateF: prediction.carryoverEstimateF,
      notes: notes.trim(),
      observedDiffusivityRatio: prediction.observedDiffusivityRatio,
    };

    persistArchive([archived, ...archive]);
    persistActiveCook(null);
    setScreen('dashboard');
    showToast('Cook archived to journal');
  };

  const handleCancelCook = () => {
    if (!activeCook) return;
    persistActiveCook(null);
    setScreen('dashboard');
    showToast('Cook discarded', 'warn');
  };

  const handleUpdateArchiveNotes = (id: string, notes: string) => {
    persistArchive(archive.map((item) => (item.id === id ? { ...item, notes } : item)));
  };

  const handleDeleteArchiveCook = (id: string) => {
    persistArchive(archive.filter((item) => item.id !== id));
    if (authUser) {
      void deleteArchivedCookFromSupabase(authUser.id, id).catch(() => undefined);
    }
    showToast('Journal entry deleted', 'warn');
  };

  const handleDataImported = () => {
    void Promise.all([loadActiveCook(), loadArchive(), loadCalibration()]).then(
      ([cook, arch, cal]) => {
        dataUpdatedAtRef.current = Date.now();
        setActiveCook(cook);
        setArchive(arch);
        setCalibration(cal);
        showToast('Backup restored');
      }
    );
  };

  const latestEnvironment = archive[0]?.config.environment ?? DEFAULT_ENV;

  return (
    <div className="app-shell">
      <main style={{ flex: 1 }}>
        {screen === 'config' && !activeCook ? (
          <CookConfigScreen
            initialEnvironment={latestEnvironment}
            calibration={calibration}
            archive={archive}
            onSaveCalibration={persistCalibration}
            onDataImported={handleDataImported}
            onBack={() => setScreen('dashboard')}
            onStartCook={handleStartCook}
          />
        ) : activeCook ? (
          <ActiveCookDashboard
            cook={activeCook}
            archive={archive}
            cloudConnected={Boolean(authUser)}
            cloudSyncing={cloudSyncing}
            onOpenCloudSync={() => setCloudModalOpen(true)}
            onLogTemp={handleLogTemp}
            onRemoveLog={handleRemoveLog}
            onAddProbe={handleAddProbe}
            onRenameProbe={handleRenameProbe}
            onRemoveProbe={handleRemoveProbe}
            onSetTrackingMode={handleSetTrackingMode}
            onLogPitTemp={handleLogPitTemp}
            onMarkWrapped={handleMarkWrapped}
            onClearWrap={handleClearWrap}
            onUpdateRestMinutes={handleUpdateRestMinutes}
            onUpdateActiveConfig={handleUpdateActiveConfig}
            onFinishCook={handleFinishCook}
            onCancelCook={handleCancelCook}
            onUpdateArchiveNotes={handleUpdateArchiveNotes}
            onDeleteArchiveCook={handleDeleteArchiveCook}
          />
        ) : (
          <IdleDashboard
            archive={archive}
            cloudConnected={Boolean(authUser)}
            cloudSyncing={cloudSyncing}
            onOpenCloudSync={() => setCloudModalOpen(true)}
            onIgniteClick={() => setScreen('config')}
            onUpdateNotes={handleUpdateArchiveNotes}
            onDeleteCook={handleDeleteArchiveCook}
          />
        )}
      </main>

      {/* Floating Toast Notification */}
      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 80,
            backgroundColor: toast.tone === 'ok' ? '#1B3B2B' : '#3F1D1D',
            border: toast.tone === 'ok' ? '1px solid #34D399' : '1px solid #F87171',
            color: toast.tone === 'ok' ? '#34D399' : '#FCA5A5',
            borderRadius: 999,
            padding: '8px 16px',
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.03em',
            whiteSpace: 'nowrap',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.6)',
            pointerEvents: 'none',
          }}
        >
          {toast.text}
        </div>
      )}

      {/* Bottom Tab Bar */}
      <nav className="bottom-nav" aria-label="Primary navigation">
        <button
          type="button"
          onClick={() => setScreen('dashboard')}
          style={{
            width: '100%',
            background: 'transparent',
            border: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            cursor: 'pointer',
            color: screen === 'dashboard' ? '#FF5500' : '#9CA3AF',
            padding: 0,
          }}
        >
          <Flame
            size={20}
            color={screen === 'dashboard' ? '#FF5500' : '#9CA3AF'}
            fill={activeCook && screen === 'dashboard' ? '#FF5500' : 'none'}
          />
          <span className="micro-label" style={{ fontSize: 10 }}>
            Dashboard
          </span>
        </button>
      </nav>

      <CloudSyncModal
        isOpen={cloudModalOpen}
        onClose={() => setCloudModalOpen(false)}
        user={authUser}
        lastSyncedAt={syncMeta.lastSyncedAt}
        isSyncing={cloudSyncing}
        onSyncNow={handleCloudSyncNow}
        onSignOut={handleCloudSignOut}
        onAuthSuccess={handleCloudAuthSuccess}
      />
    </div>
  );
};
export default App;
