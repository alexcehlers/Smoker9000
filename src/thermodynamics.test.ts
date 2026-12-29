import { describe, expect, it } from 'vitest';
import { DEFAULT_CALIBRATION } from './storage';
import {
  CUT_PROFILES,
  computeBarometricPressureRatio,
  computeBoneShieldingFactor,
  computeCollagenTenderWindow,
  computeLocalBoilingPointF,
  computeRecentRiseRateFPerHr,
  computeRecommendedPullTempF,
  computeSearPulseF,
  estimateCarryoverF,
  estimateCutThicknessIn,
  getDonenessTargetFinalF,
  getProbeQuickLabels,
  hasTreatmentAttribute,
  isNonCollagenBeefCut,
  isStallActive,
  predictCook,
  previewConfigPrediction,
  resolveEffectiveSurfacePrep,
  simulateWhatIfScenario,
} from './thermodynamics';
import { formatRelativeSyncTime } from './weather';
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

  it('scales diffusion by thickness L^2 and applies bone shielding', () => {
    const startMs = 1_700_000_000_000;

    // Every existing cut ID has a geometry archetype & positive estimated thickness
    for (const profile of Object.values(CUT_PROFILES)) {
      expect(['compact', 'cylinder', 'slab', 'spatchcocked']).toContain(profile.archetype);
      expect(estimateCutThicknessIn(profile.cut, profile.defaultWeightLb)).toBeGreaterThanOrEqual(0.5);
    }

    const thin = previewConfigPrediction(
      makeBaseConfig({ weightLb: 14, thicknessIn: 1.8, wrapStrategy: 'foil' }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const thick = previewConfigPrediction(
      makeBaseConfig({ weightLb: 14, thicknessIn: 3.6, wrapStrategy: 'foil' }),
      DEFAULT_CALIBRATION,
      startMs
    );

    const thinHours = (thin.projectedPullAt - startMs) / 3_600_000;
    const thickHours = (thick.projectedPullAt - startMs) / 3_600_000;
    expect(thin.estimatedThicknessIn).toBe(1.8);
    expect(thick.estimatedThicknessIn).toBe(3.6);
    // Doubling thickness scales diffusion strongly (> 2.8x, approaching L^2 = 4x)
    expect(thickHours / thinHours).toBeGreaterThan(2.8);

    // Bone-in pork butt experiences bone shielding compared to boneless at same weight
    expect(computeBoneShieldingFactor('shoulder_butt', 'bone_in')).toBeLessThan(
      computeBoneShieldingFactor('shoulder_butt', 'boneless')
    );
    const bonelessButt = previewConfigPrediction(
      makeBaseConfig({
        category: 'pork',
        cut: 'shoulder_butt',
        attribute: 'boneless',
        weightLb: 9,
        wrapStrategy: 'foil',
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const boneInButt = previewConfigPrediction(
      makeBaseConfig({
        category: 'pork',
        cut: 'shoulder_butt',
        attribute: 'bone_in',
        weightLb: 9,
        wrapStrategy: 'foil',
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(boneInButt.projectedPullAt).toBeGreaterThan(bonelessButt.projectedPullAt);
  });

  it('accounts for startTempF delta between fridge-cold and tempered meat', () => {
    const startMs = 1_700_000_000_000;
    const fridge = previewConfigPrediction(
      makeBaseConfig({ startTempF: 38, startingTempF: 38 }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const tempered = previewConfigPrediction(
      makeBaseConfig({ startTempF: 55, startingTempF: 55 }),
      DEFAULT_CALIBRATION,
      startMs
    );

    expect(fridge.effectiveStartTempF).toBe(38);
    expect(tempered.effectiveStartTempF).toBe(55);
    expect(fridge.projectedPullAt).toBeGreaterThan(tempered.projectedPullAt);
  });

  it('models stronger early evaporative cooling for wet_brine vs dry_brine', () => {
    const startMs = 1_700_000_000_000;
    const dryBrine = previewConfigPrediction(
      makeBaseConfig({
        wrapStrategy: 'bare',
        startTempF: 38,
        surfacePrep: 'dry_brine',
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const wetBrine = previewConfigPrediction(
      makeBaseConfig({
        wrapStrategy: 'bare',
        startTempF: 38,
        surfacePrep: 'wet_brine',
      }),
      DEFAULT_CALIBRATION,
      startMs
    );

    const timeTo140 = (curve: { timestamp: number; tempF: number }[]) =>
      curve.find((pt) => pt.tempF >= 140)?.timestamp ?? Infinity;

    expect(timeTo140(wetBrine.projectedCurve)).toBeGreaterThan(timeTo140(dryBrine.projectedCurve));
    expect(wetBrine.projectedPullAt).toBeGreaterThan(dryBrine.projectedPullAt);
  });

  it('computes high-altitude (5,400 ft) collagen tender window and triggers boiling warning', () => {
    const startMs = 1_700_000_000_000;
    const boil5400 = computeLocalBoilingPointF(5400);
    expect(boil5400).toBeCloseTo(202.064, 2);

    const window5400 = computeCollagenTenderWindow('full_packer', 5400);
    expect(window5400).not.toBeNull();
    expect(window5400!.ceilingF).toBeLessThanOrEqual(Math.floor(boil5400 - 2));
    expect(window5400!.checkStartF).toBeLessThan(window5400!.peakTenderF);

    const windowSea = computeCollagenTenderWindow('full_packer', 0);
    expect(window5400!.peakTenderF).toBeLessThan(windowSea!.peakTenderF);

    const tooHigh = previewConfigPrediction(
      makeBaseConfig({
        targetPullTempF: 201,
        environment: { altitudeFt: 5400, humidityPct: 30, windMph: 5, ambientTempF: 55 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(tooHigh.boilingPointWarning).not.toBeNull();
    expect(tooHigh.collagenTenderWindow).toEqual(window5400);

    const safePull = previewConfigPrediction(
      makeBaseConfig({
        targetPullTempF: 198,
        environment: { altitudeFt: 5400, humidityPct: 30, windMph: 5, ambientTempF: 55 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(safePull.boilingPointWarning).toBeNull();
  });

  it('preserves poultry food-safety floors at altitude', () => {
    const startMs = 1_700_000_000_000;
    for (const cut of ['whole_turkey', 'spatchcock', 'whole_chicken'] as const) {
      const rec5400 = computeRecommendedPullTempF(cut, 5400);
      const rec8000 = computeRecommendedPullTempF(cut, 8000);
      expect(rec5400).toBeGreaterThanOrEqual(162);
      expect(rec8000).toBeGreaterThanOrEqual(162);
      expect(computeCollagenTenderWindow(cut, 5400)).toBeNull();

      const pred = previewConfigPrediction(
        makeBaseConfig({
          category: 'poultry',
          cut,
          attribute: 'dry_rub',
          targetPullTempF: rec5400,
          environment: { altitudeFt: 5400, humidityPct: 30, windMph: 5, ambientTempF: 55 },
        }),
        DEFAULT_CALIBRATION,
        startMs
      );
      expect(pred.collagenTenderWindow).toBeNull();
      expect(pred.boilingPointWarning).toBeNull();
    }
  });

  it('hydrates legacy CookConfig payloads omitting optional physics fields', () => {
    const startMs = 1_700_000_000_000;
    const legacyCook: ActiveCook = {
      id: 'legacy-1',
      config: makeBaseConfig(), // thicknessIn, startTempF, surfacePrep omitted
      startedAt: startMs,
      probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
      trackingMode: 'primary',
      logs: [],
      pitEvents: [{ timestamp: startMs, pitTempF: 225 }],
      calibrationSnapshot: DEFAULT_CALIBRATION,
    };

    const pred = predictCook(legacyCook, startMs);
    expect(pred.estimatedThicknessIn).toBe(CUT_PROFILES.full_packer.refThicknessIn);
    expect(pred.effectiveStartTempF).toBe(40);
    expect(pred.collagenTenderWindow).not.toBeNull();
    expect(pred.projectedPullAt).toBeGreaterThan(startMs);
  });

  it('simulates What-If +25F and Wrap Foil reductions without mutating input cook', () => {
    const startMs = 1_700_000_000_000;
    const nowMs = startMs + 3 * 3_600_000;
    const cook: ActiveCook = {
      id: 'whatif-1',
      config: makeBaseConfig({ wrapStrategy: 'bare', pitTempF: 225, targetPullTempF: 203 }),
      startedAt: startMs,
      probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
      trackingMode: 'primary',
      logs: [
        { id: 'l1', timestamp: startMs + 60 * 60_000, probeId: 'probe-1', tempF: 110 },
        { id: 'l2', timestamp: startMs + 2 * 3_600_000, probeId: 'probe-1', tempF: 148 },
        { id: 'l3', timestamp: nowMs, probeId: 'probe-1', tempF: 160 },
      ],
      pitEvents: [{ timestamp: startMs, pitTempF: 225 }],
      calibrationSnapshot: DEFAULT_CALIBRATION,
    };

    const snapshot = JSON.stringify(cook);
    const baseline = predictCook(cook, nowMs);

    const plus25 = simulateWhatIfScenario(
      cook,
      { kind: 'pit_delta', deltaF: 25, label: '+25°F Pit' },
      nowMs,
      baseline
    );
    const wrapFoil = simulateWhatIfScenario(
      cook,
      { kind: 'wrap', strategy: 'foil', label: 'Wrap Foil' },
      nowMs,
      baseline
    );

    expect(plus25.targetPitTempF).toBe(250);
    expect(plus25.projectedPullAt).toBeLessThan(baseline.projectedPullAt);
    expect(plus25.deltaPullMin).toBeLessThan(0);

    expect(wrapFoil.wrapStrategy).toBe('foil');
    expect(wrapFoil.projectedPullAt).toBeLessThan(baseline.projectedPullAt);
    expect(wrapFoil.deltaPullMin).toBeLessThan(0);

    // Input cook must remain completely untouched
    expect(JSON.stringify(cook)).toBe(snapshot);
  });

  it('computes live rise rate (°F/hr) and guards short or insufficient windows', () => {
    const t0 = 1_700_000_000_000;

    expect(computeRecentRiseRateFPerHr([])).toBeNull();
    expect(computeRecentRiseRateFPerHr([{ timestamp: t0, tempF: 120 }])).toBeNull();
    expect(
      computeRecentRiseRateFPerHr([
        { timestamp: t0, tempF: 120 },
        { timestamp: t0 + 3 * 60_000, tempF: 122 },
      ])
    ).toBeNull();

    // +15°F over 60 minutes = +15.0°F/hr
    expect(
      computeRecentRiseRateFPerHr([
        { timestamp: t0, tempF: 120 },
        { timestamp: t0 + 30 * 60_000, tempF: 127.5 },
        { timestamp: t0 + 60 * 60_000, tempF: 135 },
      ])
    ).toBeCloseTo(15, 1);

    // Plateau / stall at +1°F over 60 minutes = +1.0°F/hr
    expect(
      computeRecentRiseRateFPerHr([
        { timestamp: t0, tempF: 162 },
        { timestamp: t0 + 30 * 60_000, tempF: 162.5 },
        { timestamp: t0 + 60 * 60_000, tempF: 163 },
      ])
    ).toBeCloseTo(1, 1);
  });

  it('detects active stall on bare collagen cuts and clears when foil-wrapped, fast-rising, or poultry', () => {
    const startMs = 1_700_000_000_000;
    const nowMs = startMs + 5 * 3_600_000;

    const stalledBrisket: ActiveCook = {
      id: 'stall-1',
      config: makeBaseConfig({ wrapStrategy: 'bare', targetPullTempF: 203 }),
      startedAt: startMs,
      probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
      trackingMode: 'primary',
      logs: [
        { id: 'l1', timestamp: nowMs - 60 * 60_000, probeId: 'probe-1', tempF: 162 },
        { id: 'l2', timestamp: nowMs - 30 * 60_000, probeId: 'probe-1', tempF: 163 },
        { id: 'l3', timestamp: nowMs, probeId: 'probe-1', tempF: 163.5 },
      ],
      pitEvents: [{ timestamp: startMs, pitTempF: 225 }],
      calibrationSnapshot: DEFAULT_CALIBRATION,
    };
    const stalledPred = predictCook(stalledBrisket, nowMs);
    expect(isStallActive(stalledBrisket, stalledPred)).toBe(true);

    const foilBrisket: ActiveCook = {
      ...stalledBrisket,
      actualWrap: { strategy: 'foil', timestamp: nowMs - 15 * 60_000 },
    };
    expect(isStallActive(foilBrisket, predictCook(foilBrisket, nowMs))).toBe(false);

    const fastBrisket: ActiveCook = {
      ...stalledBrisket,
      logs: [
        { id: 'l1', timestamp: nowMs - 60 * 60_000, probeId: 'probe-1', tempF: 148 },
        { id: 'l2', timestamp: nowMs, probeId: 'probe-1', tempF: 166 },
      ],
    };
    expect(isStallActive(fastBrisket, predictCook(fastBrisket, nowMs))).toBe(false);

    const poultryCook: ActiveCook = {
      ...stalledBrisket,
      config: makeBaseConfig({
        category: 'poultry',
        cut: 'whole_turkey',
        attribute: 'dry_rub',
        wrapStrategy: 'bare',
        targetPullTempF: 168,
      }),
    };
    expect(isStallActive(poultryCook, predictCook(poultryCook, nowMs))).toBe(false);
  });

  it('hydrates and predicts all 6 new large beef cuts with realistic smoke times', () => {
    const startMs = 1_700_000_000_000;
    const newCuts = [
      'rib_roast',
      'picanha',
      'beef_tenderloin',
      'tri_tip',
      'thick_steak',
      'chuck_roast',
    ] as const;

    for (const cut of newCuts) {
      const profile = CUT_PROFILES[cut];
      expect(profile).toBeDefined();
      const targetPullTempF = computeRecommendedPullTempF(cut, 0);
      const pred = previewConfigPrediction(
        makeBaseConfig({
          category: 'beef',
          cut,
          attribute: 'choice',
          wrapStrategy: profile.defaultWrap,
          weightLb: profile.defaultWeightLb,
          pitTempF: profile.defaultPitTempF,
          restMinutes: profile.defaultRestMinutes,
          targetPullTempF,
        }),
        DEFAULT_CALIBRATION,
        startMs
      );
      const hours = (pred.projectedPullAt - startMs) / 3_600_000;
      expect(hours).toBeGreaterThan(0.5);
      expect(hours).toBeLessThan(16);
      expect(pred.projectedCompletionAt).toBeGreaterThan(pred.projectedPullAt);
    }
  });

  it('estimates higher carryover for rib_roast than thick_steak at the same pit temp', () => {
    for (const pitTempF of [225, 250]) {
      const ribCfg = makeBaseConfig({
        cut: 'rib_roast',
        wrapStrategy: 'bare',
        weightLb: 9.0,
        pitTempF,
        targetPullTempF: 120,
      });
      const steakCfg = makeBaseConfig({
        cut: 'thick_steak',
        wrapStrategy: 'bare',
        weightLb: 2.2,
        pitTempF,
        targetPullTempF: 120,
      });
      expect(estimateCarryoverF(ribCfg, pitTempF, 'bare')).toBeGreaterThan(
        estimateCarryoverF(steakCfg, pitTempF, 'bare')
      );
    }
  });

  it('computes doneness + reverse-sear pull temp deduction invariant to altitude', () => {
    expect(getDonenessTargetFinalF('rib_roast', 'rare')).toBe(125);
    expect(getDonenessTargetFinalF('rib_roast', 'medium_rare')).toBe(132);
    expect(getDonenessTargetFinalF('beef_tenderloin', 'medium_rare')).toBe(130);
    expect(getDonenessTargetFinalF('rib_roast', 'medium')).toBe(140);
    expect(getDonenessTargetFinalF('rib_roast', 'medium_well')).toBe(150);

    const ribPulse = computeSearPulseF('rib_roast', 5.2, true);
    const triTipPulse = computeSearPulseF('tri_tip', 2.2, true);
    const steakPulse = computeSearPulseF('thick_steak', 2.0, true);
    expect(ribPulse).toBeGreaterThanOrEqual(2);
    expect(ribPulse).toBeLessThanOrEqual(4);
    expect(triTipPulse).toBeGreaterThanOrEqual(4);
    expect(triTipPulse).toBeLessThanOrEqual(6);
    expect(steakPulse).toBeGreaterThanOrEqual(4);
    expect(steakPulse).toBeLessThanOrEqual(6);
    expect(computeSearPulseF('rib_roast', 5.2, false)).toBe(0);

    // Reverse sear enabled deducts sear pulse => strictly lower pull temp
    const pullWithSear = computeRecommendedPullTempF('thick_steak', 0, {
      doneness: 'medium_rare',
      reverseSear: true,
    });
    const pullNoSear = computeRecommendedPullTempF('thick_steak', 0, {
      doneness: 'medium_rare',
      reverseSear: false,
    });
    expect(pullWithSear).toBeLessThan(pullNoSear);
    expect(pullWithSear).toBeGreaterThanOrEqual(105);

    // Non-collagen beef pull temp is never depressed by altitude boiling lapse
    expect(
      computeRecommendedPullTempF('rib_roast', 5400, { doneness: 'medium_rare', reverseSear: true })
    ).toBe(
      computeRecommendedPullTempF('rib_roast', 0, { doneness: 'medium_rare', reverseSear: true })
    );
  });

  it('distinguishes projectedSearAt and projectedCompletionAt on reverse-sear beef cuts', () => {
    const startMs = 1_700_000_000_000;
    const withSear = previewConfigPrediction(
      makeBaseConfig({
        cut: 'rib_roast',
        wrapStrategy: 'bare',
        weightLb: 9.0,
        pitTempF: 250,
        restMinutes: 35,
        doneness: 'medium_rare',
        reverseSear: true,
        searMinutes: 10,
        targetPullTempF: 121,
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(withSear.projectedSearAt).toBe(withSear.projectedPullAt + 35 * 60_000);
    expect(withSear.projectedCompletionAt).toBe(withSear.projectedSearAt! + 10 * 60_000);
    expect(withSear.searPulseF).toBeGreaterThanOrEqual(2);
    expect(withSear.donenessTargetFinalF).toBe(132);

    const withoutSear = previewConfigPrediction(
      makeBaseConfig({
        cut: 'rib_roast',
        wrapStrategy: 'bare',
        weightLb: 9.0,
        pitTempF: 250,
        restMinutes: 35,
        doneness: 'medium_rare',
        reverseSear: false,
        searMinutes: 10,
        targetPullTempF: 123,
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(withoutSear.projectedSearAt).toBeUndefined();
    expect(withoutSear.projectedCompletionAt).toBe(withoutSear.projectedPullAt + 35 * 60_000);
    expect(withoutSear.searPulseF).toBe(0);
  });

  it('keeps stall inactive and tender window null on non-collagen beef, active on chuck_roast', () => {
    const startMs = 1_700_000_000_000;
    const nowMs = startMs + 2 * 3_600_000;

    for (const cut of ['rib_roast', 'picanha', 'beef_tenderloin', 'tri_tip', 'thick_steak'] as const) {
      expect(isNonCollagenBeefCut(cut)).toBe(true);
      expect(computeCollagenTenderWindow(cut, 5400)).toBeNull();
      const cook: ActiveCook = {
        id: `roast-${cut}`,
        config: makeBaseConfig({
          cut,
          wrapStrategy: 'bare',
          weightLb: CUT_PROFILES[cut].defaultWeightLb,
          pitTempF: CUT_PROFILES[cut].defaultPitTempF,
          restMinutes: CUT_PROFILES[cut].defaultRestMinutes,
          targetPullTempF: 155,
          environment: { altitudeFt: 5400, humidityPct: 25, windMph: 5, ambientTempF: 60 },
        }),
        startedAt: startMs,
        probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
        trackingMode: 'primary',
        logs: [
          { id: 'l1', timestamp: nowMs - 60 * 60_000, probeId: 'probe-1', tempF: 149 },
          { id: 'l2', timestamp: nowMs, probeId: 'probe-1', tempF: 150 },
        ],
        pitEvents: [{ timestamp: startMs, pitTempF: CUT_PROFILES[cut].defaultPitTempF }],
        calibrationSnapshot: DEFAULT_CALIBRATION,
      };
      const pred = predictCook(cook, nowMs);
      expect(isStallActive(cook, pred)).toBe(false);
      expect(pred.collagenTenderWindow).toBeNull();
      expect(pred.boilingPointWarning).toBeNull();
    }

    expect(isNonCollagenBeefCut('chuck_roast')).toBe(false);
    const chuckWindow5400 = computeCollagenTenderWindow('chuck_roast', 5400);
    expect(chuckWindow5400).not.toBeNull();
    expect(chuckWindow5400!.peakTenderF).toBeLessThan(203);

    const chuckWarn = previewConfigPrediction(
      makeBaseConfig({
        cut: 'chuck_roast',
        wrapStrategy: 'foil',
        weightLb: 4.0,
        pitTempF: 250,
        restMinutes: 45,
        targetPullTempF: 201,
        environment: { altitudeFt: 5400, humidityPct: 30, windMph: 5, ambientTempF: 55 },
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(chuckWarn.boilingPointWarning).not.toBeNull();
  });

  it('unifies poultry treatment attributes with surfacePrep and scopes probe quick labels by category', () => {
    expect(hasTreatmentAttribute('whole_turkey')).toBe(true);
    expect(hasTreatmentAttribute('spatchcock')).toBe(true);
    expect(hasTreatmentAttribute('whole_chicken')).toBe(true);
    expect(hasTreatmentAttribute('full_packer')).toBe(false);
    expect(hasTreatmentAttribute('rib_roast')).toBe(false);

    // Poultry derives surfacePrep directly from treatment attribute (ignoring contradictory surfacePrep)
    expect(
      resolveEffectiveSurfacePrep({
        cut: 'whole_turkey',
        attribute: 'wet_brined',
        surfacePrep: 'dry_brine',
      })
    ).toBe('wet_brine');
    expect(
      resolveEffectiveSurfacePrep({
        cut: 'whole_chicken',
        attribute: 'dry_rub',
        surfacePrep: 'wet_brine',
      })
    ).toBe('dry_brine');
    // Beef respects explicit surfacePrep
    expect(
      resolveEffectiveSurfacePrep({
        cut: 'full_packer',
        attribute: 'prime',
        surfacePrep: 'dry_brine',
      })
    ).toBe('dry_brine');

    expect(getProbeQuickLabels('beef')).toEqual(['Flat', 'Point', 'Center', 'End']);
    expect(getProbeQuickLabels('pork')).toEqual(['Center', 'Bone']);
    expect(getProbeQuickLabels('poultry')).toEqual(['Breast', 'Thigh']);

    const nowMs = 1_700_000_000_000;
    expect(formatRelativeSyncTime(undefined, nowMs)).toBeNull();
    expect(formatRelativeSyncTime(nowMs - 20_000, nowMs)).toBe('Synced just now');
    expect(formatRelativeSyncTime(nowMs - 15 * 60_000, nowMs)).toBe('Synced 15m ago');
    expect(formatRelativeSyncTime(nowMs - 3 * 3_600_000, nowMs)).toBe('Synced 3h ago');
    expect(formatRelativeSyncTime(nowMs - 72 * 3_600_000, nowMs)).toBe('Synced 3d ago');
  });

  it('scales searPulseF and completion ETA by sear method and duration (fast gas grill vs oven)', () => {
    const startMs = 1_700_000_000_000;

    // Monotonic scaling with searMinutes
    const p4 = computeSearPulseF('rib_roast', 5.2, true, 'gas_grill', 4);
    const p10 = computeSearPulseF('rib_roast', 5.2, true, 'oven', 10);
    const p15 = computeSearPulseF('rib_roast', 5.2, true, 'oven', 15);
    expect(p4).toBeLessThan(p10);
    expect(p10).toBeLessThan(p15);

    // Fast 5m gas grill sear vs 10m oven sear on rib_roast
    const gasGrillPulse = computeSearPulseF('rib_roast', 5.2, true, 'gas_grill', 5);
    const ovenPulse = computeSearPulseF('rib_roast', 5.2, true, 'oven', 10);
    expect(gasGrillPulse).toBeLessThan(ovenPulse);

    const pullGasGrill = computeRecommendedPullTempF('rib_roast', 0, {
      doneness: 'medium_rare',
      reverseSear: true,
      searMethod: 'gas_grill',
      searMinutes: 5,
    });
    const pullOven = computeRecommendedPullTempF('rib_roast', 0, {
      doneness: 'medium_rare',
      reverseSear: true,
      searMethod: 'oven',
      searMinutes: 10,
    });
    expect(pullGasGrill).toBeGreaterThanOrEqual(pullOven);

    const gasPred = previewConfigPrediction(
      makeBaseConfig({
        cut: 'rib_roast',
        wrapStrategy: 'bare',
        weightLb: 9.0,
        pitTempF: 250,
        restMinutes: 35,
        doneness: 'medium_rare',
        reverseSear: true,
        searMethod: 'gas_grill',
        searMinutes: 5,
        targetPullTempF: pullGasGrill,
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    const ovenPred = previewConfigPrediction(
      makeBaseConfig({
        cut: 'rib_roast',
        wrapStrategy: 'bare',
        weightLb: 9.0,
        pitTempF: 250,
        restMinutes: 35,
        doneness: 'medium_rare',
        reverseSear: true,
        searMethod: 'oven',
        searMinutes: 10,
        targetPullTempF: pullOven,
      }),
      DEFAULT_CALIBRATION,
      startMs
    );
    expect(gasPred.projectedCompletionAt - gasPred.projectedSearAt!).toBe(5 * 60_000);
    expect(ovenPred.projectedCompletionAt - ovenPred.projectedSearAt!).toBe(10 * 60_000);
    expect(gasPred.searPulseF!).toBeLessThan(ovenPred.searPulseF!);
  });
});
