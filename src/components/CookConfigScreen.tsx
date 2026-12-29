import React, { useMemo, useState } from 'react';
import {
  Beef,
  Bird,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Copy,
  Flame,
  Loader2,
  MapPin,
  PiggyBank,
  SlidersHorizontal,
} from 'lucide-react';
import {
  buildCookTimeline,
  copyTextWithFallback,
  formatShareableTimelineText,
  formatTimelineStamp,
  type TimelineMode,
} from '../reminders';
import {
  CUT_PROFILES,
  CUTS_BY_CATEGORY,
  SEAR_METHOD_OPTIONS,
  computeDonenessBreakdown,
  computeLocalBoilingPointF,
  computeRecommendedPullTempF,
  estimateCutThicknessIn,
  getAttributeOptionsForCut,
  getDefaultSearMethod,
  getDonenessTargetFinalF,
  getRecommendedSearMinutes,
  hasTreatmentAttribute,
  isNonCollagenBeefCut,
  previewConfigPrediction,
  resolveEffectiveSurfacePrep,
  resolveReverseSear,
} from '../thermodynamics';
import type {
  ArchivedCook,
  BeefDoneness,
  CookConfig,
  CutAttribute,
  EnvironmentConditions,
  MeatCategory,
  MeatCut,
  SearMethod,
  SmokerCalibration,
  SurfacePrep,
  WrapStrategy,
} from '../types';
import { formatRelativeSyncTime, syncLiveEnvironment } from '../weather';
import { CalibrationModal } from './CalibrationModal';
import { NumericInput } from './NumericInput';

interface CookConfigScreenProps {
  initialEnvironment: EnvironmentConditions;
  calibration: SmokerCalibration;
  archive: ArchivedCook[];
  onSaveCalibration: (cal: SmokerCalibration) => void;
  onDataImported: () => void;
  onBack: () => void;
  onStartCook: (config: CookConfig) => void;
}

function buildDefaultConfig(
  cut: MeatCut,
  env: EnvironmentConditions
): CookConfig {
  const profile = CUT_PROFILES[cut];
  const defaultAttr = getAttributeOptionsForCut(cut).options[0].value;
  const nonCollagenBeef = isNonCollagenBeefCut(cut);
  const doneness: BeefDoneness | undefined = nonCollagenBeef ? 'medium_rare' : undefined;
  const reverseSear = nonCollagenBeef ? (profile.defaultReverseSear ?? true) : undefined;
  const searMethod: SearMethod | undefined = nonCollagenBeef ? getDefaultSearMethod(cut) : undefined;
  const searMinutes =
    nonCollagenBeef && searMethod ? getRecommendedSearMinutes(cut, searMethod) : undefined;
  return {
    category: profile.category,
    cut,
    attribute: defaultAttr,
    wrapStrategy: profile.defaultWrap,
    weightLb: profile.defaultWeightLb,
    pitTempF: profile.defaultPitTempF,
    startingTempF: 38,
    startTempF: 38,
    surfacePrep: 'none',
    restMinutes: profile.defaultRestMinutes,
    wrapTriggerTempF: 165,
    environment: env,
    ...(nonCollagenBeef ? { doneness, reverseSear, searMethod, searMinutes } : {}),
    targetPullTempF: computeRecommendedPullTempF(cut, env.altitudeFt, {
      doneness,
      reverseSear,
      searMethod,
      searMinutes,
      pitTempF: profile.defaultPitTempF,
      weightLb: profile.defaultWeightLb,
      wrapStrategy: profile.defaultWrap,
    }),
  };
}

const DONENESS_OPTIONS: { id: BeefDoneness; label: string }[] = [
  { id: 'rare', label: 'RARE' },
  { id: 'medium_rare', label: 'MED-RARE' },
  { id: 'medium', label: 'MEDIUM' },
  { id: 'medium_well', label: 'MED-WELL' },
];

function computeConfigRecPull(cfg: CookConfig): number {
  const resolved = resolveReverseSear(cfg);
  return computeRecommendedPullTempF(cfg.cut, cfg.environment.altitudeFt, {
    doneness: cfg.doneness,
    reverseSear: resolved.enabled,
    searMethod: resolved.method,
    searMinutes: resolved.searMinutes,
    pitTempF: cfg.pitTempF,
    weightLb: cfg.weightLb,
    thicknessIn: cfg.thicknessIn,
    wrapStrategy: cfg.wrapStrategy,
  });
}

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function toLocalDateTimeInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseLocalDateTimeInput(value: string): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export const CookConfigScreen: React.FC<CookConfigScreenProps> = ({
  initialEnvironment,
  calibration,
  archive,
  onSaveCalibration,
  onDataImported,
  onBack,
  onStartCook,
}) => {
  const [config, setConfig] = useState<CookConfig>(() =>
    buildDefaultConfig('full_packer', initialEnvironment)
  );
  const [syncingEnv, setSyncingEnv] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncConfirmModal, setSyncConfirmModal] = useState<EnvironmentConditions | null>(null);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<TimelineMode>('start_now');
  const [preheatMinutes, setPreheatMinutes] = useState<number>(20);
  const [reverseSearMinutes, setReverseSearMinutes] = useState<number>(0);
  const [serveAtInput, setServeAtInput] = useState<string>(() => {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    if (d.getTime() < Date.now() + 3_600_000) d.setDate(d.getDate() + 1);
    return toLocalDateTimeInput(d.getTime());
  });
  const [copiedTimeline, setCopiedTimeline] = useState(false);

  const estimatedThicknessIn = useMemo(
    () => estimateCutThicknessIn(config.cut, config.weightLb),
    [config.cut, config.weightLb]
  );
  const activeThicknessIn = config.thicknessIn ?? estimatedThicknessIn;
  const activeStartTempF = config.startTempF ?? config.startingTempF;
  const showsTreatmentAttr = hasTreatmentAttribute(config.cut);
  const activeSurfacePrep: SurfacePrep = resolveEffectiveSurfacePrep(config);
  const activeArchetype = CUT_PROFILES[config.cut].archetype;
  const isCollagenCut = CUT_PROFILES[config.cut].isCollagenHeavy;
  const lastSyncLabel = useMemo(
    () => formatRelativeSyncTime(config.environment.syncedAt),
    [config.environment.syncedAt]
  );

  const nonCollagenBeef = isNonCollagenBeefCut(config.cut);
  const resolvedSear = useMemo(() => resolveReverseSear(config), [config]);
  const donenessBreakdown = useMemo(
    () => (nonCollagenBeef ? computeDonenessBreakdown(config) : null),
    [nonCollagenBeef, config]
  );

  const recommendedPullTempF = useMemo(() => computeConfigRecPull(config), [config]);

  const localBoilingPointF = useMemo(
    () => computeLocalBoilingPointF(config.environment.altitudeFt),
    [config.environment.altitudeFt]
  );

  const previewPrediction = useMemo(
    () => previewConfigPrediction(config, calibration),
    [config, calibration]
  );

  const handleCategoryChange = (category: MeatCategory) => {
    const nextCut = CUTS_BY_CATEGORY[category][0];
    const profile = CUT_PROFILES[nextCut];
    const nextAttrOpts = getAttributeOptionsForCut(nextCut).options;
    const defaultAttr = nextAttrOpts[0].value;
    const isRoastSteak = isNonCollagenBeefCut(nextCut);
    const doneness: BeefDoneness | undefined = isRoastSteak ? 'medium_rare' : undefined;
    const reverseSear = isRoastSteak ? (profile.defaultReverseSear ?? true) : undefined;
    const searMethod: SearMethod | undefined = isRoastSteak
      ? getDefaultSearMethod(nextCut)
      : undefined;
    const searMinutes =
      isRoastSteak && searMethod ? getRecommendedSearMinutes(nextCut, searMethod) : undefined;
    setConfig((prev) => ({
      ...prev,
      category,
      cut: nextCut,
      attribute: defaultAttr,
      surfacePrep: hasTreatmentAttribute(nextCut)
        ? resolveEffectiveSurfacePrep({ cut: nextCut, attribute: defaultAttr })
        : 'none',
      wrapStrategy: profile.defaultWrap,
      weightLb: profile.defaultWeightLb,
      pitTempF: profile.defaultPitTempF,
      restMinutes: profile.defaultRestMinutes,
      thicknessIn: undefined,
      doneness,
      reverseSear,
      searMethod,
      searMinutes,
      targetPullTempF: computeRecommendedPullTempF(nextCut, prev.environment.altitudeFt, {
        doneness,
        reverseSear,
        searMethod,
        searMinutes,
        pitTempF: profile.defaultPitTempF,
        weightLb: profile.defaultWeightLb,
        wrapStrategy: profile.defaultWrap,
      }),
    }));
  };

  const handleCutChange = (cut: MeatCut) => {
    const profile = CUT_PROFILES[cut];
    const nextAttrOpts = getAttributeOptionsForCut(cut).options;
    const isRoastSteak = isNonCollagenBeefCut(cut);
    setConfig((prev) => {
      const nextAttribute = nextAttrOpts.some((o) => o.value === prev.attribute)
        ? prev.attribute
        : nextAttrOpts[0].value;
      const doneness: BeefDoneness | undefined = isRoastSteak
        ? (prev.doneness ?? 'medium_rare')
        : undefined;
      const reverseSear = isRoastSteak ? (profile.defaultReverseSear ?? true) : undefined;
      const searMethod: SearMethod | undefined = isRoastSteak
        ? getDefaultSearMethod(cut)
        : undefined;
      const searMinutes =
        isRoastSteak && searMethod ? getRecommendedSearMinutes(cut, searMethod) : undefined;
      return {
        ...prev,
        cut,
        attribute: nextAttribute,
        surfacePrep: hasTreatmentAttribute(cut)
          ? resolveEffectiveSurfacePrep({ cut, attribute: nextAttribute })
          : prev.surfacePrep ?? 'none',
        wrapStrategy: profile.defaultWrap,
        weightLb: profile.defaultWeightLb,
        pitTempF: profile.defaultPitTempF,
        restMinutes: profile.defaultRestMinutes,
        thicknessIn: undefined,
        doneness,
        reverseSear,
        searMethod,
        searMinutes,
        targetPullTempF: computeRecommendedPullTempF(cut, prev.environment.altitudeFt, {
          doneness,
          reverseSear,
          searMethod,
          searMinutes,
          pitTempF: profile.defaultPitTempF,
          weightLb: profile.defaultWeightLb,
          wrapStrategy: profile.defaultWrap,
        }),
      };
    });
  };

  const updateWithAutoPull = (updater: (prev: CookConfig) => CookConfig, forcePull = false) => {
    setConfig((prev) => {
      const oldRec = computeConfigRecPull(prev);
      const next = updater(prev);
      const newRec = computeConfigRecPull(next);
      if (forcePull || (isNonCollagenBeefCut(next.cut) && prev.targetPullTempF === oldRec)) {
        return { ...next, targetPullTempF: newRec };
      }
      return next;
    });
  };

  const updateEnvironmentField = (field: keyof EnvironmentConditions, value: number) => {
    setConfig((prev) => {
      const nextEnv = { ...prev.environment, [field]: value };
      const oldRec = computeConfigRecPull(prev);
      const next = { ...prev, environment: nextEnv };
      const newRec = computeConfigRecPull(next);
      const shouldUpdateTarget = field === 'altitudeFt' && prev.targetPullTempF === oldRec;
      return {
        ...next,
        targetPullTempF: shouldUpdateTarget ? newRec : prev.targetPullTempF,
      };
    });
  };

  const handleSyncLive = async () => {
    setSyncingEnv(true);
    setSyncError(null);
    try {
      const synced = await syncLiveEnvironment();
      setConfig((prev) => {
        const oldRec = computeConfigRecPull(prev);
        const next = { ...prev, environment: synced };
        const newRec = computeConfigRecPull(next);
        return {
          ...next,
          targetPullTempF: prev.targetPullTempF === oldRec ? newRec : prev.targetPullTempF,
        };
      });
      setSyncConfirmModal(synced);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sync local telemetry.');
    } finally {
      setSyncingEnv(false);
    }
  };

  const attrGroup = getAttributeOptionsForCut(config.cut);
  const estHours = Math.max(0.1, (previewPrediction.projectedPullAt - Date.now()) / 3_600_000);
  const serveTargetMs = parseLocalDateTimeInput(serveAtInput) ?? undefined;
  const timeline = useMemo(
    () =>
      buildCookTimeline(config, previewPrediction, {
        mode: scheduleMode,
        targetTimeMs: scheduleMode === 'serve_at' ? serveTargetMs : undefined,
        nowMs: Date.now(),
        preheatMinutes,
        reverseSearMinutes: nonCollagenBeef ? undefined : reverseSearMinutes,
      }),
    [
      config,
      previewPrediction,
      scheduleMode,
      serveTargetMs,
      preheatMinutes,
      nonCollagenBeef,
      reverseSearMinutes,
    ]
  );

  const handleCopyTimeline = async () => {
    const text = formatShareableTimelineText(config, timeline, previewPrediction);
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedTimeline(true);
      window.setTimeout(() => setCopiedTimeline(false), 2200);
    }
  };

  return (
    <div style={{ padding: '14px 16px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 0 4px',
        }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to dashboard"
          className="btn-press"
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            backgroundColor: '#1E1E1E',
            border: '1px solid #2E2E2E',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ChevronLeft size={20} />
        </button>

        <h1
          className="font-display"
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: '0.06em',
          }}
        >
          COOK CONFIG
        </h1>

        <button
          type="button"
          onClick={() => setCalibrationOpen(true)}
          aria-label="Smoker presets and calibration"
          className="btn-press"
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            backgroundColor: '#1E1E1E',
            border: '1px solid #2E2E2E',
            color: '#FF5500',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <SlidersHorizontal size={18} />
        </button>
      </header>

      {/* Schedule Mode: Start Now / Serve At Reverse Scheduler */}
      <section className="tactical-card" style={{ padding: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
            gap: 8,
          }}
        >
          <span className="micro-label" style={{ color: '#9CA3AF', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock size={12} color="#FF5500" />
            SCHEDULE
          </span>
          <span className="micro-label tabular-nums" style={{ color: '#6B7280', fontSize: 10 }}>
            EST {estHours.toFixed(1)}H COOK
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 6,
            backgroundColor: '#131313',
            border: '1px solid #2A2A2A',
            borderRadius: 12,
            padding: 4,
          }}
        >
          {(
            [
              { id: 'start_now', label: 'START NOW' },
              { id: 'serve_at', label: 'SERVE AT' },
            ] as const
          ).map((opt) => {
            const active = scheduleMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  if (opt.id === 'serve_at' && !parseLocalDateTimeInput(serveAtInput)) {
                    setServeAtInput(toLocalDateTimeInput(previewPrediction.projectedCompletionAt));
                  }
                  setScheduleMode(opt.id);
                }}
                className="btn-press"
                style={{
                  backgroundColor: active ? '#FF5500' : 'transparent',
                  color: active ? '#FFFFFF' : '#9CA3AF',
                  border: 'none',
                  borderRadius: 9,
                  minHeight: 44,
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {scheduleMode === 'serve_at' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
            <div>
              <label
                className="micro-label"
                style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}
              >
                TARGET SERVE DATE &amp; TIME
              </label>
              <input
                type="datetime-local"
                className="tactical-input"
                value={serveAtInput}
                onChange={(e) => setServeAtInput(e.target.value)}
                style={{ minHeight: 44, fontSize: 16 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label
                  className="micro-label"
                  style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}
                >
                  PREHEAT (MIN)
                </label>
                <NumericInput
                  value={preheatMinutes}
                  min={0}
                  max={120}
                  step={5}
                  integer
                  suffix="M"
                  ariaLabel="Preheat buffer minutes"
                  onChange={setPreheatMinutes}
                />
              </div>
              <div>
                <label
                  className="micro-label"
                  style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}
                >
                  REVERSE SEAR (MIN)
                </label>
                <NumericInput
                  value={nonCollagenBeef ? resolvedSear.searMinutes : reverseSearMinutes}
                  min={0}
                  max={60}
                  step={1}
                  integer
                  suffix="M"
                  ariaLabel="Reverse sear minutes"
                  onChange={(val) => {
                    if (nonCollagenBeef) {
                      updateWithAutoPull(
                        (p) => ({
                          ...p,
                          reverseSear: val > 0,
                          searMinutes: val,
                        }),
                        true
                      );
                    } else {
                      setReverseSearMinutes(val);
                    }
                  }}
                />
              </div>
            </div>

            {timeline.pastWarning && (
              <div
                style={{
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  borderRadius: 10,
                  padding: '8px 10px',
                  fontSize: 12,
                  color: '#FCA5A5',
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                {timeline.pastWarning}
              </div>
            )}

            <div
              style={{
                backgroundColor: '#151515',
                border: '1px solid #2A2A2A',
                borderRadius: 12,
                padding: '6px 10px',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {timeline.milestones.map((m, idx) => (
                <div
                  key={`${m.kind}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '7px 0',
                    borderTop: idx === 0 ? 'none' : '1px solid #232323',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: m.kind === 'serve' ? '#34D399' : '#FFFFFF' }}>
                      {m.label}
                    </div>
                    <div style={{ fontSize: 11, color: '#9CA3AF' }}>{m.detail}</div>
                  </div>
                  <div
                    className="font-display tabular-nums"
                    style={{
                      fontSize: 17,
                      fontWeight: 700,
                      color:
                        m.kind === 'preheat' || m.kind === 'meat_on'
                          ? timeline.startsInPast
                            ? '#FCA5A5'
                            : '#FF5500'
                          : m.kind === 'serve'
                            ? '#34D399'
                            : '#E5E7EB',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatTimelineStamp(m.timestampMs, timeline.preheatMs)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleCopyTimeline}
          className="btn-press"
          style={{
            width: '100%',
            minHeight: 44,
            marginTop: 10,
            backgroundColor: copiedTimeline ? '#1B3B2B' : '#151515',
            border: copiedTimeline ? '1px solid #34D399' : '1px solid #2E2E2E',
            borderRadius: 12,
            color: copiedTimeline ? '#34D399' : '#E5E7EB',
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.06em',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          {copiedTimeline ? <Check size={15} /> : <Copy size={15} color="#FF5500" />}
          {copiedTimeline ? 'TIMELINE COPIED' : 'COPY TIMELINE FOR TEXT'}
        </button>
      </section>

      {/* 1. MEAT SELECTION */}
      <section className="tactical-card" style={{ padding: 14 }}>
        <div className="micro-label" style={{ color: '#9CA3AF', marginBottom: 10 }}>
          1. MEAT SELECTION
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {(
            [
              { id: 'beef', label: 'BEEF', Icon: Beef },
              { id: 'pork', label: 'PORK', Icon: PiggyBank },
              { id: 'poultry', label: 'POULTRY', Icon: Bird },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = config.category === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleCategoryChange(id)}
                className="btn-press"
                style={{
                  backgroundColor: active ? 'rgba(255, 85, 0, 0.14)' : '#151515',
                  border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                  borderRadius: 14,
                  padding: '12px 6px',
                  color: active ? '#FFFFFF' : '#9CA3AF',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Icon size={22} color={active ? '#FF5500' : '#6B7280'} />
                <span className="micro-label" style={{ fontSize: 11 }}>
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Dynamic Sub-Cut Pills (2-col grid for 9 beef cuts, flex row for 3) */}
        <div style={{ marginTop: 12 }}>
          <div className="micro-label" style={{ color: '#6B7280', fontSize: 10, marginBottom: 8 }}>
            2. CUT SELECTION
          </div>
          <div
            style={
              CUTS_BY_CATEGORY[config.category].length > 3
                ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 7 }
                : { display: 'flex', flexWrap: 'wrap', gap: 7 }
            }
          >
            {CUTS_BY_CATEGORY[config.category].map((cutId, idx, list) => {
              const active = config.cut === cutId;
              const isGrid = list.length > 3;
              const isOrphanLast = isGrid && list.length % 2 === 1 && idx === list.length - 1;
              return (
                <button
                  key={cutId}
                  type="button"
                  onClick={() => handleCutChange(cutId)}
                  className="btn-press"
                  style={{
                    flex: isGrid ? undefined : '1 1 auto',
                    gridColumn: isOrphanLast ? '1 / -1' : undefined,
                    minHeight: 44,
                    backgroundColor: active ? '#FF5500' : '#151515',
                    border: active ? '1px solid #FF5500' : '1px solid #2E2E2E',
                    color: active ? '#FFFFFF' : '#D1D5DB',
                    borderRadius: isGrid ? 12 : 999,
                    padding: isGrid ? '8px 8px' : '8px 11px',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    lineHeight: 1.2,
                    whiteSpace: isGrid ? 'normal' : 'nowrap',
                    textAlign: 'center',
                  }}
                >
                  {CUT_PROFILES[cutId].label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. DYNAMIC CUT ATTRIBUTE */}
      <section className="tactical-card" style={{ padding: 14 }}>
        <div className="micro-label" style={{ color: '#9CA3AF', marginBottom: 10 }}>
          3. {attrGroup.title}
        </div>
        <div
          style={
            attrGroup.options.length > 3
              ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 7 }
              : { display: 'flex', flexWrap: 'wrap', gap: 7 }
          }
        >
          {attrGroup.options.map((opt) => {
            const active = config.attribute === opt.value;
            const isGrid = attrGroup.options.length > 3;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  setConfig((p) => {
                    const nextAttr = opt.value as CutAttribute;
                    return {
                      ...p,
                      attribute: nextAttr,
                      ...(hasTreatmentAttribute(p.cut)
                        ? { surfacePrep: resolveEffectiveSurfacePrep({ cut: p.cut, attribute: nextAttr }) }
                        : {}),
                    };
                  })
                }
                className="btn-press"
                style={{
                  flex: isGrid ? undefined : '1 1 auto',
                  minHeight: 44,
                  backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                  border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                  color: active ? '#FFFFFF' : '#9CA3AF',
                  borderRadius: 12,
                  padding: '8px 8px',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  whiteSpace: isGrid ? 'normal' : 'nowrap',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. DONENESS & REVERSE SEAR (non-collagen beef) OR WRAP STRATEGY */}
      {nonCollagenBeef && donenessBreakdown ? (
        <section className="tactical-card" style={{ padding: 14 }}>
          <div className="micro-label" style={{ color: '#9CA3AF', marginBottom: 10 }}>
            4. DONENESS &amp; REVERSE SEAR
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
            {DONENESS_OPTIONS.map((opt) => {
              const active = (config.doneness ?? 'medium_rare') === opt.id;
              const finalTemp = getDonenessTargetFinalF(config.cut, opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    updateWithAutoPull((p) => ({ ...p, doneness: opt.id }), true)
                  }
                  className="btn-press"
                  style={{
                    minHeight: 48,
                    backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                    border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                    color: active ? '#FFFFFF' : '#9CA3AF',
                    borderRadius: 12,
                    padding: '6px 4px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                  }}
                >
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.04em' }}>
                    {opt.label}
                  </span>
                  <span
                    className="tabular-nums"
                    style={{ fontSize: 11, fontWeight: 700, color: active ? '#FF5500' : '#6B7280' }}
                  >
                    {finalTemp}°
                  </span>
                </button>
              );
            })}
          </div>

          <div
            className="tabular-nums"
            style={{
              marginTop: 10,
              backgroundColor: '#151515',
              border: '1px solid #2A2A2A',
              borderRadius: 12,
              padding: '9px 10px',
              display: 'grid',
              gridTemplateColumns: donenessBreakdown.reverseSearEnabled
                ? 'repeat(4, minmax(0, 1fr))'
                : 'repeat(3, minmax(0, 1fr))',
              gap: 6,
              textAlign: 'center',
            }}
          >
            <div>
              <div className="micro-label" style={{ fontSize: 9, color: '#6B7280' }}>
                PULL
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#FF5500' }}>
                {donenessBreakdown.recommendedPullTempF}°F
              </div>
            </div>
            <div>
              <div className="micro-label" style={{ fontSize: 9, color: '#6B7280' }}>
                CARRYOVER
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#E5E7EB' }}>
                +{donenessBreakdown.carryoverEstimateF.toFixed(1)}°
              </div>
            </div>
            {donenessBreakdown.reverseSearEnabled && (
              <div>
                <div className="micro-label" style={{ fontSize: 9, color: '#6B7280' }}>
                  SEAR PULSE
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#FBBF24' }}>
                  +{donenessBreakdown.searPulseF.toFixed(1)}°
                </div>
              </div>
            )}
            <div>
              <div className="micro-label" style={{ fontSize: 9, color: '#6B7280' }}>
                TARGET
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#34D399' }}>
                {donenessBreakdown.finalTargetF}°F
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
            <button
              type="button"
              onClick={() =>
                updateWithAutoPull(
                  (p) => ({
                    ...p,
                    reverseSear: !resolvedSear.enabled,
                    searMinutes:
                      !resolvedSear.enabled && (p.searMinutes ?? 0) <= 0
                        ? (CUT_PROFILES[p.cut].defaultSearMinutes ?? 5)
                        : p.searMinutes,
                  }),
                  true
                )
              }
              className="btn-press"
              style={{
                width: '100%',
                minHeight: 44,
                backgroundColor: resolvedSear.enabled ? 'rgba(255, 85, 0, 0.14)' : '#151515',
                border: resolvedSear.enabled ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                borderRadius: 12,
                padding: '8px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#FFFFFF',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: '0.06em',
              }}
            >
              <span>REVERSE SEAR FINISH</span>
              <span style={{ color: resolvedSear.enabled ? '#FF5500' : '#6B7280' }}>
                {resolvedSear.enabled ? `ON • ${resolvedSear.searMinutes}M` : 'OFF'}
              </span>
            </button>

            {resolvedSear.enabled && (
              <>
                <div>
                  <label
                    className="micro-label"
                    style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}
                  >
                    SEAR METHOD
                  </label>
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
                            updateWithAutoPull(
                              (p) => ({
                                ...p,
                                reverseSear: true,
                                searMethod: opt.id,
                                searMinutes: getRecommendedSearMinutes(p.cut, opt.id),
                              }),
                              true
                            )
                          }
                          className="btn-press"
                          style={{
                            minHeight: 44,
                            backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                            border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                            color: active ? '#FFFFFF' : '#9CA3AF',
                            borderRadius: 11,
                            padding: '6px 4px',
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
                </div>

                <div>
                  <label
                    className="micro-label"
                    style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}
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
                    ariaLabel="Reverse sear duration in minutes"
                    onChange={(val) =>
                      updateWithAutoPull((p) => ({ ...p, reverseSear: true, searMinutes: val }), true)
                    }
                  />
                </div>
              </>
            )}
          </div>
        </section>
      ) : isCollagenCut ? (
        <section className="tactical-card" style={{ padding: 14 }}>
          <div className="micro-label" style={{ color: '#9CA3AF', marginBottom: 10 }}>
            4. WRAP STRATEGY
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {(['bare', 'paper', 'foil'] as WrapStrategy[]).map((strategy) => {
              const active = config.wrapStrategy === strategy;
              return (
                <button
                  key={strategy}
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, wrapStrategy: strategy }))}
                  className="btn-press"
                  style={{
                    backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                    border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                    color: active ? '#FFFFFF' : '#9CA3AF',
                    borderRadius: 12,
                    padding: '11px 8px',
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                  }}
                >
                  {strategy}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 5. MASS & HEAT */}
      <section className="tactical-card" style={{ padding: 14 }}>
        <div className="micro-label" style={{ color: '#9CA3AF', marginBottom: 10 }}>
          5. MASS & HEAT
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              WEIGHT (LB)
            </label>
            <NumericInput
              value={config.weightLb}
              min={0.5}
              max={40}
              step={0.5}
              showSteppers
              suffix="LB"
              ariaLabel="Meat weight in pounds"
              onChange={(val) => updateWithAutoPull((p) => ({ ...p, weightLb: val }))}
            />
          </div>

          {config.cut === 'thick_steak' && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 5,
                }}
              >
                <label className="micro-label" style={{ color: '#6B7280', fontSize: 10 }}>
                  THICKNESS (IN)
                </label>
                {typeof config.thicknessIn === 'number' ? (
                  <button
                    type="button"
                    onClick={() => updateWithAutoPull((p) => ({ ...p, thicknessIn: undefined }))}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      color: '#FF5500',
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      cursor: 'pointer',
                    }}
                  >
                    AUTO ({estimatedThicknessIn.toFixed(1)}&quot;)
                  </button>
                ) : (
                  <span className="micro-label" style={{ color: '#6B7280', fontSize: 10 }}>
                    AUTO {estimatedThicknessIn.toFixed(1)}&quot;
                  </span>
                )}
              </div>
              <NumericInput
                value={activeThicknessIn}
                min={0.5}
                max={6}
                step={0.1}
                showSteppers
                suffix="IN"
                ariaLabel="Steak thickness in inches"
                onChange={(val) => updateWithAutoPull((p) => ({ ...p, thicknessIn: val }))}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 7 }}>
                {[1.5, 2.0, 2.5].map((inches) => {
                  const active = Math.abs(activeThicknessIn - inches) < 0.05;
                  return (
                    <button
                      key={inches}
                      type="button"
                      onClick={() => updateWithAutoPull((p) => ({ ...p, thicknessIn: inches }))}
                      className="btn-press tabular-nums"
                      style={{
                        minHeight: 44,
                        backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                        border: active ? '1px solid #FF5500' : '1px solid #2A2A2A',
                        color: active ? '#FF5500' : '#9CA3AF',
                        borderRadius: 10,
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      {inches.toFixed(1)}&quot;
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              PIT TEMP (°F)
            </label>
            <NumericInput
              value={config.pitTempF}
              min={150}
              max={500}
              step={5}
              integer
              showSteppers
              suffix="°F"
              ariaLabel="Pit temperature"
              onChange={(val) => updateWithAutoPull((p) => ({ ...p, pitTempF: val }))}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 7 }}>
              {[225, 250, 275, 325].map((presetPit) => {
                const active = config.pitTempF === presetPit;
                return (
                  <button
                    key={presetPit}
                    type="button"
                    onClick={() => updateWithAutoPull((p) => ({ ...p, pitTempF: presetPit }))}
                    className="btn-press"
                    style={{
                      backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                      border: active ? '1px solid #FF5500' : '1px solid #2A2A2A',
                      color: active ? '#FF5500' : '#9CA3AF',
                      borderRadius: 9,
                      padding: '6px 4px',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    {presetPit}°
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              REST HOLD (MIN)
            </label>
            <NumericInput
              value={config.restMinutes}
              min={0}
              max={360}
              step={5}
              integer
              suffix="M"
              ariaLabel="Rest hold minutes"
              onChange={(val) => setConfig((p) => ({ ...p, restMinutes: val }))}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 7 }}>
              {[15, 30, 60, 120].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, restMinutes: m }))}
                  className="btn-press"
                  style={{
                    backgroundColor: config.restMinutes === m ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                    border: config.restMinutes === m ? '1px solid #FF5500' : '1px solid #2A2A2A',
                    color: config.restMinutes === m ? '#FF5500' : '#9CA3AF',
                    borderRadius: 9,
                    padding: '6px 4px',
                    fontSize: 11,
                    fontWeight: 700,
                    minHeight: 36,
                    cursor: 'pointer',
                  }}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Advanced Cut Physics */}
      <section className="tactical-card" style={{ overflow: 'hidden' }}>
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          aria-expanded={advancedOpen}
          style={{
            width: '100%',
            minHeight: 48,
            background: 'transparent',
            border: 'none',
            padding: '12px 14px',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            cursor: 'pointer',
          }}
        >
          <span className="micro-label" style={{ color: '#9CA3AF' }}>
            ADVANCED CUT PHYSICS
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className="tabular-nums"
              style={{ fontSize: 11, fontWeight: 700, color: '#FF5500', letterSpacing: '0.04em' }}
            >
              {activeThicknessIn.toFixed(1)}&quot; &bull; {activeStartTempF}°F &bull;{' '}
              {activeSurfacePrep === 'dry_brine'
                ? 'DRY'
                : activeSurfacePrep === 'wet_brine'
                  ? 'WET'
                  : 'NONE'}
            </span>
            {advancedOpen ? (
              <ChevronUp size={16} color="#9CA3AF" />
            ) : (
              <ChevronDown size={16} color="#9CA3AF" />
            )}
          </div>
        </button>

        {advancedOpen && (
          <div
            style={{
              padding: '0 14px 14px',
              borderTop: '1px solid #2A2A2A',
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {config.cut !== 'thick_steak' && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 5,
                  }}
                >
                  <label className="micro-label" style={{ color: '#6B7280', fontSize: 10 }}>
                    THICKNESS (IN) &bull; {activeArchetype.toUpperCase()}
                  </label>
                  {typeof config.thicknessIn === 'number' ? (
                    <button
                      type="button"
                      onClick={() => updateWithAutoPull((p) => ({ ...p, thicknessIn: undefined }))}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        color: '#FF5500',
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        cursor: 'pointer',
                      }}
                    >
                      RESET AUTO ({estimatedThicknessIn.toFixed(1)}&quot;)
                    </button>
                  ) : (
                    <span className="micro-label" style={{ color: '#6B7280', fontSize: 10 }}>
                      AUTO {estimatedThicknessIn.toFixed(1)}&quot;
                    </span>
                  )}
                </div>
                <NumericInput
                  value={activeThicknessIn}
                  min={0.5}
                  max={10}
                  step={0.1}
                  showSteppers
                  suffix="IN"
                  ariaLabel="Cut thickness in inches"
                  onChange={(val) => updateWithAutoPull((p) => ({ ...p, thicknessIn: val }))}
                />
              </div>
            )}

            <div>
              <label
                className="micro-label"
                style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}
              >
                START TEMP (°F)
              </label>
              <NumericInput
                value={activeStartTempF}
                min={30}
                max={140}
                step={1}
                integer
                showSteppers
                suffix="°F"
                ariaLabel="Starting meat temperature"
                onChange={(val) =>
                  setConfig((p) => ({ ...p, startTempF: val, startingTempF: val }))
                }
              />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 6,
                  marginTop: 7,
                }}
              >
                {[
                  { val: 38, label: '38° FRIDGE' },
                  { val: 50, label: '50° RESTED' },
                  { val: 60, label: '60° WARM' },
                ].map((opt) => {
                  const active = activeStartTempF === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() =>
                        setConfig((p) => ({
                          ...p,
                          startTempF: opt.val,
                          startingTempF: opt.val,
                        }))
                      }
                      className="btn-press"
                      style={{
                        backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                        border: active ? '1px solid #FF5500' : '1px solid #2A2A2A',
                        color: active ? '#FF5500' : '#9CA3AF',
                        borderRadius: 9,
                        padding: '8px 4px',
                        minHeight: 40,
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {!showsTreatmentAttr && (
              <div>
                <label
                  className="micro-label"
                  style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}
                >
                  SURFACE PREP
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {(
                    [
                      { id: 'none', label: 'NONE' },
                      { id: 'dry_brine', label: 'DRY BRINE' },
                      { id: 'wet_brine', label: 'WET BRINE' },
                    ] as const
                  ).map((prep) => {
                    const active = activeSurfacePrep === prep.id;
                    return (
                      <button
                        key={prep.id}
                        type="button"
                        onClick={() => setConfig((p) => ({ ...p, surfacePrep: prep.id }))}
                        className="btn-press"
                        style={{
                          backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                          border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                          color: active ? '#FFFFFF' : '#9CA3AF',
                          borderRadius: 12,
                          minHeight: 44,
                          padding: '8px 4px',
                          fontSize: 11,
                          fontWeight: 800,
                          letterSpacing: '0.05em',
                        }}
                      >
                        {prep.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 6. ENVIRONMENT */}
      <section className="tactical-card" style={{ padding: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
            gap: 8,
          }}
        >
          <span className="micro-label" style={{ color: '#9CA3AF' }}>
            6. ENVIRONMENT
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {lastSyncLabel && (
              <span
                className="tabular-nums"
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  color: '#6B7280',
                  whiteSpace: 'nowrap',
                }}
              >
                {lastSyncLabel}
              </span>
            )}
            <button
              type="button"
              onClick={handleSyncLive}
              disabled={syncingEnv}
              className="btn-press"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                backgroundColor: 'rgba(255, 85, 0, 0.14)',
                border: '1px solid #FF5500',
                color: '#FF5500',
                borderRadius: 999,
                padding: '7px 13px',
                minHeight: 38,
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.08em',
                opacity: syncingEnv ? 0.6 : 1,
                whiteSpace: 'nowrap',
              }}
            >
              {syncingEnv ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <MapPin size={13} />
              )}
              {syncingEnv ? 'SYNCING...' : 'SYNC LIVE'}
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              HUMIDITY (%)
            </label>
            <NumericInput
              value={config.environment.humidityPct}
              min={1}
              max={100}
              integer
              suffix="%"
              ariaLabel="Relative humidity"
              onChange={(val) => updateEnvironmentField('humidityPct', val)}
            />
          </div>
          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              ALTITUDE (FT)
            </label>
            <NumericInput
              value={config.environment.altitudeFt}
              min={0}
              max={15000}
              integer
              suffix="FT"
              ariaLabel="Altitude in feet"
              onChange={(val) => updateEnvironmentField('altitudeFt', val)}
            />
          </div>
          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              WIND (MPH)
            </label>
            <NumericInput
              value={config.environment.windMph}
              min={0}
              max={60}
              step={0.5}
              ariaLabel="Wind speed"
              onChange={(val) => updateEnvironmentField('windMph', val)}
            />
          </div>
          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              AMBIENT (°F)
            </label>
            <NumericInput
              value={config.environment.ambientTempF}
              min={-30}
              max={125}
              integer
              allowNegative
              suffix="°F"
              ariaLabel="Ambient temperature"
              onChange={(val) => updateEnvironmentField('ambientTempF', val)}
            />
          </div>
        </div>

        {syncError && (
          <div style={{ marginTop: 8, fontSize: 12, color: '#FCA5A5' }}>{syncError}</div>
        )}
      </section>

      {/* 7. TARGET */}
      <section className="tactical-card" style={{ padding: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span className="micro-label" style={{ color: '#9CA3AF' }}>
            7. TARGET
          </span>

          <button
            type="button"
            onClick={() => setConfig((p) => ({ ...p, targetPullTempF: recommendedPullTempF }))}
            className="btn-press"
            style={{
              backgroundColor:
                config.targetPullTempF === recommendedPullTempF ? '#FF5500' : '#262626',
              border: '1px solid #FF5500',
              color: '#FFFFFF',
              borderRadius: 999,
              padding: '6px 12px',
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.06em',
            }}
          >
            USE REC: {recommendedPullTempF}°F
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
              TARGET PULL TEMP (°F)
            </label>
            <NumericInput
              value={config.targetPullTempF}
              min={105}
              max={212}
              step={1}
              integer
              showSteppers
              suffix="°F"
              ariaLabel="Target pull temperature"
              onChange={(val) => setConfig((p) => ({ ...p, targetPullTempF: val }))}
            />
          </div>

          <div
            style={{
              backgroundColor: '#151515',
              border: '1px solid #2A2A2A',
              borderRadius: 12,
              padding: '9px 11px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div className="micro-label" style={{ color: '#6B7280', fontSize: 10 }}>
              BOIL {localBoilingPointF.toFixed(1)}°F &bull; AIR {previewPrediction.airDensityPct}%
            </div>
            {!nonCollagenBeef && previewPrediction.collagenTenderWindow && (
              <div
                className="micro-label"
                style={{ color: '#9CA3AF', fontSize: 10 }}
              >
                PROBE-TENDER WINDOW:{' '}
                <strong style={{ color: '#FFFFFF' }}>
                  {previewPrediction.collagenTenderWindow.checkStartF}°–
                  {previewPrediction.collagenTenderWindow.ceilingF}°F
                </strong>{' '}
                (PEAK ~{previewPrediction.collagenTenderWindow.peakTenderF}°F)
              </div>
            )}
          </div>
        </div>

        {!nonCollagenBeef && previewPrediction.boilingPointWarning && (
          <div
            style={{
              marginTop: 10,
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              borderRadius: 10,
              padding: '8px 10px',
              fontSize: 11,
              color: '#FCD34D',
              lineHeight: 1.4,
            }}
          >
            {previewPrediction.boilingPointWarning}
          </div>
        )}

        {config.environment.altitudeFt >= 3000 && CUT_PROFILES[config.cut].isCollagenHeavy && (
          <div style={{ marginTop: 8, fontSize: 11, color: '#9CA3AF', lineHeight: 1.4 }}>
            High-altitude tip: thinner air ({previewPrediction.airDensityPct}%) &amp; lower boiling point accelerate drying—wrap near{' '}
            <strong style={{ color: '#FFFFFF' }}>{Math.round(previewPrediction.estimatedStallTempF)}°F</strong> &amp; extend rest hold.
          </div>
        )}
      </section>

      {/* Sticky Bottom Summary + START COOK CTA */}
      <div
        style={{
          position: 'sticky',
          bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
          zIndex: 25,
          backgroundColor: 'rgba(18, 18, 18, 0.94)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          border: '1px solid #2E2E2E',
          borderRadius: 18,
          padding: 10,
          boxShadow: '0 -6px 24px rgba(0, 0, 0, 0.55)',
        }}
      >
        <div
          className="tabular-nums"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            color: '#9CA3AF',
            padding: '0 4px 8px',
          }}
        >
          <span>
            {scheduleMode === 'serve_at' ? 'START ' : 'EST '}
            <strong style={{ color: scheduleMode === 'serve_at' && timeline.startsInPast ? '#FCA5A5' : '#FFFFFF' }}>
              {scheduleMode === 'serve_at'
                ? formatTimelineStamp(timeline.meatOnMs, Date.now())
                : `${estHours.toFixed(1)}h`}
            </strong>{' '}
            &bull; PULL{' '}
            <strong style={{ color: '#FFFFFF' }}>{formatClock(timeline.pullMs)}</strong>
          </span>
          <span>
            SERVE <strong style={{ color: '#34D399' }}>{formatClock(timeline.serveMs)}</strong>
          </span>
        </div>
        <button
          type="button"
          onClick={() => onStartCook(config)}
          className="btn-press font-display"
          style={{
            width: '100%',
            backgroundColor: '#FF5500',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: 14,
            padding: '13px 16px',
            fontSize: 21,
            fontWeight: 800,
            letterSpacing: '0.07em',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            boxShadow: '0 6px 20px rgba(255, 85, 0, 0.3)',
          }}
        >
          <Flame size={19} fill="#FFFFFF" />
          START COOK
        </button>
      </div>

      {/* Sync Confirmation Modal */}
      {syncConfirmModal && (
        <div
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
              maxWidth: 360,
              padding: 20,
              backgroundColor: '#191919',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <CheckCircle2 size={22} color="#34D399" />
              <div className="font-display" style={{ fontSize: 22, fontWeight: 800 }}>
                ENVIRONMENT SYNCED
              </div>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#9CA3AF', lineHeight: 1.45 }}>
              Live local elevation and psychrometric weather conditions applied to thermodynamic predictions.
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                marginBottom: 16,
              }}
            >
              <SyncStat label="ALTITUDE" value={`${syncConfirmModal.altitudeFt} FT`} />
              <SyncStat label="HUMIDITY" value={`${syncConfirmModal.humidityPct}%`} />
              <SyncStat label="WIND" value={`${syncConfirmModal.windMph} MPH`} />
              <SyncStat label="AMBIENT" value={`${syncConfirmModal.ambientTempF}°F`} />
            </div>
            <div
              style={{
                backgroundColor: '#131313',
                border: '1px solid #2A2A2A',
                borderRadius: 10,
                padding: '8px 10px',
                fontSize: 12,
                marginBottom: 14,
                color: '#D1D5DB',
              }}
            >
              Local Boiling Point:{' '}
              <strong style={{ color: '#FF5500' }}>
                {computeLocalBoilingPointF(syncConfirmModal.altitudeFt).toFixed(1)}°F
              </strong>{' '}
              &bull; Rec Pull: <strong>{recommendedPullTempF}°F</strong>
            </div>
            <button
              type="button"
              onClick={() => setSyncConfirmModal(null)}
              className="btn-press font-display"
              style={{
                width: '100%',
                backgroundColor: '#FF5500',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: 12,
                padding: '11px 14px',
                fontSize: 17,
                fontWeight: 800,
                letterSpacing: '0.06em',
              }}
            >
              CONFIRM TELEMETRY
            </button>
          </div>
        </div>
      )}

      {/* Calibration & Presets Modal */}
      <CalibrationModal
        isOpen={calibrationOpen}
        onClose={() => setCalibrationOpen(false)}
        calibration={calibration}
        onSaveCalibration={onSaveCalibration}
        currentConfig={config}
        onLoadPreset={(presetConfig) =>
          setConfig({
            ...presetConfig,
            environment: config.environment,
          })
        }
        archive={archive}
        onDataImported={onDataImported}
      />
    </div>
  );
};

const SyncStat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div
    style={{
      backgroundColor: '#131313',
      border: '1px solid #2A2A2A',
      borderRadius: 12,
      padding: '8px 10px',
    }}
  >
    <div className="micro-label" style={{ color: '#6B7280', fontSize: 10 }}>
      {label}
    </div>
    <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
      {value}
    </div>
  </div>
);
