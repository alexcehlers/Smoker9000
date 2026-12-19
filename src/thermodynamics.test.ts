import { describe, expect, it } from 'vitest';
import { DEFAULT_CALIBRATION } from './storage';
import {
  computeBarometricPressureRatio,
  computeLocalBoilingPointF,
  computeRecommendedPullTempF,
  predictCook,
  previewConfigPrediction,
} from './thermodynamics';
import type { ActiveCook, CookConfig } from './types';

function makeBaseConfig(overrides: Partial<CookConfig> = {}): CookConfig {
  return {
    category: 'beef',
    cut: 'full_packer',
    attribute: 'prime',
    wrapStrategy: 'paper',
    weightLb: 14,
    pitTempF: 225,
    startingTempF: 40,
    restMinutes: 120,
    wrapTriggerTempF: 165,
    environment: {
      altitudeFt: 0,
      humidityPct: 50,
      windMph: 5,
      ambientTempF: 70,
    },
    targetPullTempF: 203,
    ...overrides,
  };
}

describe('thermodynamics engine', () => {
  it('computes altitude boiling point and scales collagen-heavy recommended pull temp', () => {
    expect(computeLocalBoilingPointF(0)).toBeCloseTo(212, 2);
    expect(computeLocalBoilingPointF(5200)).toBeCloseTo(202.432, 2);

    expect(computeRecommendedPullTempF('full_packer', 0)).toBe(203);
    expect(computeRecommendedPullTempF('full_packer', 5200)).toBe(199);

    // Poultry must never drop below food-safety pull temp
    expect(computeRecommendedPullTempF('whole_turkey', 5200)).toBe(162);
  });

  it('scales cook duration non-linearly with W^(2/3) and geometry factor', () => {
    const startMs = 1_700_000_000_000;
    const smallBrisket = previewConfigPrediction(
      makeBaseConfig({ weightLb: 8 }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const largeBrisket = previewConfigPrediction(
      makeBaseConfig({ weightLb: 16 }),
      DEFAULT_CALIBRATION,
      startMs
    );

    const smallHours = (smallBrisket.projectedPullAt - startMs) / 3_600_000;
    const largeHours = (largeBrisket.projectedPullAt - startMs) / 3_600_000;

    // 16 lb vs 8 lb should take longer, but strictly less than 2.0x (sub-linear W^(2/3))
    const ratio = largeHours / smallHours;
    expect(ratio).toBeGreaterThan(1.3);
    expect(ratio).toBeLessThan(1.85);

    // Flat-only brisket with higher SA/V geometry factor finishes faster than same-weight packer
    const flatPred = previewConfigPrediction(
      makeBaseConfig({ cut: 'flat_only', weightLb: 8 }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(flatPred.projectedPullAt).toBeLessThan(smallBrisket.projectedPullAt);
  });

  it('models psychrometric stall sensitivity to humidity and wrap strategy (bare > paper > foil)', () => {
    const startMs = 1_700_000_000_000;

    const bare = previewConfigPrediction(
      makeBaseConfig({ wrapStrategy: 'bare' }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const paper = previewConfigPrediction(
      makeBaseConfig({ wrapStrategy: 'paper' }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const foil = previewConfigPrediction(
      makeBaseConfig({ wrapStrategy: 'foil' }),
      DEFAULT_CALIBRATION,
      startMs
    );

    expect(bare.projectedPullAt).toBeGreaterThan(paper.projectedPullAt);
    expect(paper.projectedPullAt).toBeGreaterThan(foil.projectedPullAt);

    // Lower relative humidity deepens evaporative cooling and lengthens a bare stall
    const dryAirBare = previewConfigPrediction(
      makeBaseConfig({
        wrapStrategy: 'bare',
        environment: { altitudeFt: 0, humidityPct: 15, windMph: 5, ambientTempF: 70 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const humidAirBare = previewConfigPrediction(
      makeBaseConfig({
        wrapStrategy: 'bare',
        environment: { altitudeFt: 0, humidityPct: 80, windMph: 5, ambientTempF: 70 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );

    expect(dryAirBare.projectedPullAt).toBeGreaterThan(humidAirBare.projectedPullAt);
  });

  it('accounts for convective heat loss from cold ambient temperatures and wind', () => {
    const startMs = 1_700_000_000_000;
    const mild = previewConfigPrediction(
      makeBaseConfig({
        environment: { altitudeFt: 0, humidityPct: 50, windMph: 2, ambientTempF: 78 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const harsh = previewConfigPrediction(
      makeBaseConfig({
        environment: { altitudeFt: 0, humidityPct: 50, windMph: 22, ambientTempF: 22 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );

    expect(harsh.projectedPullAt).toBeGreaterThan(mild.projectedPullAt);
  });

  it('accelerates projected pull time when pit temperature is raised mid-cook', () => {
    const startMs = 1_700_000_000_000;
    const baseCook: ActiveCook = {
      id: 'c1',
      config: makeBaseConfig({ pitTempF: 225 }),
      startedAt: startMs,
      probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
      trackingMode: 'primary',
      logs: [
        { id: 'l1', timestamp: startMs + 2 * 3_600_000, probeId: 'probe-1', tempF: 120 },
      ],
      pitEvents: [{ timestamp: startMs, pitTempF: 225 }],
      calibrationSnapshot: DEFAULT_CALIBRATION,
    };

    const steadyPred = predictCook(baseCook, startMs + 2 * 3_600_000);

    const bumpedCook: ActiveCook = {
      ...baseCook,
      pitEvents: [
        { timestamp: startMs, pitTempF: 225 },
        { timestamp: startMs + 2 * 3_600_000, pitTempF: 275 },
      ],
    };

    const bumpedPred = predictCook(bumpedCook, startMs + 2 * 3_600_000);
    expect(bumpedPred.projectedPullAt).toBeLessThan(steadyPred.projectedPullAt);
    expect(bumpedPred.currentPitTempF).toBe(275);
  });

  it('recalibrates remaining ETA in real time from logged probe observations (Bayesian fit)', () => {
    const startMs = 1_700_000_000_000;
    const nowMs = startMs + 2 * 3_600_000;

    const baselineCook: ActiveCook = {
      id: 'c-base',
      config: makeBaseConfig(),
      startedAt: startMs,
      probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
      trackingMode: 'primary',
      logs: [],
      pitEvents: [{ timestamp: startMs, pitTempF: 225 }],
      calibrationSnapshot: DEFAULT_CALIBRATION,
    };
    const baseline = predictCook(baselineCook, startMs);

    // Observed climb is much faster than baseline (40°F -> 148°F in just 2 hours)
    const fastCook: ActiveCook = {
      ...baselineCook,
      logs: [
        { id: 'l1', timestamp: startMs + 3_600_000, probeId: 'probe-1', tempF: 98 },
        { id: 'l2', timestamp: nowMs, probeId: 'probe-1', tempF: 148 },
      ],
    };
    const fastPred = predictCook(fastCook, nowMs);
    expect(fastPred.observedDiffusivityRatio).toBeGreaterThan(1.05);
    expect(fastPred.projectedPullAt).toBeLessThan(baseline.projectedPullAt);

    // Observed climb is slower than baseline (40°F -> 78°F in 2 hours)
    const slowCook: ActiveCook = {
      ...baselineCook,
      logs: [
        { id: 'l1', timestamp: startMs + 3_600_000, probeId: 'probe-1', tempF: 60 },
        { id: 'l2', timestamp: nowMs, probeId: 'probe-1', tempF: 78 },
      ],
    };
    const slowPred = predictCook(slowCook, nowMs);
    expect(slowPred.observedDiffusivityRatio).toBeLessThan(0.95);
    expect(slowPred.projectedPullAt).toBeGreaterThan(baseline.projectedPullAt);
  });

  it('differentiates pull-from-pit time from completion/serve time with carryover', () => {
    const startMs = 1_700_000_000_000;
    const pred = previewConfigPrediction(
      makeBaseConfig({ restMinutes: 90 }),
      DEFAULT_CALIBRATION,
      startMs
    );

    expect(pred.projectedCompletionAt - pred.projectedPullAt).toBe(90 * 60_000);
    expect(pred.carryoverEstimateF).toBeGreaterThan(0);
    expect(pred.estimatedPeakTempF).toBeGreaterThan(203);
  });

  it('produces realistic pellet-smoker cook durations across cuts and environments', () => {
    const startMs = 1_700_000_000_000;
    const mildEnv = { altitudeFt: 0, humidityPct: 50, windMph: 5, ambientTempF: 70 };
    const mountainEnv = { altitudeFt: 5280, humidityPct: 25, windMph: 12, ambientTempF: 38 };

    const hours = (cfg: Partial<CookConfig>) => {
      const pred = previewConfigPrediction(makeBaseConfig(cfg), DEFAULT_CALIBRATION, startMs);
      return (pred.projectedPullAt - startMs) / 3_600_000;
    };

    const brisketPaperMild = hours({ cut: 'full_packer', weightLb: 14, pitTempF: 225, wrapStrategy: 'paper', environment: mildEnv });
    const brisketPaperMtn = hours({ cut: 'full_packer', weightLb: 14, pitTempF: 225, wrapStrategy: 'paper', environment: mountainEnv, targetPullTempF: 199 });
    const brisketBareMild = hours({ cut: 'full_packer', weightLb: 14, pitTempF: 225, wrapStrategy: 'bare', environment: mildEnv });
    const brisketFoilMild = hours({ cut: 'full_packer', weightLb: 14, pitTempF: 225, wrapStrategy: 'foil', environment: mildEnv });
    const buttFoilMild = hours({ category: 'pork', cut: 'shoulder_butt', attribute: 'bone_in', weightLb: 9, pitTempF: 225, wrapStrategy: 'foil', environment: mildEnv });
    const ribsMild = hours({ category: 'pork', cut: 'st_louis', attribute: 'bone_in', weightLb: 3.2, pitTempF: 250, wrapStrategy: 'foil', targetPullTempF: 200, environment: mildEnv });
    const turkeyMild = hours({ category: 'poultry', cut: 'whole_turkey', attribute: 'dry_rub', weightLb: 14, pitTempF: 300, wrapStrategy: 'bare', targetPullTempF: 162, environment: mildEnv });

    expect(brisketPaperMild).toBeGreaterThanOrEqual(9.5);
    expect(brisketPaperMild).toBeLessThanOrEqual(14.0);
    expect(brisketPaperMtn).toBeGreaterThanOrEqual(10.0);
    expect(brisketPaperMtn).toBeLessThanOrEqual(16.0);
    expect(brisketBareMild).toBeGreaterThanOrEqual(12.0);
    expect(brisketBareMild).toBeLessThanOrEqual(17.5);
    expect(brisketFoilMild).toBeGreaterThanOrEqual(8.0);
    expect(brisketFoilMild).toBeLessThanOrEqual(13.0);
    expect(buttFoilMild).toBeGreaterThanOrEqual(7.5);
    expect(buttFoilMild).toBeLessThanOrEqual(11.0);
    expect(ribsMild).toBeGreaterThanOrEqual(4.0);
    expect(ribsMild).toBeLessThanOrEqual(5.8);
    expect(turkeyMild).toBeGreaterThanOrEqual(2.5);
    expect(turkeyMild).toBeLessThanOrEqual(4.0);
  });

  it('models ISA barometric density, energy-balance stall bypass at 275F, altitude drag, water pan, and boiling warning', () => {
    const startMs = 1_700_000_000_000;

    // 1. ISA barometric pressure ratio
    expect(computeBarometricPressureRatio(0)).toBeCloseTo(1.0, 3);
    expect(computeBarometricPressureRatio(5280)).toBeCloseTo(0.8245, 2);
    expect(computeBarometricPressureRatio(10000)).toBeCloseTo(0.688, 2);

    // 2. Higher pit temp (275F vs 225F) overpowers Q_evap and dramatically shortens the stall
    const stall225 = previewConfigPrediction(
      makeBaseConfig({ pitTempF: 225, wrapStrategy: 'bare' }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const stall275 = previewConfigPrediction(
      makeBaseConfig({ pitTempF: 275, wrapStrategy: 'bare' }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const stallDur225 = stall225.stallEndAt - stall225.barkEndAt;
    const stallDur275 = stall275.stallEndAt - stall275.barkEndAt;
    expect(stallDur275).toBeLessThan(stallDur225 * 0.55);
    expect(stall275.estimatedStallTempF).toBeGreaterThan(stall225.estimatedStallTempF);

    // 3. Altitude drag (5,280 ft vs 0 ft, holding ambient temp, RH, and target constant)
    const seaPred = previewConfigPrediction(
      makeBaseConfig({
        targetPullTempF: 199,
        environment: { altitudeFt: 0, humidityPct: 50, windMph: 5, ambientTempF: 70 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const altPred = previewConfigPrediction(
      makeBaseConfig({
        targetPullTempF: 199,
        environment: { altitudeFt: 5280, humidityPct: 50, windMph: 5, ambientTempF: 70 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(altPred.projectedPullAt).toBeGreaterThan(seaPred.projectedPullAt);
    expect(altPred.airDensityPct).toBe(82);

    // 4. Water pan raises chamber vapor pressure and shortens a bare stall
    const noPan = previewConfigPrediction(
      makeBaseConfig({ wrapStrategy: 'bare' }),
      { ...DEFAULT_CALIBRATION, waterPan: false },
      startMs
    );
    const withPan = previewConfigPrediction(
      makeBaseConfig({ wrapStrategy: 'bare' }),
      { ...DEFAULT_CALIBRATION, waterPan: true },
      startMs
    );
    expect(withPan.projectedPullAt).toBeLessThan(noPan.projectedPullAt);

    // 5. Boiling-point warning triggers when target is within 2F of local boiling point
    const unsafeTarget = previewConfigPrediction(
      makeBaseConfig({
        targetPullTempF: 203,
        environment: { altitudeFt: 5280, humidityPct: 30, windMph: 5, ambientTempF: 60 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(unsafeTarget.boilingPointWarning).not.toBeNull();

    const safeTarget = previewConfigPrediction(
      makeBaseConfig({
        targetPullTempF: 199,
        environment: { altitudeFt: 5280, humidityPct: 30, windMph: 5, ambientTempF: 60 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(safeTarget.boilingPointWarning).toBeNull();
  });
});
