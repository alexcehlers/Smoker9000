import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellPlus,
  Calendar,
  Check,
  Cloud,
  CloudOff,
  Flame,
  PackageCheck,
  Plus,
  RefreshCw,
  Settings2,
  Share2,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildGoogleCalendarUrl,
  downloadCookIcs,
  shareOrCopyCookReminder,
} from '../reminders';
import { CUT_PROFILES, predictCook } from '../thermodynamics';
import type {
  ActiveCook,
  ArchivedCook,
  ProbeTrackingMode,
  TelemetryLog,
  WrapStrategy,
} from '../types';
import { CookArchive } from './CookArchive';
import { NumericInput } from './NumericInput';
import { TelemetryChart } from './TelemetryChart';

interface ActiveCookDashboardProps {
  cook: ActiveCook;
  archive: ArchivedCook[];
  cloudConnected: boolean;
  cloudSyncing: boolean;
  onOpenCloudSync: () => void;
  onLogTemp: (probeId: string, tempF: number, timestampMs: number) => void;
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
  }) => void;
  onFinishCook: (notes: string) => void;
  onCancelCook: () => void;
  onUpdateArchiveNotes: (id: string, notes: string) => void;
  onDeleteArchiveCook: (id: string) => void;
}

const PROBE_COLORS = ['#FFFFFF', '#38BDF8', '#FBBF24', '#C084FC'];
const PROBE_QUICK_NAMES = ['Flat', 'Point', 'Breast', 'Thigh'];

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
  archive,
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
  onUpdateArchiveNotes,
  onDeleteArchiveCook,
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

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(tempDraft) || tempDraft < 25 || tempDraft > 260) return;
    const ts = hhmmToTimestamp(timeInput, cook.startedAt);
    onLogTemp(selectedProbeId, Math.round(tempDraft * 10) / 10, ts);
    setTimeManuallyEdited(false);
    setTimeInput(formatNowHHMM(Date.now()));
  };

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
              After <strong style={{ color: '#FFFFFF', textDecoration: 'underline' }}>{cook.config.restMinutes}m rest</strong> &bull; Peak ~{Math.round(prediction.estimatedPeakTempF)}°F
            </button>
          </div>
        </div>

        {/* Reminders / Calendar Export Row */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            paddingTop: 12,
          }}
        >
          <button
            type="button"
            onClick={() => downloadCookIcs(cook, prediction)}
            className="btn-press"
            style={{
              backgroundColor: '#151515',
              border: '1px solid #2E2E2E',
              borderRadius: 10,
              padding: '9px 6px',
              color: '#E5E7EB',
              fontSize: 11,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
            }}
          >
            <Calendar size={13} color="#FF5500" />
            APPLE .ICS
          </button>

          <a
            href={buildGoogleCalendarUrl(cook, prediction, 'pull')}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press"
            style={{
              backgroundColor: '#151515',
              border: '1px solid #2E2E2E',
              borderRadius: 10,
              padding: '9px 6px',
              color: '#E5E7EB',
              fontSize: 11,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              textDecoration: 'none',
            }}
          >
            <BellPlus size={13} color="#34D399" />
            GOOGLE CAL
          </a>

          <button
            type="button"
            onClick={handleShareReminder}
            className="btn-press"
            style={{
              backgroundColor: '#151515',
              border: '1px solid #2E2E2E',
              borderRadius: 10,
              padding: '9px 6px',
              color: '#E5E7EB',
              fontSize: 11,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
            }}
          >
            <Share2 size={13} color="#9CA3AF" />
            REMINDER
          </button>
        </div>

        {reminderNotice && (
          <div style={{ marginTop: 8, fontSize: 11, color: '#34D399', textAlign: 'center', fontWeight: 600 }}>
            {reminderNotice}
          </div>
        )}
      </section>

      {/* Card 3: Multi-Probe Status, Pit Temp Control & Interactive Curve */}
      <section className="tactical-card" style={{ padding: '14px 14px 12px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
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
                }}
              >
                <Plus size={12} />
                PROBE
              </button>
            )}
          </div>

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
              padding: '5px 11px',
              color: '#FF5500',
              fontSize: 11,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Thermometer size={12} />
            PIT {prediction.currentPitTempF}°F
          </button>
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

        <TelemetryChart cook={cook} prediction={prediction} />
      </section>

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
            suffix="°F"
            ariaLabel="Probe temperature in Fahrenheit"
            onChange={setTempDraft}
          />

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
                style={{ minHeight: 42 }}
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
                  padding: '0 10px',
                  height: 42,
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
                padding: '0 22px',
                height: 42,
                fontSize: 18,
                fontWeight: 800,
                letterSpacing: '0.06em',
              }}
            >
              LOG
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

      {/* Recent Archive below the fold */}
      <CookArchive
        archive={archive}
        onUpdateNotes={onUpdateArchiveNotes}
        onDeleteCook={onDeleteArchiveCook}
      />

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
                <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                  TARGET PULL (°F)
                </label>
                <NumericInput
                  value={cook.config.targetPullTempF}
                  min={135}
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
                    {PROBE_QUICK_NAMES.map((qName) => (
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
