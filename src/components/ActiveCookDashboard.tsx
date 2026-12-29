import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellPlus,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  Flame,
  PackageCheck,
  Plus,
  RefreshCw,
  Settings2,
  Share2,
  Thermometer,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  buildCookTimeline,
  buildGoogleCalendarUrl,
  copyTextWithFallback,
  downloadCookIcs,
  formatShareableTimelineText,
  shareOrCopyCookReminder,
} from '../reminders';
import {
  CUT_PROFILES,
  SEAR_METHOD_LABELS,
  SEAR_METHOD_OPTIONS,
  getProbeQuickLabels,
  getRecommendedSearMinutes,
  isNonCollagenBeefCut,
  predictCook,
  resolveReverseSear,
  simulateWhatIfScenario,
  type WhatIfScenario,
} from '../thermodynamics';
import type {
  ActiveCook,
  ProbeTrackingMode,
  SearMethod,
  TelemetryLog,
  WrapStrategy,
} from '../types';
import { NumericInput } from './NumericInput';
import { TelemetryChart } from './TelemetryChart';

interface ActiveCookDashboardProps {
  cook: ActiveCook;
  cloudConnected: boolean;
  cloudSyncing: boolean;
  onOpenCloudSync: () => void;
  onLogTemp: (
    probeId: string,
    tempF: number,
    timestampMs: number,
    events?: { pitTempF?: number; wrapStrategy?: WrapStrategy }
  ) => void;
  onRemoveLog: (logId: string) => void;
  onAddProbe: () => void;
  onRenameProbe: (probeId: string, name: string) => void;
  onRemoveProbe: (probeId: string) => void;
  onSetTrackingMode: (mode: ProbeTrackingMode) => void;
  onLogPitTemp: (pitTempF: number, timestampMs: number) => void;
  onMarkWrapped: (strategy: WrapStrategy, timestampMs: number) => void;
  onClearWrap: () => void;
  onUpdateRestMinutes: (restMinutes: number) => void;
  onUpdateActiveConfig: (patch: {
    weightLb?: number;
    targetPullTempF?: number;
    restMinutes?: number;
    startedAt?: number;
    reverseSear?: boolean;
    searMethod?: SearMethod;
    searMinutes?: number;
  }) => void;
  onFinishCook: (notes: string) => void;
  onCancelCook: () => void;
}

const PROBE_COLORS = ['#FFFFFF', '#38BDF8', '#FBBF24', '#C084FC'];

function formatNowHHMM(ms: number = Date.now()): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function hhmmToTimestamp(hhmm: string, anchorMs: number): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return Date.now();
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const now = new Date();
  const candidate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hours,
    minutes,
    0,
    0
  ).getTime();

  // If user entered a late-night time from yesterday on an overnight cook
  if (candidate - now.getTime() > 6 * 3_600_000 && anchorMs < now.getTime()) {
    return candidate - 24 * 3_600_000;
  }
  return candidate;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export const ActiveCookDashboard: React.FC<ActiveCookDashboardProps> = ({
  cook,
  cloudConnected,
  cloudSyncing,
  onOpenCloudSync,
  onLogTemp,
  onRemoveLog,
  onAddProbe,
  onRenameProbe,
  onRemoveProbe,
  onSetTrackingMode,
  onLogPitTemp,
  onMarkWrapped,
  onClearWrap,
  onUpdateRestMinutes,
  onUpdateActiveConfig,
  onFinishCook,
  onCancelCook,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedProbeId, setSelectedProbeId] = useState<string>(
    cook.probes[0]?.id ?? 'probe-1'
  );
  const [tempDraft, setTempDraft] = useState<number>(() => cook.config.startingTempF || 40);
  const [timeInput, setTimeInput] = useState<string>(() => formatNowHHMM());
  const [timeManuallyEdited, setTimeManuallyEdited] = useState(false);

  const [pitModalOpen, setPitModalOpen] = useState(false);
  const [pitTempDraft, setPitTempDraft] = useState<number>(cook.config.pitTempF);
  const [pitTimeDraft, setPitTimeDraft] = useState<string>(() => formatNowHHMM());

  const [wrapModalOpen, setWrapModalOpen] = useState(false);

  const [restModalOpen, setRestModalOpen] = useState(false);
  const [restDraft, setRestDraft] = useState<number>(cook.config.restMinutes);

  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [confirmDiscardInManage, setConfirmDiscardInManage] = useState(false);
  const [startTimeDraft, setStartTimeDraft] = useState<string>(() => formatNowHHMM(cook.startedAt));

  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [confirmDiscardInFinish, setConfirmDiscardInFinish] = useState(false);
  const [finishNotes, setFinishNotes] = useState('');
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [copiedTimeline, setCopiedTimeline] = useState(false);
  const [calendarSheetOpen, setCalendarSheetOpen] = useState(false);

  // Local wall-clock manual phase override (Rest / Sear / Hold) persisted per cook ID
  type ManualPhaseKind = 'rest' | 'sear' | 'hold' | 'serve';
  interface ManualPhaseState {
    kind: ManualPhaseKind;
    enteredAt: number;
  }
  const phaseStorageKey = `smoker9000:phase:${cook.id}`;
  const [manualPhase, setManualPhase] = useState<ManualPhaseState | null>(() => {
    try {
      const raw = localStorage.getItem(phaseStorageKey);
      return raw ? (JSON.parse(raw) as ManualPhaseState) : null;
    } catch {
      return null;
    }
  });
  const setPersistedPhase = (next: ManualPhaseState | null) => {
    setManualPhase(next);
    try {
      if (next) {
        localStorage.setItem(phaseStorageKey, JSON.stringify(next));
      } else {
        localStorage.removeItem(phaseStorageKey);
      }
    } catch {
      // Ignore storage errors
    }
  };

  // Optional inline "Log Temp + Pit/Wrap Event" controls inside the logger
  const [eventBundleOpen, setEventBundleOpen] = useState(false);
  const [eventPitDraft, setEventPitDraft] = useState<number | null>(null);
  const [eventWrapDraft, setEventWrapDraft] = useState<WrapStrategy | null>(null);

  // Pure/read-only "What-If" ETA Solver state
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [whatIfId, setWhatIfId] = useState<string | null>(null);

  // Keep selectedProbeId valid if a probe was removed
  useEffect(() => {
    if (!cook.probes.some((p) => p.id === selectedProbeId)) {
      setSelectedProbeId(cook.probes[0]?.id ?? 'probe-1');
    }
  }, [cook.probes, selectedProbeId]);

  // Seed temp input with latest reading for the active probe (or startingTempF if no logs yet)
  useEffect(() => {
    const latestForProbe = [...cook.logs]
      .filter((l) => l.probeId === selectedProbeId)
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    setTempDraft(latestForProbe ? latestForProbe.tempF : cook.config.startingTempF || 40);
  }, [selectedProbeId, cook.logs, cook.config.startingTempF]);

  // Wall-clock 1-second ticker so timers snap cleanly after phone lock/unlock
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (!timeManuallyEdited) {
        setTimeInput(formatNowHHMM(t));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [timeManuallyEdited]);

  const prediction = useMemo(() => predictCook(cook, nowMs), [cook, nowMs]);
  const cutProfile = CUT_PROFILES[cook.config.cut];
  const nonCollagenBeef = isNonCollagenBeefCut(cook.config.cut);
  const resolvedSear = useMemo(() => resolveReverseSear(cook.config), [cook.config]);

  // Seed temp input from last logged temp for selected probe, or predicted current temp if no logs yet
  useEffect(() => {
    const latestForProbe = [...cook.logs]
      .filter((l) => l.probeId === selectedProbeId)
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    setTempDraft(
      latestForProbe ? latestForProbe.tempF : Math.round(prediction.currentTempF)
    );
    // Intentionally depend on log count (not ticking currentTempF) so typing isn't clobbered
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProbeId, cook.logs.length]);

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(tempDraft) || tempDraft < 25 || tempDraft > 260) return;
    const ts = hhmmToTimestamp(timeInput, cook.startedAt);
    const events =
      eventPitDraft !== null || eventWrapDraft !== null
        ? {
            ...(eventPitDraft !== null ? { pitTempF: eventPitDraft } : {}),
            ...(eventWrapDraft !== null ? { wrapStrategy: eventWrapDraft } : {}),
          }
        : undefined;
    onLogTemp(selectedProbeId, Math.round(tempDraft * 10) / 10, ts, events);
    setTimeManuallyEdited(false);
    setTimeInput(formatNowHHMM(Date.now()));
    if (events) {
      setEventPitDraft(null);
      setEventWrapDraft(null);
      setEventBundleOpen(false);
    }
  };

  // Cut-aware stage rail definition
  interface StageStep {
    id: string;
    label: string;
    etaMs: number;
  }
  const railSteps: StageStep[] = useMemo(() => {
    const restStartBase = manualPhase?.kind === 'rest' ? manualPhase.enteredAt : prediction.projectedPullAt;
    const restEndMs = restStartBase + Math.max(0, cook.config.restMinutes) * 60_000;
    if (cutProfile.isCollagenHeavy) {
      return [
        { id: 'smoke', label: 'Smoke', etaMs: prediction.barkEndAt },
        { id: 'stall', label: 'Stall/Wrap', etaMs: prediction.stallEndAt },
        { id: 'tender', label: 'Tender', etaMs: prediction.projectedPullAt },
        { id: 'hold', label: 'Hold', etaMs: restEndMs },
      ];
    }
    if (cook.config.category === 'poultry') {
      const crispEnabled = cook.config.wrapStrategy === 'bare';
      const steps: StageStep[] = [{ id: 'smoke', label: 'Smoke', etaMs: prediction.barkEndAt }];
      if (crispEnabled) {
        steps.push({
          id: 'crisp',
          label: 'Crisp',
          etaMs: Math.round(
            cook.startedAt + (prediction.projectedPullAt - cook.startedAt) * 0.72
          ),
        });
      }
      steps.push({ id: 'rest', label: 'Rest', etaMs: prediction.projectedPullAt });
      steps.push({ id: 'serve', label: 'Serve', etaMs: restEndMs });
      return steps;
    }
    // Non-collagen beef roasts/steaks: Smoke -> Rest -> Sear -> Serve (or omit Sear if disabled)
    const searStartMs =
      manualPhase?.kind === 'sear'
        ? manualPhase.enteredAt
        : prediction.projectedSearAt ?? restEndMs;
    const serveEtaMs = resolvedSear.enabled
      ? searStartMs + resolvedSear.searMinutes * 60_000
      : restEndMs;
    if (resolvedSear.enabled) {
      return [
        { id: 'smoke', label: 'Smoke', etaMs: prediction.projectedPullAt },
        { id: 'rest', label: 'Rest', etaMs: prediction.projectedSearAt ?? restEndMs },
        { id: 'sear', label: 'Sear', etaMs: serveEtaMs },
        { id: 'serve', label: 'Serve', etaMs: serveEtaMs },
      ];
    }
    return [
      { id: 'smoke', label: 'Smoke', etaMs: prediction.projectedPullAt },
      { id: 'rest', label: 'Rest', etaMs: restEndMs },
      { id: 'serve', label: 'Serve', etaMs: serveEtaMs },
    ];
  }, [
    cutProfile.isCollagenHeavy,
    cook.config.category,
    cook.config.wrapStrategy,
    cook.config.restMinutes,
    cook.startedAt,
    prediction.barkEndAt,
    prediction.stallEndAt,
    prediction.projectedPullAt,
    prediction.projectedSearAt,
    manualPhase,
    resolvedSear.enabled,
    resolvedSear.searMinutes,
  ]);

  const activeStageIdx = useMemo(() => {
    if (manualPhase) {
      const matchIdx = railSteps.findIndex((s) => s.id === manualPhase.kind);
      if (matchIdx >= 0) return matchIdx;
      return railSteps.length - 1;
    }
    if (cutProfile.isCollagenHeavy) {
      if (prediction.currentStage === 'bark') return 0;
      if (prediction.currentStage === 'stall') return 1;
      if (prediction.currentStage === 'push') return 2;
      return 3;
    }
    if (cook.config.category === 'poultry') {
      const hasCrisp = railSteps.some((s) => s.id === 'crisp');
      if (prediction.currentStage === 'rest') return railSteps.length - 2;
      if (hasCrisp && prediction.currentTempF >= cook.config.targetPullTempF * 0.78) return 1;
      return 0;
    }
    return prediction.currentStage === 'rest' ? 1 : 0;
  }, [manualPhase, railSteps, cutProfile.isCollagenHeavy, cook.config.category, cook.config.targetPullTempF, prediction.currentStage, prediction.currentTempF]);

  const currentRailStep = railSteps[Math.min(activeStageIdx, railSteps.length - 1)];
  const nextRailStep =
    activeStageIdx < railSteps.length - 1 ? railSteps[activeStageIdx + 1] : null;
  const nearPullTarget =
    prediction.currentTempF >= cook.config.targetPullTempF - 15 ||
    nowMs >= prediction.projectedPullAt;
  const pullTargetPhaseKind: ManualPhaseKind = cutProfile.isCollagenHeavy ? 'hold' : 'rest';
  const pullActionLabel = cutProfile.isCollagenHeavy ? 'START HOLD' : 'START REST';
  const probeQuickLabels = useMemo(
    () => getProbeQuickLabels(cook.config.category),
    [cook.config.category]
  );

  const handlePitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(pitTempDraft) || pitTempDraft < 140 || pitTempDraft > 550) return;
    const ts = hhmmToTimestamp(pitTimeDraft, cook.startedAt);
    onLogPitTemp(Math.round(pitTempDraft), ts);
    setPitModalOpen(false);
  };

  const handleShareReminder = async () => {
    const mode = await shareOrCopyCookReminder(cook, prediction);
    setReminderNotice(
      mode === 'shared'
        ? 'Reminder sheet opened.'
        : 'Pull & Serve schedule copied to clipboard.'
    );
    window.setTimeout(() => setReminderNotice(null), 3500);
  };

  const handleCopyTimeline = async () => {
    const timeline = buildCookTimeline(cook.config, prediction, {
      mode: 'start_now',
      targetTimeMs: cook.startedAt,
      nowMs,
    });
    const text = formatShareableTimelineText(cook.config, timeline, prediction);
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedTimeline(true);
      setReminderNotice('Timeline copied for text message.');
      window.setTimeout(() => {
        setCopiedTimeline(false);
        setReminderNotice(null);
      }, 2500);
    }
  };

  const latestLogs = [...cook.logs]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 6);

  const probeLatestTemp = (probeId: string): number | null => {
    const found = [...cook.logs]
      .filter((l) => l.probeId === probeId)
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    return found ? found.tempF : null;
  };

  const activeWrapLabel = cook.actualWrap
    ? `WRAPPED (${cook.actualWrap.strategy.toUpperCase()})`
    : cook.config.wrapStrategy === 'bare'
      ? 'BARE COOK'
      : `AUTO ${cook.config.wrapStrategy.toUpperCase()} @ ${cook.config.wrapTriggerTempF}°F`;

  return (
    <div style={{ padding: '14px 16px 26px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 2 }}>
            <span className="live-dot" />
            <span className="micro-label" style={{ color: '#34D399' }}>
              LIVE TELEMETRY
            </span>
            <span className="micro-label" style={{ color: '#6B7280' }}>
              &bull; {cook.config.weightLb} LB
            </span>
          </div>
          <h1
            className="font-display"
            style={{
              margin: 0,
              fontSize: 27,
              fontWeight: 800,
              letterSpacing: '0.03em',
              lineHeight: 1.05,
              textTransform: 'uppercase',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {cutProfile.label}
          </h1>
        </div>

        {/* Cook Settings/Cancel + Drive Sync + Forest Green Finish Cook Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              setStartTimeDraft(formatNowHHMM(cook.startedAt));
              setConfirmDiscardInManage(false);
              setManageModalOpen(true);
            }}
            aria-label="Manage or cancel active cook"
            className="btn-press"
            style={{
              width: 40,
              height: 44,
              borderRadius: 14,
              backgroundColor: '#1E1E1E',
              border: '1px solid #2E2E2E',
              color: '#D1D5DB',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Settings2 size={18} />
          </button>

          <button
            type="button"
            onClick={onOpenCloudSync}
            aria-label="Supabase cloud sync"
            className="btn-press"
            style={{
              width: 40,
              height: 44,
              borderRadius: 14,
              backgroundColor: '#1E1E1E',
              border: cloudConnected ? '1px solid #2A5B43' : '1px solid #2E2E2E',
              color: cloudConnected ? '#34D399' : '#9CA3AF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {cloudSyncing ? (
              <RefreshCw size={17} color="#FF5500" className="animate-spin" />
            ) : cloudConnected ? (
              <Cloud size={18} color="#34D399" />
            ) : (
              <CloudOff size={18} color="#9CA3AF" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setConfirmDiscardInFinish(false);
              setFinishModalOpen(true);
            }}
            aria-label="Finish or discard cook"
            className="btn-press"
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              backgroundColor: '#1B3B2B',
              border: '1px solid #2A5B43',
              color: '#34D399',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Check size={22} strokeWidth={2.8} />
          </button>
        </div>
      </header>

      {/* Card 1: Solid Blaze Orange Stage & Countdown */}
      <section
        style={{
          backgroundColor: '#FF5500',
          borderRadius: 20,
          padding: '18px 18px 16px',
          color: '#FFFFFF',
          boxShadow: '0 10px 28px rgba(255, 85, 0, 0.25)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 4,
          }}
        >
          <span className="micro-label" style={{ color: 'rgba(255,255,255,0.9)' }}>
            {prediction.nextStageLabel}
          </span>
          <span className="micro-label" style={{ color: 'rgba(255,255,255,0.85)' }}>
            NOW ~{Math.round(prediction.currentTempF)}°F
          </span>
        </div>

        <div
          className="font-display tabular-nums"
          style={{
            fontSize: 48,
            fontWeight: 800,
            lineHeight: 1,
            letterSpacing: '0.02em',
            margin: '6px 0 14px',
          }}
        >
          {formatCountdown(prediction.nextStageTargetAt, nowMs)}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div
            style={{
              backgroundColor: '#C24100',
              borderRadius: 999,
              padding: '6px 12px',
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: '0.06em',
            }}
          >
            👉 TARGET: {prediction.nextStageTargetTempF}°F
          </div>

          {!nonCollagenBeef ? (
            <button
              type="button"
              onClick={() => setWrapModalOpen(true)}
              className="btn-press"
              style={{
                backgroundColor: 'rgba(18, 18, 18, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.35)',
                color: '#FFFFFF',
                borderRadius: 999,
                padding: '6px 11px',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.05em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <PackageCheck size={13} />
              {cook.actualWrap ? `✓ ${activeWrapLabel}` : activeWrapLabel}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setStartTimeDraft(formatNowHHMM(cook.startedAt));
                setConfirmDiscardInManage(false);
                setManageModalOpen(true);
              }}
              className="btn-press"
              style={{
                backgroundColor: 'rgba(18, 18, 18, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.35)',
                color: '#FFFFFF',
                borderRadius: 999,
                padding: '6px 11px',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.05em',
              }}
            >
              {resolvedSear.enabled
                ? `${SEAR_METHOD_LABELS[resolvedSear.method].toUpperCase()} ${resolvedSear.searMinutes}M`
                : 'SEAR OFF'}
            </button>
          )}
        </div>
      </section>

      {/* Cut-Aware Non-Wrapping Stage Rail */}
      <section className="tactical-card" style={{ padding: '12px 12px 10px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            flexWrap: 'nowrap',
            overflowX: 'auto',
          }}
        >
          {railSteps.map((step, idx) => {
            const isCompleted = idx < activeStageIdx;
            const isActive = idx === activeStageIdx;
            return (
              <React.Fragment key={step.id}>
                <div
                  style={{
                    flex: '1 0 auto',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    padding: '6px 8px',
                    borderRadius: 999,
                    backgroundColor: isActive
                      ? '#FF5500'
                      : isCompleted
                        ? 'rgba(52, 211, 153, 0.14)'
                        : '#151515',
                    border: isActive
                      ? '1px solid #FF5500'
                      : isCompleted
                        ? '1px solid rgba(52, 211, 153, 0.4)'
                        : '1px solid #2A2A2A',
                    color: isActive ? '#FFFFFF' : isCompleted ? '#34D399' : '#9CA3AF',
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {isCompleted && <Check size={11} strokeWidth={3} />}
                  {step.label}
                </div>
                {idx < railSteps.length - 1 && (
                  <span style={{ color: '#4B5563', fontSize: 11, flexShrink: 0 }}>→</span>
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginTop: 9,
            paddingTop: 8,
            borderTop: '1px solid #262626',
          }}
        >
          <div className="tabular-nums" style={{ fontSize: 11, color: '#9CA3AF' }}>
            {manualPhase ? (
              manualPhase.kind === 'serve' ? (
                <strong style={{ color: '#34D399', textTransform: 'uppercase' }}>
                  READY TO SERVE
                </strong>
              ) : manualPhase.kind === 'sear' ? (
                <>
                  <strong style={{ color: '#FF5500', textTransform: 'uppercase' }}>SEAR</strong>{' '}
                  ELAPSED{' '}
                  <strong style={{ color: '#FFFFFF' }}>
                    {Math.floor(Math.max(0, nowMs - manualPhase.enteredAt) / 60_000)}m
                  </strong>{' '}
                  &bull; DONE{' '}
                  <strong style={{ color: '#34D399' }}>
                    {formatClock(manualPhase.enteredAt + resolvedSear.searMinutes * 60_000)}
                  </strong>
                </>
              ) : (
                <>
                  <strong style={{ color: '#34D399', textTransform: 'uppercase' }}>
                    {manualPhase.kind}
                  </strong>{' '}
                  ELAPSED{' '}
                  <strong style={{ color: '#FFFFFF' }}>
                    {Math.floor(Math.max(0, nowMs - manualPhase.enteredAt) / 60_000)}m
                  </strong>{' '}
                  &bull; {resolvedSear.enabled ? 'SEAR' : 'SERVE'}{' '}
                  <strong style={{ color: '#34D399' }}>
                    {formatClock(manualPhase.enteredAt + Math.max(0, cook.config.restMinutes) * 60_000)}
                  </strong>
                </>
              )
            ) : nextRailStep ? (
              <>
                NEXT:{' '}
                <strong style={{ color: '#FFFFFF' }}>{nextRailStep.label.toUpperCase()}</strong>{' '}
                &middot;{' '}
                <strong style={{ color: '#FF5500' }}>{formatClock(currentRailStep.etaMs)}</strong>
              </>
            ) : (
              <>
                DONE &middot;{' '}
                <strong style={{ color: '#34D399' }}>{formatClock(currentRailStep.etaMs)}</strong>
              </>
            )}
          </div>

          {!manualPhase ? (
            <button
              type="button"
              onClick={() => setPersistedPhase({ kind: pullTargetPhaseKind, enteredAt: Date.now() })}
              className="btn-press"
              style={{
                minHeight: 36,
                backgroundColor: nearPullTarget ? '#1B3B2B' : 'transparent',
                border: nearPullTarget ? '1px solid #34D399' : '1px solid #3A3A3A',
                borderRadius: 999,
                padding: '0 11px',
                color: nearPullTarget ? '#34D399' : '#9CA3AF',
                fontSize: 10,
                fontWeight: nearPullTarget ? 800 : 700,
                letterSpacing: '0.06em',
                whiteSpace: 'nowrap',
              }}
            >
              PULLED → {pullActionLabel}
            </button>
          ) : nonCollagenBeef && manualPhase.kind === 'rest' ? (
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              <button
                type="button"
                onClick={() =>
                  setPersistedPhase({
                    kind: resolvedSear.enabled ? 'sear' : 'serve',
                    enteredAt: Date.now(),
                  })
                }
                className="btn-press"
                style={{
                  minHeight: 36,
                  backgroundColor: resolvedSear.enabled ? '#FF5500' : '#1B3B2B',
                  border: resolvedSear.enabled ? '1px solid #FF5500' : '1px solid #34D399',
                  borderRadius: 999,
                  padding: '0 10px',
                  color: resolvedSear.enabled ? '#FFFFFF' : '#34D399',
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  whiteSpace: 'nowrap',
                }}
              >
                {resolvedSear.enabled ? 'START SEAR' : 'MARK SERVED'}
              </button>
              <button
                type="button"
                onClick={() => setPersistedPhase(null)}
                className="btn-press"
                style={{
                  minHeight: 36,
                  backgroundColor: '#262626',
                  border: '1px solid #3A3A3A',
                  borderRadius: 999,
                  padding: '0 8px',
                  color: '#D1D5DB',
                  fontSize: 10,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                }}
              >
                BACK
              </button>
            </div>
          ) : nonCollagenBeef && manualPhase.kind === 'sear' ? (
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setPersistedPhase({ kind: 'serve', enteredAt: Date.now() })}
                className="btn-press"
                style={{
                  minHeight: 36,
                  backgroundColor: '#1B3B2B',
                  border: '1px solid #34D399',
                  borderRadius: 999,
                  padding: '0 10px',
                  color: '#34D399',
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  whiteSpace: 'nowrap',
                }}
              >
                MARK SERVED
              </button>
              <button
                type="button"
                onClick={() => setPersistedPhase(null)}
                className="btn-press"
                style={{
                  minHeight: 36,
                  backgroundColor: '#262626',
                  border: '1px solid #3A3A3A',
                  borderRadius: 999,
                  padding: '0 8px',
                  color: '#D1D5DB',
                  fontSize: 10,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                }}
              >
                BACK
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPersistedPhase(null)}
              className="btn-press"
              style={{
                minHeight: 36,
                backgroundColor: '#262626',
                border: '1px solid #3A3A3A',
                borderRadius: 999,
                padding: '0 10px',
                color: '#D1D5DB',
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.05em',
                whiteSpace: 'nowrap',
              }}
            >
              BACK TO LIVE
            </button>
          )}
        </div>
      </section>

      {/* Card 2: Pull From Pit vs Projected Completion + Reminders */}
      <section className="tactical-card" style={{ padding: '14px 16px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 12,
            paddingBottom: 12,
            borderBottom: '1px solid #2A2A2A',
          }}
        >
          <div>
            <div className="micro-label" style={{ color: '#9CA3AF', marginBottom: 4 }}>
              PULL FROM PIT
            </div>
            <div className="font-display tabular-nums" style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.05 }}>
              {formatClock(prediction.projectedPullAt)}
            </div>
            <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 3 }}>
              At <strong style={{ color: '#FFFFFF' }}>{cook.config.targetPullTempF}°F</strong> &bull; +{prediction.carryoverEstimateF.toFixed(1)}°F carryover
            </div>
          </div>

          <div style={{ borderLeft: '1px solid #2A2A2A', paddingLeft: 12 }}>
            <div className="micro-label" style={{ color: '#34D399', marginBottom: 4 }}>
              PROJECTED COMPLETION
            </div>
            <div
              className="font-display tabular-nums"
              style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.05, color: '#34D399' }}
            >
              {formatClock(prediction.projectedCompletionAt)}
            </div>
            <button
              type="button"
              onClick={() => {
                setRestDraft(cook.config.restMinutes);
                setRestModalOpen(true);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                marginTop: 3,
                fontSize: 11,
                color: '#9CA3AF',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              After <strong style={{ color: '#FFFFFF', textDecoration: 'underline' }}>{cook.config.restMinutes}m rest</strong>
              {resolvedSear.enabled
                ? ` + ${resolvedSear.searMinutes}m ${SEAR_METHOD_LABELS[resolvedSear.method].toLowerCase()}`
                : ''}{' '}
              &bull; {resolvedSear.enabled ? 'Final' : 'Peak'} ~{Math.round(prediction.estimatedPeakTempF)}°F
            </button>
          </div>
        </div>

        {/* Slim 2-Button Utility Row (pulls chart above the fold) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            paddingTop: 10,
          }}
        >
          <button
            type="button"
            onClick={handleCopyTimeline}
            className="btn-press"
            style={{
              backgroundColor: copiedTimeline ? '#1B3B2B' : '#151515',
              border: copiedTimeline ? '1px solid #34D399' : '1px solid #2E2E2E',
              borderRadius: 10,
              minHeight: 44,
              padding: '0 10px',
              color: copiedTimeline ? '#34D399' : '#E5E7EB',
              fontSize: 11,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            {copiedTimeline ? <Check size={14} /> : <Copy size={14} color="#FF5500" />}
            {copiedTimeline ? 'COPIED' : 'COPY TIMELINE'}
          </button>

          <button
            type="button"
            onClick={() => setCalendarSheetOpen(true)}
            className="btn-press"
            style={{
              backgroundColor: '#151515',
              border: '1px solid #2E2E2E',
              borderRadius: 10,
              minHeight: 44,
              padding: '0 10px',
              color: '#E5E7EB',
              fontSize: 11,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Calendar size={14} color="#34D399" />
            CALENDAR / REMIND
          </button>
        </div>

        {reminderNotice && (
          <div style={{ marginTop: 8, fontSize: 11, color: '#34D399', textAlign: 'center', fontWeight: 600 }}>
            {reminderNotice}
          </div>
        )}
      </section>

      {/* Card 3: Multi-Probe Scroll Strip, Pit Temp Inline & Interactive Curve */}
      <section className="tactical-card" style={{ padding: '12px 14px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'nowrap',
            overflowX: 'auto',
            marginBottom: 8,
            paddingBottom: 2,
          }}
        >
          {cook.probes.map((probe, idx) => {
            const latest = probeLatestTemp(probe.id);
            const selected = selectedProbeId === probe.id;
            const badgeColor = probe.isPrimary ? '#FFFFFF' : PROBE_COLORS[idx % PROBE_COLORS.length];
            return (
              <button
                key={probe.id}
                type="button"
                onClick={() => setSelectedProbeId(probe.id)}
                style={{
                  flexShrink: 0,
                  backgroundColor: selected ? '#262626' : '#151515',
                  border: selected ? `1.5px solid ${badgeColor}` : '1px solid #2E2E2E',
                  borderRadius: 999,
                  padding: '5px 10px',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: badgeColor,
                  }}
                />
                {probe.name}
                {latest !== null && <span style={{ color: '#34D399' }}>{latest}°</span>}
              </button>
            );
          })}

          {cook.probes.length < 4 && (
            <button
              type="button"
              onClick={onAddProbe}
              style={{
                flexShrink: 0,
                backgroundColor: '#151515',
                border: '1px dashed #3A3A3A',
                borderRadius: 999,
                padding: '5px 9px',
                color: '#9CA3AF',
                fontSize: 11,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <Plus size={12} />
              PROBE
            </button>
          )}
        </div>

        {cook.probes.length > 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#151515',
              border: '1px solid #2A2A2A',
              borderRadius: 10,
              padding: '5px 8px',
              marginBottom: 10,
            }}
          >
            <span className="micro-label" style={{ color: '#9CA3AF', fontSize: 10 }}>
              ETA TRACKING SOURCE
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              {(['primary', 'coldest'] as ProbeTrackingMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSetTrackingMode(mode)}
                  style={{
                    backgroundColor: cook.trackingMode === mode ? '#FF5500' : 'transparent',
                    color: cook.trackingMode === mode ? '#FFFFFF' : '#9CA3AF',
                    border: 'none',
                    borderRadius: 7,
                    padding: '4px 9px',
                    fontSize: 10,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                  }}
                >
                  {mode === 'primary' ? cook.probes[0]?.name.toUpperCase() || 'PROBE 1' : 'COLDEST'}
                </button>
              ))}
            </div>
          </div>
        )}

        <TelemetryChart
          cook={cook}
          prediction={prediction}
          headerRight={
            <button
              type="button"
              onClick={() => {
                setPitTempDraft(prediction.currentPitTempF);
                setPitTimeDraft(formatNowHHMM());
                setPitModalOpen(true);
              }}
              className="btn-press"
              style={{
                backgroundColor: 'rgba(255, 85, 0, 0.14)',
                border: '1px solid #FF5500',
                borderRadius: 999,
                padding: '3px 9px',
                color: '#FF5500',
                fontSize: 10,
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                whiteSpace: 'nowrap',
              }}
            >
              <Thermometer size={11} />
              PIT {prediction.currentPitTempF}°F
            </button>
          }
        />
      </section>

      {/* Collapsible What-If ETA Solver (100% pure preview until Apply to Cook) */}
      {(() => {
        const atTarget = prediction.currentTempF >= cook.config.targetPullTempF;
        const isPoultry = cook.config.category === 'poultry';
        const scenarios: Array<{
          id: string;
          scenario: WhatIfScenario;
          disabled: boolean;
        }> = [
          {
            id: 'pit_25',
            scenario: { kind: 'pit_delta', deltaF: 25, label: '+25°F Pit' },
            disabled: atTarget || prediction.currentPitTempF >= 450,
          },
          {
            id: 'pit_50',
            scenario: { kind: 'pit_delta', deltaF: 50, label: '+50°F Pit' },
            disabled: atTarget || prediction.currentPitTempF >= 450,
          },
          ...(nonCollagenBeef
            ? []
            : [
                {
                  id: 'wrap_paper',
                  scenario: { kind: 'wrap' as const, strategy: 'paper' as const, label: 'Wrap Paper' },
                  disabled:
                    atTarget ||
                    isPoultry ||
                    cook.actualWrap?.strategy === 'paper' ||
                    cook.actualWrap?.strategy === 'foil',
                },
                {
                  id: 'wrap_foil',
                  scenario: { kind: 'wrap' as const, strategy: 'foil' as const, label: 'Wrap Foil' },
                  disabled: atTarget || isPoultry || cook.actualWrap?.strategy === 'foil',
                },
              ]),
        ];

        const activeEntry =
          scenarios.find((s) => s.id === whatIfId && !s.disabled) ??
          scenarios.find((s) => !s.disabled) ??
          null;
        const whatIfResult =
          whatIfOpen && activeEntry
            ? simulateWhatIfScenario(cook, activeEntry.scenario, nowMs, prediction)
            : null;
        const deltaMin = whatIfResult?.deltaPullMin ?? 0;
        const deltaLabel =
          Math.abs(deltaMin) < 1
            ? 'NO CHANGE'
            : deltaMin < 0
              ? `${deltaMin} MIN`
              : `+${deltaMin} MIN`;

        return (
          <section className="tactical-card" style={{ padding: '10px 14px' }}>
            <button
              type="button"
              onClick={() => setWhatIfOpen((v) => !v)}
              className="btn-press"
              style={{
                width: '100%',
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'transparent',
                border: 'none',
                padding: 0,
                color: '#FFFFFF',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Zap size={16} color="#FF5500" />
                <span className="micro-label" style={{ color: '#FFFFFF', fontSize: 11 }}>
                  WHAT-IF ETA SOLVER
                </span>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#9CA3AF' }}>
                <span className="micro-label" style={{ fontSize: 10, color: '#FF5500' }}>
                  {whatIfOpen ? 'HIDE' : 'PREVIEW'}
                </span>
                {whatIfOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </span>
            </button>

            {whatIfOpen && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {scenarios.map(({ id, scenario, disabled }) => {
                    const selected = activeEntry?.id === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setWhatIfId(id)}
                        className="btn-press tabular-nums"
                        style={{
                          minHeight: 44,
                          borderRadius: 10,
                          border: selected
                            ? '1.5px solid #FF5500'
                            : '1px solid #2E2E2E',
                          backgroundColor: selected
                            ? 'rgba(255, 85, 0, 0.16)'
                            : '#151515',
                          color: disabled
                            ? '#52525B'
                            : selected
                              ? '#FF5500'
                              : '#E5E7EB',
                          fontSize: 12,
                          fontWeight: 800,
                          letterSpacing: '0.03em',
                          cursor: disabled ? 'not-allowed' : 'pointer',
                          opacity: disabled ? 0.5 : 1,
                        }}
                      >
                        {scenario.label}
                      </button>
                    );
                  })}
                </div>

                {whatIfResult ? (
                  <>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr auto 1fr',
                        gap: 8,
                        alignItems: 'center',
                        backgroundColor: '#151515',
                        border: '1px solid #2E2E2E',
                        borderRadius: 12,
                        padding: '10px 12px',
                      }}
                    >
                      <div>
                        <div className="micro-label" style={{ color: '#9CA3AF', fontSize: 9.5 }}>
                          CURRENT PULL
                        </div>
                        <div className="font-display tabular-nums" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.1 }}>
                          {formatClock(whatIfResult.baselinePullAt)}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 10.5, color: '#9CA3AF', marginTop: 2 }}>
                          Serve {formatClock(whatIfResult.baselineCompletionAt)}
                        </div>
                      </div>

                      <div
                        className="tabular-nums"
                        style={{
                          padding: '5px 8px',
                          borderRadius: 999,
                          backgroundColor:
                            deltaMin < 0
                              ? 'rgba(52, 211, 153, 0.14)'
                              : 'rgba(255, 85, 0, 0.14)',
                          border:
                            deltaMin < 0
                              ? '1px solid rgba(52, 211, 153, 0.45)'
                              : '1px solid rgba(255, 85, 0, 0.45)',
                          color: deltaMin < 0 ? '#34D399' : '#FF5500',
                          fontSize: 11,
                          fontWeight: 800,
                          textAlign: 'center',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {deltaLabel}
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div className="micro-label" style={{ color: '#FF5500', fontSize: 9.5 }}>
                          PROJECTED PULL
                        </div>
                        <div
                          className="font-display tabular-nums"
                          style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.1, color: '#FF5500' }}
                        >
                          {formatClock(whatIfResult.projectedPullAt)}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 10.5, color: '#D1D5DB', marginTop: 2 }}>
                          Serve {formatClock(whatIfResult.projectedCompletionAt)}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: 10.5, color: '#9CA3AF', textAlign: 'center' }}>
                      Read-only preview from now
                      {whatIfResult.targetPitTempF !== undefined
                        ? ` • Pit → ${whatIfResult.targetPitTempF}°F`
                        : whatIfResult.wrapStrategy
                          ? ` • Wrap → ${whatIfResult.wrapStrategy.toUpperCase()}`
                          : ''}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const ts = Date.now();
                        if (whatIfResult.targetPitTempF !== undefined) {
                          onLogPitTemp(whatIfResult.targetPitTempF, ts);
                        } else if (whatIfResult.wrapStrategy) {
                          onMarkWrapped(whatIfResult.wrapStrategy, ts);
                        }
                        setWhatIfId(null);
                        setWhatIfOpen(false);
                      }}
                      className="btn-press font-display"
                      style={{
                        width: '100%',
                        minHeight: 46,
                        backgroundColor: '#FF5500',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: 12,
                        fontSize: 17,
                        fontWeight: 800,
                        letterSpacing: '0.07em',
                        cursor: 'pointer',
                      }}
                    >
                      APPLY TO COOK
                    </button>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: '#9CA3AF', textAlign: 'center', padding: '6px 0' }}>
                    No additional pit or wrap scenarios available.
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* Manual Telemetry Logger Row */}
      <section className="tactical-card" style={{ padding: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          }}
        >
          <span className="micro-label" style={{ color: '#9CA3AF' }}>
            LOG PROBE TELEMETRY
          </span>
          <span className="micro-label" style={{ color: '#FF5500', fontSize: 10 }}>
            {cook.probes.find((p) => p.id === selectedProbeId)?.name ?? 'PROBE 1'}
          </span>
        </div>

        <form onSubmit={handleLogSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <NumericInput
            value={tempDraft}
            min={25}
            max={260}
            step={1}
            showSteppers
            stepperDeltas={[-5, -1, 1, 5]}
            suffix="°F"
            ariaLabel="Probe temperature in Fahrenheit"
            onChange={setTempDraft}
          />

          {/* 1-Tap Log Temp + Pit/Wrap Event Bundler */}
          <button
            type="button"
            onClick={() => setEventBundleOpen((v) => !v)}
            className="btn-press"
            style={{
              minHeight: 44,
              backgroundColor: eventBundleOpen || eventPitDraft !== null || eventWrapDraft !== null
                ? 'rgba(255, 85, 0, 0.14)'
                : '#151515',
              border: eventBundleOpen || eventPitDraft !== null || eventWrapDraft !== null
                ? '1px solid #FF5500'
                : '1px dashed #3A3A3A',
              borderRadius: 11,
              color: eventBundleOpen || eventPitDraft !== null || eventWrapDraft !== null
                ? '#FF5500'
                : '#9CA3AF',
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.06em',
              padding: '0 10px',
            }}
          >
            {eventPitDraft !== null || eventWrapDraft !== null
              ? `+ EVENT QUEUED: ${eventPitDraft !== null ? `PIT ${eventPitDraft}°` : ''}${eventPitDraft !== null && eventWrapDraft !== null ? ' • ' : ''}${eventWrapDraft !== null ? `WRAP ${eventWrapDraft.toUpperCase()}` : ''}`
              : nonCollagenBeef
                ? '+ LOG TEMP + PIT EVENT'
                : '+ LOG TEMP + PIT / WRAP EVENT'}
          </button>

          {eventBundleOpen && (
            <div
              style={{
                backgroundColor: '#151515',
                border: '1px solid #2A2A2A',
                borderRadius: 12,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div>
                <div className="micro-label" style={{ color: '#6B7280', fontSize: 10, marginBottom: 5 }}>
                  BUMP PIT TEMP (OPTIONAL)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
                  <button
                    type="button"
                    onClick={() => setEventPitDraft(null)}
                    style={{
                      minHeight: 40,
                      backgroundColor: eventPitDraft === null ? '#262626' : '#1B1B1B',
                      border: eventPitDraft === null ? '1px solid #9CA3AF' : '1px solid #2E2E2E',
                      borderRadius: 8,
                      color: '#D1D5DB',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    KEEP
                  </button>
                  {[225, 250, 275, 325].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setEventPitDraft(t)}
                      style={{
                        minHeight: 40,
                        backgroundColor: eventPitDraft === t ? 'rgba(255, 85, 0, 0.16)' : '#1B1B1B',
                        border: eventPitDraft === t ? '1px solid #FF5500' : '1px solid #2E2E2E',
                        borderRadius: 8,
                        color: eventPitDraft === t ? '#FF5500' : '#D1D5DB',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {t}°
                    </button>
                  ))}
                </div>
              </div>

              {!nonCollagenBeef && (
                <div>
                  <div className="micro-label" style={{ color: '#6B7280', fontSize: 10, marginBottom: 5 }}>
                    MARK WRAP (OPTIONAL)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                    <button
                      type="button"
                      onClick={() => setEventWrapDraft(null)}
                      style={{
                        minHeight: 40,
                        backgroundColor: eventWrapDraft === null ? '#262626' : '#1B1B1B',
                        border: eventWrapDraft === null ? '1px solid #9CA3AF' : '1px solid #2E2E2E',
                        borderRadius: 8,
                        color: '#D1D5DB',
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      KEEP
                    </button>
                    {(['bare', 'paper', 'foil'] as WrapStrategy[]).map((strat) => (
                      <button
                        key={strat}
                        type="button"
                        onClick={() => setEventWrapDraft(strat)}
                        style={{
                          minHeight: 40,
                          backgroundColor: eventWrapDraft === strat ? 'rgba(255, 85, 0, 0.16)' : '#1B1B1B',
                          border: eventWrapDraft === strat ? '1px solid #FF5500' : '1px solid #2E2E2E',
                          borderRadius: 8,
                          color: eventWrapDraft === strat ? '#FF5500' : '#D1D5DB',
                          fontSize: 10,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          cursor: 'pointer',
                        }}
                      >
                        {strat}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ flex: 1, position: 'relative' }}>
              <input
                type="time"
                aria-label="Reading timestamp (24-hour)"
                className="tactical-input"
                value={timeInput}
                onChange={(e) => {
                  setTimeManuallyEdited(true);
                  setTimeInput(e.target.value);
                }}
                style={{ minHeight: 44 }}
              />
            </div>

            {timeManuallyEdited && (
              <button
                type="button"
                onClick={() => {
                  setTimeManuallyEdited(false);
                  setTimeInput(formatNowHHMM(Date.now()));
                }}
                style={{
                  backgroundColor: '#262626',
                  border: '1px solid #3A3A3A',
                  borderRadius: 10,
                  padding: '0 12px',
                  height: 44,
                  color: '#D1D5DB',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                NOW
              </button>
            )}

            <button
              type="submit"
              className="btn-press font-display"
              style={{
                backgroundColor: '#FF5500',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: 12,
                padding: '0 24px',
                height: 44,
                fontSize: 18,
                fontWeight: 800,
                letterSpacing: '0.06em',
              }}
            >
              {eventPitDraft !== null || eventWrapDraft !== null ? 'LOG ALL' : 'LOG'}
            </button>
          </div>
        </form>

        {/* Recent Log Chips */}
        {latestLogs.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {latestLogs.map((log: TelemetryLog) => {
              const pName = cook.probes.find((p) => p.id === log.probeId)?.name ?? 'P1';
              return (
                <span
                  key={log.id}
                  className="tabular-nums"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#151515',
                    border: '1px solid #2A2A2A',
                    borderRadius: 8,
                    padding: '5px 9px',
                    fontSize: 11,
                    color: '#D1D5DB',
                  }}
                >
                  <span>
                    {cook.probes.length > 1 ? `${pName} ` : ''}
                    {formatClock(log.timestamp)} → <strong>{log.tempF}°F</strong>
                  </span>
                  <button
                    type="button"
                    aria-label="Remove reading"
                    onClick={() => onRemoveLog(log.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 2,
                      color: '#6B7280',
                      cursor: 'pointer',
                      display: 'inline-flex',
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* Calendar / Remind Action Sheet */}
      {calendarSheetOpen && (
        <ModalBackdrop onClose={() => setCalendarSheetOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="font-display" style={{ fontSize: 21, fontWeight: 800 }}>
                CALENDAR &amp; REMINDERS
              </span>
              <button
                type="button"
                onClick={() => setCalendarSheetOpen(false)}
                aria-label="Close calendar sheet"
                style={{
                  background: '#262626',
                  border: '1px solid #333',
                  borderRadius: 10,
                  width: 36,
                  height: 36,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#D1D5DB',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                downloadCookIcs(cook, prediction);
                setCalendarSheetOpen(false);
              }}
              className="btn-press"
              style={{
                width: '100%',
                minHeight: 48,
                backgroundColor: '#151515',
                border: '1px solid #2E2E2E',
                borderRadius: 12,
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Calendar size={16} color="#FF5500" />
              Download Apple .ICS Alert
            </button>
            <a
              href={buildGoogleCalendarUrl(cook, prediction, 'pull')}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setCalendarSheetOpen(false)}
              className="btn-press"
              style={{
                width: '100%',
                minHeight: 48,
                backgroundColor: '#151515',
                border: '1px solid #2E2E2E',
                borderRadius: 12,
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                textDecoration: 'none',
              }}
            >
              <BellPlus size={16} color="#34D399" />
              Add Pull Time to Google Calendar
            </a>
            <button
              type="button"
              onClick={() => {
                void handleShareReminder();
                setCalendarSheetOpen(false);
              }}
              className="btn-press"
              style={{
                width: '100%',
                minHeight: 48,
                backgroundColor: '#151515',
                border: '1px solid #2E2E2E',
                borderRadius: 12,
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Share2 size={16} color="#9CA3AF" />
              Share / Copy Reminder
            </button>
          </div>
        </ModalBackdrop>
      )}

      {/* Manage / Edit / Cancel Active Cook Modal */}
      {manageModalOpen && (
        <ModalBackdrop onClose={() => setManageModalOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '82dvh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="font-display" style={{ fontSize: 22, fontWeight: 800 }}>
                MANAGE ACTIVE COOK
              </span>
              <button
                type="button"
                onClick={() => setManageModalOpen(false)}
                style={{
                  background: '#262626',
                  border: '1px solid #333',
                  borderRadius: 10,
                  width: 34,
                  height: 34,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#D1D5DB',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Live Cook Parameter Edits */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                  WEIGHT (LB)
                </label>
                <NumericInput
                  value={cook.config.weightLb}
                  min={0.5}
                  max={40}
                  step={0.5}
                  suffix="LB"
                  ariaLabel="Edit cook weight"
                  onChange={(val) => onUpdateActiveConfig({ weightLb: val })}
                />
              </div>
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 4,
                    marginBottom: 4,
                  }}
                >
                  <label className="micro-label" style={{ color: '#9CA3AF' }}>
                    TARGET PULL (°F)
                  </label>
                  {nonCollagenBeef &&
                    cook.config.targetPullTempF !== prediction.recommendedPullTempF && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateActiveConfig({ targetPullTempF: prediction.recommendedPullTempF })
                        }
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          color: '#FF5500',
                          fontSize: 10,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        REC {prediction.recommendedPullTempF}°
                      </button>
                    )}
                </div>
                <NumericInput
                  value={cook.config.targetPullTempF}
                  min={105}
                  max={212}
                  integer
                  suffix="°F"
                  ariaLabel="Edit target pull temperature"
                  onChange={(val) => onUpdateActiveConfig({ targetPullTempF: val })}
                />
              </div>
              <div>
                <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                  REST HOLD (MIN)
                </label>
                <NumericInput
                  value={cook.config.restMinutes}
                  min={0}
                  max={360}
                  integer
                  suffix="M"
                  ariaLabel="Edit rest hold minutes"
                  onChange={(val) => onUpdateActiveConfig({ restMinutes: val })}
                />
              </div>
              <div>
                <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                  START TIME
                </label>
                <input
                  type="time"
                  className="tactical-input"
                  value={startTimeDraft}
                  onChange={(e) => {
                    setStartTimeDraft(e.target.value);
                    const nextStart = hhmmToTimestamp(e.target.value, cook.startedAt);
                    if (Number.isFinite(nextStart)) {
                      onUpdateActiveConfig({ startedAt: nextStart });
                    }
                  }}
                  style={{ minHeight: 42 }}
                />
              </div>
            </div>

            {/* Reverse Sear Controls (non-collagen beef) */}
            {nonCollagenBeef && (
              <div
                style={{
                  backgroundColor: '#131313',
                  border: '1px solid #2A2A2A',
                  borderRadius: 12,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="micro-label" style={{ color: '#9CA3AF' }}>
                  REVERSE SEAR
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateActiveConfig({
                      reverseSear: !resolvedSear.enabled,
                      searMinutes:
                        !resolvedSear.enabled && (cook.config.searMinutes ?? 0) <= 0
                          ? getRecommendedSearMinutes(cook.config.cut, resolvedSear.method)
                          : cook.config.searMinutes,
                    })
                  }
                  className="btn-press"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    backgroundColor: resolvedSear.enabled ? 'rgba(255, 85, 0, 0.14)' : '#1B1B1B',
                    border: resolvedSear.enabled ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                    borderRadius: 10,
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                  }}
                >
                  <span>REVERSE SEAR FINISH</span>
                  <span style={{ color: resolvedSear.enabled ? '#FF5500' : '#6B7280' }}>
                    {resolvedSear.enabled ? `ON • ${resolvedSear.searMinutes}M` : 'OFF'}
                  </span>
                </button>

                {resolvedSear.enabled && (
                  <>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: 6,
                      }}
                    >
                      {SEAR_METHOD_OPTIONS.map((opt) => {
                        const active = resolvedSear.method === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onUpdateActiveConfig({
                                reverseSear: true,
                                searMethod: opt.id,
                                searMinutes: getRecommendedSearMinutes(cook.config.cut, opt.id),
                              })
                            }
                            className="btn-press"
                            style={{
                              minHeight: 44,
                              backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#1B1B1B',
                              border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                              borderRadius: 10,
                              color: active ? '#FFFFFF' : '#9CA3AF',
                              fontSize: 10,
                              fontWeight: 800,
                              letterSpacing: '0.04em',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <label
                        className="micro-label"
                        style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 4 }}
                      >
                        SEAR DURATION (MIN)
                      </label>
                      <NumericInput
                        value={resolvedSear.searMinutes}
                        min={1}
                        max={30}
                        step={1}
                        integer
                        showSteppers
                        suffix="M"
                        ariaLabel="Edit reverse sear duration in minutes"
                        onChange={(val) =>
                          onUpdateActiveConfig({ reverseSear: true, searMinutes: val })
                        }
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Manage Probes */}
            <div
              style={{
                backgroundColor: '#131313',
                border: '1px solid #2A2A2A',
                borderRadius: 12,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div className="micro-label" style={{ color: '#9CA3AF' }}>
                PROBES
              </div>
              {cook.probes.map((probe) => (
                <div key={probe.id} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="text"
                      className="tactical-input"
                      value={probe.name}
                      maxLength={16}
                      onChange={(e) => onRenameProbe(probe.id, e.target.value)}
                      style={{ fontSize: 13, padding: '7px 10px', minHeight: 36 }}
                    />
                    {cook.probes.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${probe.name}`}
                        onClick={() => onRemoveProbe(probe.id)}
                        style={{
                          backgroundColor: '#262626',
                          border: '1px solid #333',
                          borderRadius: 9,
                          width: 36,
                          height: 36,
                          color: '#9CA3AF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {probeQuickLabels.map((qName) => (
                      <button
                        key={qName}
                        type="button"
                        onClick={() => onRenameProbe(probe.id, qName)}
                        style={{
                          backgroundColor: probe.name === qName ? 'rgba(255, 85, 0, 0.16)' : '#1C1C1C',
                          border: probe.name === qName ? '1px solid #FF5500' : '1px solid #2A2A2A',
                          borderRadius: 6,
                          padding: '2px 7px',
                          fontSize: 10,
                          fontWeight: 700,
                          color: probe.name === qName ? '#FF5500' : '#9CA3AF',
                          cursor: 'pointer',
                        }}
                      >
                        {qName}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Danger Zone: Cancel / Discard Cook */}
            <div
              style={{
                backgroundColor: 'rgba(127, 29, 29, 0.18)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: 12,
                padding: 12,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  marginBottom: 8,
                  color: '#FCA5A5',
                }}
              >
                <AlertTriangle size={15} />
                <span className="micro-label">CANCEL COOK</span>
              </div>

              {!confirmDiscardInManage ? (
                <button
                  type="button"
                  onClick={() => setConfirmDiscardInManage(true)}
                  className="btn-press"
                  style={{
                    width: '100%',
                    backgroundColor: '#7F1D1D',
                    border: '1px solid #EF4444',
                    color: '#FEE2E2',
                    borderRadius: 10,
                    padding: '10px 12px',
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                  }}
                >
                  CANCEL &amp; DISCARD COOK
                </button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12, color: '#FECACA' }}>
                    Discard this in-progress cook without saving to Cook Archive?
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setConfirmDiscardInManage(false)}
                      style={{
                        flex: 1,
                        backgroundColor: '#262626',
                        border: '1px solid #333',
                        color: '#D1D5DB',
                        borderRadius: 10,
                        padding: '9px',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      KEEP COOK
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManageModalOpen(false);
                        onCancelCook();
                      }}
                      style={{
                        flex: 1,
                        backgroundColor: '#DC2626',
                        border: 'none',
                        color: '#FFFFFF',
                        borderRadius: 10,
                        padding: '9px',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      CONFIRM DISCARD
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </ModalBackdrop>
      )}

      {/* Wrap Strategy Picker Modal */}
      {wrapModalOpen && (
        <ModalBackdrop onClose={() => setWrapModalOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <PackageCheck size={18} color="#FF5500" />
              <span className="font-display" style={{ fontSize: 21, fontWeight: 800 }}>
                WRAP STATUS
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#9CA3AF', lineHeight: 1.4 }}>
              Mark the meat wrapped right now to recalculate the evaporative stall, or revert to auto-wrap at {cook.config.wrapTriggerTempF}°F.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  onClearWrap();
                  setWrapModalOpen(false);
                }}
                style={{
                  backgroundColor: !cook.actualWrap ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                  border: !cook.actualWrap ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                  borderRadius: 12,
                  padding: '11px 8px',
                  color: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                AUTO ({cook.config.wrapStrategy.toUpperCase()})
              </button>
              {(['bare', 'paper', 'foil'] as WrapStrategy[]).map((strat) => {
                const active = cook.actualWrap?.strategy === strat;
                return (
                  <button
                    key={strat}
                    type="button"
                    onClick={() => {
                      onMarkWrapped(strat, Date.now());
                      setWrapModalOpen(false);
                    }}
                    style={{
                      backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                      border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                      borderRadius: 12,
                      padding: '11px 8px',
                      color: '#FFFFFF',
                      fontSize: 12,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      cursor: 'pointer',
                    }}
                  >
                    NOW: {strat}
                  </button>
                );
              })}
            </div>
          </div>
        </ModalBackdrop>
      )}

      {/* Pit Temp Change Modal */}
      {pitModalOpen && (
        <ModalBackdrop onClose={() => setPitModalOpen(false)}>
          <form onSubmit={handlePitSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Flame size={18} color="#FF5500" />
              <span className="font-display" style={{ fontSize: 21, fontWeight: 800 }}>
                UPDATE PIT TEMPERATURE
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#9CA3AF', lineHeight: 1.4 }}>
              Log a pellet controller setpoint change (e.g., bumping from 225°F to 275°F after wrapping). Thermodynamic prediction updates immediately.
            </p>
            <div>
              <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                NEW PIT TEMP (°F)
              </label>
              <NumericInput
                value={pitTempDraft}
                min={140}
                max={550}
                step={5}
                integer
                showSteppers
                suffix="°F"
                ariaLabel="New pit temperature"
                onChange={setPitTempDraft}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 7 }}>
                {[225, 250, 275, 325].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPitTempDraft(t)}
                    style={{
                      backgroundColor: pitTempDraft === t ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                      border: pitTempDraft === t ? '1px solid #FF5500' : '1px solid #2A2A2A',
                      color: pitTempDraft === t ? '#FF5500' : '#9CA3AF',
                      borderRadius: 8,
                      padding: '5px',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {t}°
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                TIME CHANGED
              </label>
              <input
                type="time"
                className="tactical-input"
                value={pitTimeDraft}
                onChange={(e) => setPitTimeDraft(e.target.value)}
                style={{ minHeight: 42 }}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setPitModalOpen(false)}
                style={{
                  flex: 1,
                  backgroundColor: '#262626',
                  border: '1px solid #333',
                  color: '#D1D5DB',
                  borderRadius: 12,
                  padding: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                CANCEL
              </button>
              <button
                type="submit"
                style={{
                  flex: 1,
                  backgroundColor: '#FF5500',
                  border: 'none',
                  color: '#FFFFFF',
                  borderRadius: 12,
                  padding: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                APPLY PIT TEMP
              </button>
            </div>
          </form>
        </ModalBackdrop>
      )}

      {/* Rest Time Adjust Modal */}
      {restModalOpen && (
        <ModalBackdrop onClose={() => setRestModalOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="font-display" style={{ fontSize: 21, fontWeight: 800 }}>
              ADJUST REST / HOLD TIME
            </div>
            <div>
              <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                REST DURATION (MINUTES)
              </label>
              <NumericInput
                value={restDraft}
                min={0}
                max={360}
                step={5}
                integer
                showSteppers
                suffix="M"
                ariaLabel="Rest duration in minutes"
                onChange={setRestDraft}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 8 }}>
                {[15, 30, 60, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRestDraft(m)}
                    style={{
                      backgroundColor: restDraft === m ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                      border: restDraft === m ? '1px solid #FF5500' : '1px solid #2A2A2A',
                      color: restDraft === m ? '#FF5500' : '#9CA3AF',
                      borderRadius: 8,
                      padding: '6px',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => setRestModalOpen(false)}
                style={{
                  flex: 1,
                  backgroundColor: '#262626',
                  border: '1px solid #333',
                  color: '#D1D5DB',
                  borderRadius: 12,
                  padding: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateRestMinutes(restDraft);
                  setRestModalOpen(false);
                }}
                style={{
                  flex: 1,
                  backgroundColor: '#FF5500',
                  border: 'none',
                  color: '#FFFFFF',
                  borderRadius: 12,
                  padding: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                SAVE REST
              </button>
            </div>
          </div>
        </ModalBackdrop>
      )}

      {/* Finish / Discard Cook Confirmation Modal */}
      {finishModalOpen && (
        <ModalBackdrop onClose={() => setFinishModalOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: '#1B3B2B',
                  color: '#34D399',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Check size={20} />
              </div>
              <div className="font-display" style={{ fontSize: 22, fontWeight: 800 }}>
                FINISH COOK?
              </div>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#D1D5DB', lineHeight: 1.45 }}>
              Archive this cook to your journal and clear the live dashboard, or discard it if you were just testing.
            </p>
            <div>
              <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 5 }}>
                OPTIONAL JOURNAL NOTES
              </label>
              <textarea
                rows={2}
                value={finishNotes}
                onChange={(e) => setFinishNotes(e.target.value)}
                placeholder="Probe tender, bark set well, wood pellets used..."
                style={{
                  width: '100%',
                  backgroundColor: '#131313',
                  border: '1px solid #2E2E2E',
                  borderRadius: 10,
                  padding: '8px 10px',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontFamily: 'inherit',
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setFinishModalOpen(false)}
                style={{
                  flex: 1,
                  backgroundColor: '#262626',
                  border: '1px solid #333',
                  color: '#D1D5DB',
                  borderRadius: 12,
                  padding: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                KEEP LIVE
              </button>
              <button
                type="button"
                onClick={() => {
                  onFinishCook(finishNotes);
                  setFinishModalOpen(false);
                }}
                style={{
                  flex: 1,
                  backgroundColor: '#1B3B2B',
                  border: '1px solid #34D399',
                  color: '#34D399',
                  borderRadius: 12,
                  padding: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ARCHIVE COOK
              </button>
            </div>

            <div style={{ borderTop: '1px solid #2A2A2A', paddingTop: 10, textAlign: 'center' }}>
              {!confirmDiscardInFinish ? (
                <button
                  type="button"
                  onClick={() => setConfirmDiscardInFinish(true)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#F87171',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: '4px 8px',
                  }}
                >
                  Cancel &amp; Discard Cook (Don&apos;t Archive)
                </button>
              ) : (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontSize: 12, color: '#FCA5A5' }}>Discard forever?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFinishModalOpen(false);
                      onCancelCook();
                    }}
                    style={{
                      backgroundColor: '#DC2626',
                      border: 'none',
                      borderRadius: 8,
                      padding: '6px 12px',
                      color: '#FFFFFF',
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    YES, DISCARD
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscardInFinish(false)}
                    style={{
                      backgroundColor: '#262626',
                      border: '1px solid #333',
                      borderRadius: 8,
                      padding: '6px 10px',
                      color: '#D1D5DB',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    NO
                  </button>
                </div>
              )}
            </div>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
};

const ModalBackdrop: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({
  onClose,
  children,
}) => (
  <div
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 70,
      backgroundColor: 'rgba(0, 0, 0, 0.78)',
      backdropFilter: 'blur(6px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 18,
    }}
  >
    <div
      className="tactical-card"
      style={{
        width: '100%',
        maxWidth: 380,
        padding: 18,
        backgroundColor: '#191919',
      }}
    >
      {children}
    </div>
  </div>
);
