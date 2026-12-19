import React, { useMemo, useState } from 'react';
import {
  Beef,
  Bird,
  CheckCircle2,
  ChevronLeft,
  Flame,
  Loader2,
  MapPin,
  PiggyBank,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ATTRIBUTES_BY_CATEGORY,
  CUT_PROFILES,
  CUTS_BY_CATEGORY,
  computeLocalBoilingPointF,
  computeRecommendedPullTempF,
  previewConfigPrediction,
} from '../thermodynamics';
import type {
  ArchivedCook,
  CookConfig,
  CutAttribute,
  EnvironmentConditions,
  MeatCategory,
  MeatCut,
  SmokerCalibration,
  WrapStrategy,
} from '../types';
import { syncLiveEnvironment } from '../weather';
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
  const defaultAttr = ATTRIBUTES_BY_CATEGORY[profile.category].options[0].value;
  return {
    category: profile.category,
    cut,
    attribute: defaultAttr,
    wrapStrategy: profile.defaultWrap,
    weightLb: profile.defaultWeightLb,
    pitTempF: profile.defaultPitTempF,
    startingTempF: 40,
    restMinutes: profile.defaultRestMinutes,
    wrapTriggerTempF: 165,
    environment: env,
    targetPullTempF: computeRecommendedPullTempF(cut, env.altitudeFt),
  };
}

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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

  const recommendedPullTempF = useMemo(
    () => computeRecommendedPullTempF(config.cut, config.environment.altitudeFt),
    [config.cut, config.environment.altitudeFt]
  );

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
    const defaultAttr = ATTRIBUTES_BY_CATEGORY[category].options[0].value;
    setConfig((prev) => ({
      ...prev,
      category,
      cut: nextCut,
      attribute: defaultAttr,
      wrapStrategy: profile.defaultWrap,
      weightLb: profile.defaultWeightLb,
      pitTempF: profile.defaultPitTempF,
      restMinutes: profile.defaultRestMinutes,
      targetPullTempF: computeRecommendedPullTempF(nextCut, prev.environment.altitudeFt),
    }));
  };

  const handleCutChange = (cut: MeatCut) => {
    const profile = CUT_PROFILES[cut];
    setConfig((prev) => ({
      ...prev,
      cut,
      wrapStrategy: profile.defaultWrap,
      weightLb: profile.defaultWeightLb,
      pitTempF: profile.defaultPitTempF,
      restMinutes: profile.defaultRestMinutes,
      targetPullTempF: computeRecommendedPullTempF(cut, prev.environment.altitudeFt),
    }));
  };

  const updateEnvironmentField = (field: keyof EnvironmentConditions, value: number) => {
    setConfig((prev) => {
      const nextEnv = { ...prev.environment, [field]: value };
      const oldRec = computeRecommendedPullTempF(prev.cut, prev.environment.altitudeFt);
      const newRec = computeRecommendedPullTempF(prev.cut, nextEnv.altitudeFt);
      const shouldUpdateTarget = field === 'altitudeFt' && prev.targetPullTempF === oldRec;
      return {
        ...prev,
        environment: nextEnv,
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
        const oldRec = computeRecommendedPullTempF(prev.cut, prev.environment.altitudeFt);
        const newRec = computeRecommendedPullTempF(prev.cut, synced.altitudeFt);
        return {
          ...prev,
          environment: synced,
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

  const attrGroup = ATTRIBUTES_BY_CATEGORY[config.category];
  const estHours = Math.max(0.1, (previewPrediction.projectedPullAt - Date.now()) / 3_600_000);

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

        {/* Dynamic Sub-Cut Pills */}
        <div style={{ marginTop: 12 }}>
          <div className="micro-label" style={{ color: '#6B7280', fontSize: 10, marginBottom: 8 }}>
            2. CUT SELECTION
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {CUTS_BY_CATEGORY[config.category].map((cutId) => {
              const active = config.cut === cutId;
              return (
                <button
                  key={cutId}
                  type="button"
                  onClick={() => handleCutChange(cutId)}
                  className="btn-press"
                  style={{
                    flex: '1 1 auto',
                    backgroundColor: active ? '#FF5500' : '#151515',
                    border: active ? '1px solid #FF5500' : '1px solid #2E2E2E',
                    color: active ? '#FFFFFF' : '#D1D5DB',
                    borderRadius: 999,
                    padding: '8px 11px',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    whiteSpace: 'nowrap',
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
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {attrGroup.options.map((opt) => {
            const active = config.attribute === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setConfig((p) => ({ ...p, attribute: opt.value as CutAttribute }))}
                className="btn-press"
                style={{
                  flex: '1 1 auto',
                  backgroundColor: active ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                  border: active ? '1.5px solid #FF5500' : '1px solid #2E2E2E',
                  color: active ? '#FFFFFF' : '#9CA3AF',
                  borderRadius: 12,
                  padding: '10px 10px',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  whiteSpace: 'nowrap',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. WRAP STRATEGY */}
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
              onChange={(val) => setConfig((p) => ({ ...p, weightLb: val }))}
            />
          </div>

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
              onChange={(val) => setConfig((p) => ({ ...p, pitTempF: val }))}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 7 }}>
              {[225, 250, 275, 325].map((presetPit) => {
                const active = config.pitTempF === presetPit;
                return (
                  <button
                    key={presetPit}
                    type="button"
                    onClick={() => setConfig((p) => ({ ...p, pitTempF: presetPit }))}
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: 10 }}>
            <div>
              <label className="micro-label" style={{ color: '#6B7280', fontSize: 10, display: 'block', marginBottom: 5 }}>
                START TEMP (°F)
              </label>
              <NumericInput
                value={config.startingTempF}
                min={30}
                max={140}
                integer
                suffix="°F"
                ariaLabel="Starting meat temperature"
                onChange={(val) => setConfig((p) => ({ ...p, startingTempF: val }))}
              />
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
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginTop: 6 }}>
                {[15, 30, 60, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setConfig((p) => ({ ...p, restMinutes: m }))}
                    style={{
                      backgroundColor: config.restMinutes === m ? 'rgba(255, 85, 0, 0.16)' : '#151515',
                      border: config.restMinutes === m ? '1px solid #FF5500' : '1px solid #2A2A2A',
                      color: config.restMinutes === m ? '#FF5500' : '#9CA3AF',
                      borderRadius: 7,
                      padding: '4px 2px',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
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
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.08em',
              opacity: syncingEnv ? 0.6 : 1,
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
              min={135}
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
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <div className="micro-label" style={{ color: '#6B7280', fontSize: 10 }}>
              BOIL {localBoilingPointF.toFixed(1)}°F &bull; AIR {previewPrediction.airDensityPct}%
            </div>
            <div className="tabular-nums" style={{ fontSize: 12, fontWeight: 700 }}>
              EST {estHours.toFixed(1)}H &bull; PULL {formatClock(previewPrediction.projectedPullAt)} &bull; SERVE{' '}
              <span style={{ color: '#34D399' }}>
                {formatClock(previewPrediction.projectedCompletionAt)}
              </span>
            </div>
          </div>
        </div>

        {previewPrediction.boilingPointWarning && (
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
          bottom: 'calc(66px + env(safe-area-inset-bottom, 0px))',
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
            EST <strong style={{ color: '#FFFFFF' }}>{estHours.toFixed(1)}h</strong> &bull; PULL{' '}
            <strong style={{ color: '#FFFFFF' }}>{formatClock(previewPrediction.projectedPullAt)}</strong>
          </span>
          <span>
            SERVE <strong style={{ color: '#34D399' }}>{formatClock(previewPrediction.projectedCompletionAt)}</strong>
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
