import { DEFAULT_CALIBRATION } from './storage';
import type {
  ActiveCook,
  CookConfig,
  CookPrediction,
  CookStage,
  CurvePoint,
  CutAttribute,
  MeatCategory,
  MeatCut,
  PitTempEvent,
  ProbeDefinition,
  ProbeTrackingMode,
  SmokerCalibration,
  TelemetryLog,
  WrapEvent,
  WrapStrategy,
} from './types';

export interface CutProfile {
  cut: MeatCut;
  category: MeatCategory;
  label: string;
  shortLabel: string;
  defaultWeightLb: number;
  refWeightLb: number;
  defaultPitTempF: number;
  seaLevelPullTempF: number;
  isCollagenHeavy: boolean;
  geometryFactor: number;
  baseK: number; // °F/min per °F gradient at reference weight before env/convection
  stallIntensity: number; // 0..1.4 evaporative moisture coefficient
  defaultRestMinutes: number;
  carryoverFactor: number;
  defaultWrap: WrapStrategy;
}

export const CUT_PROFILES: Record<MeatCut, CutProfile> = {
  full_packer: {
    cut: 'full_packer',
    category: 'beef',
    label: 'FULL PACKER',
    shortLabel: 'PACKER BRISKET',
    defaultWeightLb: 14,
    refWeightLb: 14,
    defaultPitTempF: 225,
    seaLevelPullTempF: 203,
    isCollagenHeavy: true,
    geometryFactor: 0.92,
    baseK: 0.0034,
    stallIntensity: 1.25,
    defaultRestMinutes: 120,
    carryoverFactor: 0.055,
    defaultWrap: 'paper',
  },
  flat_only: {
    cut: 'flat_only',
    category: 'beef',
    label: 'FLAT ONLY',
    shortLabel: 'BRISKET FLAT',
    defaultWeightLb: 6.5,
    refWeightLb: 6.5,
    defaultPitTempF: 225,
    seaLevelPullTempF: 202,
    isCollagenHeavy: true,
    geometryFactor: 1.22,
    baseK: 0.0046,
    stallIntensity: 1.1,
    defaultRestMinutes: 75,
    carryoverFactor: 0.042,
    defaultWrap: 'foil',
  },
  plate_ribs: {
    cut: 'plate_ribs',
    category: 'beef',
    label: 'PLATE RIBS',
    shortLabel: 'BEEF PLATE RIBS',
    defaultWeightLb: 5.5,
    refWeightLb: 5.5,
    defaultPitTempF: 250,
    seaLevelPullTempF: 203,
    isCollagenHeavy: true,
    geometryFactor: 1.18,
    baseK: 0.0037,
    stallIntensity: 0.88,
    defaultRestMinutes: 45,
    carryoverFactor: 0.04,
    defaultWrap: 'bare',
  },
  shoulder_butt: {
    cut: 'shoulder_butt',
    category: 'pork',
    label: 'SHOULDER / BUTT',
    shortLabel: 'PORK BUTT',
    defaultWeightLb: 9,
    refWeightLb: 9,
    defaultPitTempF: 225,
    seaLevelPullTempF: 203,
    isCollagenHeavy: true,
    geometryFactor: 0.88,
    baseK: 0.0043,
    stallIntensity: 1.3,
    defaultRestMinutes: 60,
    carryoverFactor: 0.05,
    defaultWrap: 'foil',
  },
  st_louis: {
    cut: 'st_louis',
    category: 'pork',
    label: 'ST. LOUIS',
    shortLabel: 'ST. LOUIS RIBS',
    defaultWeightLb: 3.2,
    refWeightLb: 3.2,
    defaultPitTempF: 250,
    seaLevelPullTempF: 200,
    isCollagenHeavy: true,
    geometryFactor: 1.65,
    baseK: 0.0026,
    stallIntensity: 0.58,
    defaultRestMinutes: 20,
    carryoverFactor: 0.025,
    defaultWrap: 'foil',
  },
  baby_back: {
    cut: 'baby_back',
    category: 'pork',
    label: 'BABY BACK',
    shortLabel: 'BABY BACK RIBS',
    defaultWeightLb: 2.5,
    refWeightLb: 2.5,
    defaultPitTempF: 250,
    seaLevelPullTempF: 198,
    isCollagenHeavy: true,
    geometryFactor: 1.78,
    baseK: 0.0028,
    stallIntensity: 0.52,
    defaultRestMinutes: 15,
    carryoverFactor: 0.022,
    defaultWrap: 'foil',
  },
  whole_turkey: {
    cut: 'whole_turkey',
    category: 'poultry',
    label: 'WHOLE TURKEY',
    shortLabel: 'WHOLE TURKEY',
    defaultWeightLb: 14,
    refWeightLb: 14,
    defaultPitTempF: 300,
    seaLevelPullTempF: 162,
    isCollagenHeavy: false,
    geometryFactor: 1.05,
    baseK: 0.0030,
    stallIntensity: 0.35,
    defaultRestMinutes: 30,
    carryoverFactor: 0.045,
    defaultWrap: 'bare',
  },
  spatchcock: {
    cut: 'spatchcock',
    category: 'poultry',
    label: 'SPATCHCOCK',
    shortLabel: 'SPATCHCOCK BIRD',
    defaultWeightLb: 12,
    refWeightLb: 12,
    defaultPitTempF: 325,
    seaLevelPullTempF: 164,
    isCollagenHeavy: false,
    geometryFactor: 1.48,
    baseK: 0.0036,
    stallIntensity: 0.25,
    defaultRestMinutes: 20,
    carryoverFactor: 0.032,
    defaultWrap: 'bare',
  },
  whole_chicken: {
    cut: 'whole_chicken',
    category: 'poultry',
    label: 'WHOLE CHICKEN',
    shortLabel: 'WHOLE CHICKEN',
    defaultWeightLb: 4.5,
    refWeightLb: 4.5,
    defaultPitTempF: 325,
    seaLevelPullTempF: 163,
    isCollagenHeavy: false,
    geometryFactor: 1.38,
    baseK: 0.0046,
    stallIntensity: 0.26,
    defaultRestMinutes: 15,
    carryoverFactor: 0.03,
    defaultWrap: 'bare',
  },
};

export const CUTS_BY_CATEGORY: Record<MeatCategory, MeatCut[]> = {
  beef: ['full_packer', 'flat_only', 'plate_ribs'],
  pork: ['shoulder_butt', 'st_louis', 'baby_back'],
  poultry: ['whole_turkey', 'spatchcock', 'whole_chicken'],
};

export const ATTRIBUTES_BY_CATEGORY: Record<
  MeatCategory,
  { title: string; options: { value: CutAttribute; label: string }[] }
> = {
  beef: {
    title: 'USDA GRADE',
    options: [
      { value: 'prime', label: 'PRIME / HIGH FAT' },
      { value: 'choice', label: 'CHOICE / MED FAT' },
      { value: 'select', label: 'SELECT / LEAN' },
    ],
  },
  pork: {
    title: 'PREP STYLE',
    options: [
      { value: 'bone_in', label: 'BONE-IN' },
      { value: 'boneless', label: 'BONELESS' },
    ],
  },
  poultry: {
    title: 'TREATMENT',
    options: [
      { value: 'wet_brined', label: 'WET BRINED' },
      { value: 'dry_rub', label: 'DRY RUB' },
    ],
  },
};

const ATTRIBUTE_MODIFIERS: Record<
  CutAttribute,
  { diffusivity: number; moistureStall: number }
> = {
  // Higher marbling acts as a mild thermal insulator but renders moisture more smoothly
  prime: { diffusivity: 0.96, moistureStall: 0.92 },
  choice: { diffusivity: 1.0, moistureStall: 1.0 },
  select: { diffusivity: 1.05, moistureStall: 1.08 },
  // Bone conducts heat slightly faster near the core, boneless exposes slightly more surface
  bone_in: { diffusivity: 1.03, moistureStall: 0.98 },
  boneless: { diffusivity: 0.97, moistureStall: 1.04 },
  // Wet brine increases surface moisture & thermal mass -> slightly stronger evaporation
  wet_brined: { diffusivity: 0.97, moistureStall: 1.15 },
  dry_rub: { diffusivity: 1.02, moistureStall: 0.94 },
};

const WRAP_EVAP_FACTORS: Record<WrapStrategy, number> = {
  bare: 1.0,
  paper: 0.28,
  foil: 0.03,
};

const WRAP_HEAT_TRANSFER_BOOST: Record<WrapStrategy, number> = {
  bare: 1.0,
  paper: 1.08,
  foil: 1.20,
};

/**
 * Computes local boiling point of water (°F) as a function of elevation (ft).
 * Standard atmospheric lapse approximation: 212°F - 0.00184°F per foot.
 */
export function computeLocalBoilingPointF(altitudeFt: number): number {
  const safeAlt = Math.max(0, Number.isFinite(altitudeFt) ? altitudeFt : 0);
  return 212 - safeAlt * 0.00184;
}

/**
 * International Standard Atmosphere (ISA) barometric pressure / air density ratio (P / P0).
 * 1.000 at sea level, ~0.826 at 5,280 ft, ~0.688 at 10,000 ft.
 */
export function computeBarometricPressureRatio(altitudeFt: number): number {
  const safeAlt = Math.max(0, Number.isFinite(altitudeFt) ? altitudeFt : 0);
  return Math.pow(Math.max(0.2, 1 - 6.8756e-6 * safeAlt), 5.2559);
}

/**
 * Forced convection scales with air density (Re ~ rho -> h ~ P^0.65), while infrared
 * radiation from the pellet deflector (~35%) is unaffected by atmospheric pressure.
 */
export function computeAltitudeHeatTransferFactor(altitudeFt: number): number {
  const pressureRatio = computeBarometricPressureRatio(altitudeFt);
  return 0.35 + 0.65 * Math.pow(pressureRatio, 0.65);
}

/**
 * Magnus-Tetens saturation vapor pressure of water (kPa) at temperature (°F).
 */
export function computeSaturationVaporPressureKpa(tempF: number): number {
  const tc = (tempF - 32) * (5 / 9);
  return 0.61078 * Math.exp((17.27 * tc) / (tc + 237.3));
}

/**
 * Effective vapor pressure (kPa) inside the pellet smoker chamber from ambient RH,
 * wood-pellet combustion moisture (~1.5 kPa), and optional water pan (~3.8 kPa).
 */
export function computeChamberVaporPressureKpa(
  env: CookConfig['environment'],
  waterPan: boolean
): number {
  const rh = Math.min(100, Math.max(1, env.humidityPct)) / 100;
  const ambientSat = computeSaturationVaporPressureKpa(env.ambientTempF);
  // Warm air holds exponentially more moisture; water pan adds substantial chamber steam (~7.5 kPa)
  return rh * Math.max(ambientSat, 4.0) + 1.5 + (waterPan ? 7.5 : 0);
}

/**
 * Estimates dynamic wet-bulb / evaporative stall center (°F) based on pit dry-bulb temp,
 * barometric boiling point depression, and chamber moisture.
 */
export function computeEstimatedStallTempF(
  pitTempF: number,
  altitudeFt: number,
  env: CookConfig['environment'],
  waterPan: boolean
): number {
  const boilF = computeLocalBoilingPointF(altitudeFt);
  const eChamber = computeChamberVaporPressureKpa(env, waterPan);
  const raw =
    161.5 +
    0.14 * (pitTempF - 225) -
    0.45 * (212 - boilF) +
    1.2 * Math.min(6, Math.max(0, eChamber - 2.5));
  return Math.round(Math.max(146, Math.min(178, raw)) * 10) / 10;
}

/**
 * Computes recommended pull temperature (°F) based on cut and elevation.
 * At higher elevations (lower boiling point), collagen-heavy cuts are pulled slightly lower
 * (e.g. 203°F at sea level -> 199°F at ~5,200 ft) so free water does not flash-boil out
 * of muscle fibers before gelatinization completes.
 */
export function computeRecommendedPullTempF(cut: MeatCut, altitudeFt: number): number {
  const profile = CUT_PROFILES[cut];
  const boilF = computeLocalBoilingPointF(altitudeFt);

  if (!profile.isCollagenHeavy) {
    // Poultry food-safety floor must never drop below target pull temp
    return profile.seaLevelPullTempF;
  }

  const boilDepression = Math.max(0, 212 - boilF);
  const adjusted = profile.seaLevelPullTempF - boilDepression * 0.42;
  const maxSafeBelowBoil = Math.floor(boilF - 3);
  return Math.max(185, Math.min(profile.seaLevelPullTempF, Math.round(Math.min(adjusted, maxSafeBelowBoil))));
}

/**
 * Computes effective thermodynamic step parameters for a single 1-minute integration step.
 */
function computeStepDeltaTempF(params: {
  meatTempF: number;
  pitTempF: number;
  config: CookConfig;
  calibration: SmokerCalibration;
  isWrapped: boolean;
  activeWrap: WrapStrategy;
  stageMultiplier: number;
}): number {
  const { meatTempF, pitTempF, config, calibration, isWrapped, activeWrap, stageMultiplier } = params;
  const profile = CUT_PROFILES[config.cut];
  const attrMod = ATTRIBUTE_MODIFIERS[config.attribute] ?? { diffusivity: 1, moistureStall: 1 };

  const effectivePitF = pitTempF + (calibration.pitOffsetF || 0);
  const thermalGradient = Math.max(0, effectivePitF - meatTempF);
  if (thermalGradient <= 0.2) return 0;

  // 1. Non-linear Surface-Area-to-Volume mass scaling (W^(2/3))
  const safeWeight = Math.max(0.5, config.weightLb || profile.refWeightLb);
  const massScaling = Math.pow(safeWeight / profile.refWeightLb, 2 / 3);
  const saToVolumeRatio = profile.geometryFactor / massScaling;

  // 2. Environmental convective chamber loss + altitude air-density convection scaling
  const ambientDelta = Math.max(0, effectivePitF - config.environment.ambientTempF);
  const ambientPenalty = Math.max(0, (ambientDelta - 150) * 0.00025);
  const windPenalty = Math.min(0.08, Math.max(0, config.environment.windMph) * 0.0024);
  const envEfficiency = Math.max(0.88, Math.min(1.03, 1 - ambientPenalty - windPenalty));
  const altitudeHeatFactor = computeAltitudeHeatTransferFactor(config.environment.altitudeFt);

  // 3. Wrap radiation/conduction modifier
  const wrapStrategyApplied: WrapStrategy = isWrapped ? activeWrap : 'bare';
  const wrapHeatBoost = WRAP_HEAT_TRANSFER_BOOST[wrapStrategyApplied];
  const wrapEvapFactor = WRAP_EVAP_FACTORS[wrapStrategyApplied];

  // 4. Sensible + Radiative Heat Input Q_in (°F/min)
  const effectiveK =
    profile.baseK *
    saToVolumeRatio *
    attrMod.diffusivity *
    (calibration.thermalFactor || 1.0) *
    (calibration.convectionMultiplier || 1.12) *
    envEfficiency *
    altitudeHeatFactor *
    wrapHeatBoost *
    stageMultiplier;

  const qIn = effectiveK * thermalGradient;

  // 5. Psychrometric Evaporative Cooling Q_evap (°F/min) — true energy balance (Q_in - Q_evap)
  // Internal moisture expulsion peaks during myofibrillar shrinkage (~158–164°F, shifted lower at altitude)
  const boilF = computeLocalBoilingPointF(config.environment.altitudeFt);
  const pressureRatio = computeBarometricPressureRatio(config.environment.altitudeFt);
  const moisturePeakTempF = 160.5 - 0.35 * Math.max(0, 212 - boilF);

  const moistureRamp = Math.max(0, Math.min(1, (meatTempF - 138) / 14));
  const z = (meatTempF - moisturePeakTempF) / (meatTempF > moisturePeakTempF ? 10.5 : 8.5);
  const moistureEnvelope = Math.exp(-0.5 * z * z) * moistureRamp;

  // Vapor-pressure driving force amplified by thinner high-altitude air (1 / P_ratio)
  const surfaceTempEstF = Math.min(boilF - 1, meatTempF + Math.min(10, thermalGradient * 0.08));
  const eSurface = computeSaturationVaporPressureKpa(surfaceTempEstF);
  const eChamber = computeChamberVaporPressureKpa(config.environment, calibration.waterPan);
  const vaporDriveRatio = Math.max(0.2, (eSurface - eChamber) / (30.5 * pressureRatio));

  const airflowFactor = 1 + Math.min(0.14, Math.max(0, config.environment.windMph) * 0.005);

  const qEvap =
    0.145 *
    saToVolumeRatio *
    profile.stallIntensity *
    attrMod.moistureStall *
    moistureEnvelope *
    vaporDriveRatio *
    airflowFactor *
    wrapEvapFactor;

  // Higher pit temperatures naturally overpower Q_evap; floor at 22% of Q_in for numerical stability
  let netRate = Math.max(qIn * 0.22, qIn - qEvap);

  // Near-boiling asymptotic ceiling: approaching T_boil diverts heat into vigorous internal boiling
  if (meatTempF > boilF - 4) {
    const boilDrag = Math.max(0.22, (boilF - meatTempF + 1) / 5);
    netRate *= boilDrag;
  }

  return Math.max(0.012, netRate);
}

export function getStageForTemp(tempF: number, targetPullTempF: number): CookStage {
  if (tempF >= targetPullTempF) return 'rest';
  if (tempF < 160) return 'bark';
  if (tempF < 175) return 'stall';
  return 'push';
}

export function getPitTempAtTime(
  timestamp: number,
  defaultPitTempF: number,
  pitEvents: PitTempEvent[]
): number {
  if (!pitEvents || pitEvents.length === 0) return defaultPitTempF;
  let activePit = defaultPitTempF;
  for (const evt of pitEvents) {
    if (evt.timestamp <= timestamp) {
      activePit = evt.pitTempF;
    } else {
      break;
    }
  }
  return activePit;
}

/**
 * Estimates carryover temperature rise (°F) during the resting phase.
 */
export function estimateCarryoverF(
  config: CookConfig,
  pitTempAtPullF: number,
  wrapApplied: WrapStrategy
): number {
  const profile = CUT_PROFILES[config.cut];
  const gradient = Math.max(0, pitTempAtPullF - config.targetPullTempF);
  const weightFactor = Math.pow(Math.max(1, config.weightLb) / profile.refWeightLb, 0.28);
  const wrapRetention = wrapApplied === 'foil' ? 1.15 : wrapApplied === 'paper' ? 1.06 : 0.94;
  const raw = gradient * profile.carryoverFactor * weightFactor * wrapRetention;
  return Math.round(Math.max(1.5, Math.min(11, raw)) * 10) / 10;
}

/**
 * Extracts the tracked meat temperature series from multi-probe logs.
 * Supports either tracking the Primary probe or the Coldest active probe.
 */
export function extractTrackedSeries(
  logs: TelemetryLog[],
  probes: ProbeDefinition[],
  mode: ProbeTrackingMode
): { timestamp: number; tempF: number }[] {
  if (!logs || logs.length === 0) return [];
  const sorted = [...logs].sort((a, b) => a.timestamp - b.timestamp);
  const primaryId = probes.find((p) => p.isPrimary)?.id ?? probes[0]?.id ?? 'probe-1';

  if (mode === 'primary' || probes.length <= 1) {
    const primaryLogs = sorted.filter((l) => l.probeId === primaryId);
    const source = primaryLogs.length > 0 ? primaryLogs : sorted;
    return deduplicateByTimestamp(source.map((l) => ({ timestamp: l.timestamp, tempF: l.tempF })));
  }

  // 'coldest' mode: track the latest known temp of each probe at every log event and pick the minimum
  const latestByProbe = new Map<string, number>();
  const series: { timestamp: number; tempF: number }[] = [];
  for (const log of sorted) {
    latestByProbe.set(log.probeId, log.tempF);
    let minTemp = Infinity;
    for (const val of latestByProbe.values()) {
      if (val < minTemp) minTemp = val;
    }
    if (Number.isFinite(minTemp)) {
      series.push({ timestamp: log.timestamp, tempF: minTemp });
    }
  }
  return deduplicateByTimestamp(series);
}

function deduplicateByTimestamp(points: { timestamp: number; tempF: number }[]): { timestamp: number; tempF: number }[] {
  const out: { timestamp: number; tempF: number }[] = [];
  for (const pt of points) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.timestamp - pt.timestamp) < 10_000) {
      out[out.length - 1] = pt;
    } else {
      out.push(pt);
    }
  }
  return out;
}

interface CalibratedMultipliers {
  overall: number;
  bark: number;
  stall: number;
  push: number;
}

/**
 * Bayesian shrinkage calibration comparing observed probe intervals against forward physics predictions.
 * Separately calibrates Stage 1 (<160°F), Stage 2 (160–175°F), and Stage 3 (175°F+) while sharing
 * global thermal diffusivity information via a shrinkage prior.
 */
function calibrateFromObservations(
  cook: ActiveCook,
  series: { timestamp: number; tempF: number }[],
  sortedPitEvents: PitTempEvent[]
): CalibratedMultipliers {
  if (series.length === 0) {
    return { overall: 1, bark: 1, stall: 1, push: 1 };
  }

  // Build intervals starting from cook start (or first log if log precedes start)
  const points: { timestamp: number; tempF: number }[] =
    series[0].timestamp > cook.startedAt + 60_000
      ? [{ timestamp: cook.startedAt, tempF: cook.config.startingTempF }, ...series]
      : series;

  if (points.length < 2) {
    return { overall: 1, bark: 1, stall: 1, push: 1 };
  }

  let totalObsDelta = 0;
  let totalPredDelta = 0;
  const stageObs: Record<'bark' | 'stall' | 'push', number> = { bark: 0, stall: 0, push: 0 };
  const stagePred: Record<'bark' | 'stall' | 'push', number> = { bark: 0, stall: 0, push: 0 };

  const intervalCount = points.length - 1;
  for (let i = 0; i < intervalCount; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dtMinutes = (p1.timestamp - p0.timestamp) / 60_000;
    if (dtMinutes < 2) continue;

    // Simulate baseline forward physics over this exact observed time interval
    let simTemp = p0.tempF;
    const steps = Math.max(1, Math.round(dtMinutes));
    const stepMinutes = dtMinutes / steps;
    let simDeltaTotal = 0;

    for (let s = 0; s < steps; s++) {
      const tMs = p0.timestamp + (s + 0.5) * stepMinutes * 60_000;
      const pitAtStep = getPitTempAtTime(tMs, cook.config.pitTempF, sortedPitEvents);
      const isWrapped = determineWrappedAtStep(cook, simTemp, tMs);
      const activeWrap = isWrapped ? cook.actualWrap?.strategy ?? cook.config.wrapStrategy : 'bare';

      const rate = computeStepDeltaTempF({
        meatTempF: simTemp,
        pitTempF: pitAtStep,
        config: cook.config,
        calibration: cook.calibrationSnapshot,
        isWrapped,
        activeWrap,
        stageMultiplier: 1.0,
      });
      const stepDelta = rate * stepMinutes;
      simTemp += stepDelta;
      simDeltaTotal += stepDelta;
    }

    const obsDelta = p1.tempF - p0.tempF;
    if (simDeltaTotal <= 0.05) continue;

    // Recency weight: later intervals carry stronger Bayesian signal
    const recencyWeight = 0.75 + 0.5 * ((i + 1) / intervalCount);
    const clampedObs = Math.max(0.05, obsDelta);

    totalObsDelta += clampedObs * recencyWeight;
    totalPredDelta += simDeltaTotal * recencyWeight;

    const midTemp = (p0.tempF + p1.tempF) / 2;
    const stageKey: 'bark' | 'stall' | 'push' =
      midTemp < 160 ? 'bark' : midTemp < 175 ? 'stall' : 'push';

    stageObs[stageKey] += clampedObs * recencyWeight;
    stagePred[stageKey] += simDeltaTotal * recencyWeight;
  }

  // Bayesian conjugate-like shrinkage towards prior = 1.0
  // Prior pseudo-count prevents wild swings from a single noisy 5-minute probe spike
  const priorStrength = 8.0; // equivalent to ~8°F of predicted rise
  const overallRaw =
    (priorStrength * 1.0 + totalObsDelta) / (priorStrength + totalPredDelta);
  const overall = clampMultiplier(overallRaw);

  const stageShrink = (key: 'bark' | 'stall' | 'push') => {
    const stagePrior = 6.0;
    // Shrink each stage toward the global observed posterior `overall`
    const raw = (stagePrior * overall + stageObs[key]) / (stagePrior + stagePred[key]);
    return clampMultiplier(raw);
  };

  return {
    overall,
    bark: stageShrink('bark'),
    stall: stageShrink('stall'),
    push: stageShrink('push'),
  };
}

function clampMultiplier(val: number): number {
  return Math.max(0.45, Math.min(2.2, Math.round(val * 1000) / 1000));
}

function determineWrappedAtStep(
  cook: { config: CookConfig; actualWrap?: WrapEvent },
  meatTempF: number,
  tMs: number
): boolean {
  if (cook.actualWrap) {
    if (cook.actualWrap.strategy === 'bare') return false;
    return tMs >= cook.actualWrap.timestamp;
  }
  if (cook.config.wrapStrategy === 'bare') return false;
  return meatTempF >= cook.config.wrapTriggerTempF;
}

/**
 * Full thermodynamic cook prediction with real-time Bayesian recalibration.
 */
export function predictCook(cook: ActiveCook, nowMs: number = Date.now()): CookPrediction {
  const sortedPitEvents = [...(cook.pitEvents || [])].sort((a, b) => a.timestamp - b.timestamp);
  const series = extractTrackedSeries(cook.logs, cook.probes, cook.trackingMode);
  const multipliers = calibrateFromObservations(cook, series, sortedPitEvents);

  const latestPoint = series.length > 0 ? series[series.length - 1] : null;
  const anchorTime = latestPoint ? latestPoint.timestamp : cook.startedAt;
  const anchorTemp = latestPoint ? latestPoint.tempF : cook.config.startingTempF;
  const currentPitTempF = getPitTempAtTime(
    Math.max(nowMs, anchorTime),
    cook.config.pitTempF,
    sortedPitEvents
  );

  const boilF = computeLocalBoilingPointF(cook.config.environment.altitudeFt);
  const recPullF = computeRecommendedPullTempF(cook.config.cut, cook.config.environment.altitudeFt);
  const targetPullTempF = cook.config.targetPullTempF;

  const projectedCurve: CurvePoint[] = [
    {
      timestamp: anchorTime,
      tempF: anchorTemp,
      stage: getStageForTemp(anchorTemp, targetPullTempF),
    },
  ];

  let simTemp = anchorTemp;
  let simTime = anchorTime;
  let barkEndAt = anchorTemp >= 160 ? anchorTime : 0;
  let stallEndAt = anchorTemp >= 175 ? anchorTime : 0;

  const maxMinutes = 36 * 60; // safety cap at 36 hours
  let minutes = 0;

  while (simTemp < targetPullTempF && minutes < maxMinutes) {
    minutes += 1;
    simTime += 60_000;

    const stage = getStageForTemp(simTemp, targetPullTempF);
    const stageMult =
      stage === 'bark'
        ? multipliers.bark
        : stage === 'stall'
          ? multipliers.stall
          : multipliers.push;

    const pitAtStep = getPitTempAtTime(simTime, cook.config.pitTempF, sortedPitEvents);
    const isWrapped = determineWrappedAtStep(cook, simTemp, simTime);
    const activeWrap = isWrapped ? cook.actualWrap?.strategy ?? cook.config.wrapStrategy : 'bare';

    const dT = computeStepDeltaTempF({
      meatTempF: simTemp,
      pitTempF: pitAtStep,
      config: cook.config,
      calibration: cook.calibrationSnapshot,
      isWrapped,
      activeWrap,
      stageMultiplier: stageMult,
    });

    simTemp = Math.min(targetPullTempF, simTemp + dT);

    if (!barkEndAt && simTemp >= 160) {
      barkEndAt = simTime;
    }
    if (!stallEndAt && simTemp >= 175) {
      stallEndAt = simTime;
    }

    // Store curve points every 5 minutes (plus final target point) to keep SVG rendering crisp & fast
    if (minutes % 5 === 0 || simTemp >= targetPullTempF) {
      projectedCurve.push({
        timestamp: simTime,
        tempF: Math.round(simTemp * 10) / 10,
        stage: getStageForTemp(simTemp, targetPullTempF),
      });
    }
  }

  const projectedPullAt = simTemp >= targetPullTempF ? simTime : anchorTime + maxMinutes * 60_000;
  if (!barkEndAt) barkEndAt = projectedPullAt;
  if (!stallEndAt) stallEndAt = projectedPullAt;

  const finalWrap = cook.actualWrap?.strategy ?? cook.config.wrapStrategy;
  const carryoverEstimateF = estimateCarryoverF(cook.config, currentPitTempF, finalWrap);
  const estimatedPeakTempF = Math.round((targetPullTempF + carryoverEstimateF) * 10) / 10;
  const projectedCompletionAt = projectedPullAt + Math.max(0, cook.config.restMinutes) * 60_000;

  // Estimate current temperature by advancing along curve up to `nowMs` if `nowMs > anchorTime`
  let currentTempF = anchorTemp;
  if (nowMs > anchorTime && projectedCurve.length > 1) {
    if (nowMs >= projectedPullAt) {
      currentTempF = targetPullTempF;
    } else {
      for (let i = 0; i < projectedCurve.length - 1; i++) {
        const a = projectedCurve[i];
        const b = projectedCurve[i + 1];
        if (nowMs >= a.timestamp && nowMs <= b.timestamp) {
          const frac = (nowMs - a.timestamp) / Math.max(1, b.timestamp - a.timestamp);
          currentTempF = Math.round((a.tempF + frac * (b.tempF - a.tempF)) * 10) / 10;
          break;
        }
      }
    }
  }

  const currentStage = getStageForTemp(currentTempF, targetPullTempF);
  let nextStageLabel = 'NEXT: BARK FORMATION';
  let nextStageTargetAt = barkEndAt;
  let nextStageTargetTempF = Math.min(160, targetPullTempF);

  if (currentStage === 'bark') {
    nextStageLabel = 'NEXT: BARK FORMATION';
    nextStageTargetAt = Math.min(barkEndAt, projectedPullAt);
    nextStageTargetTempF = Math.min(160, targetPullTempF);
  } else if (currentStage === 'stall') {
    nextStageLabel =
      cook.config.wrapStrategy === 'bare' || cook.actualWrap
        ? 'NEXT: CLEAR THE STALL'
        : 'NEXT: THE STALL / WRAP';
    nextStageTargetAt = Math.min(stallEndAt, projectedPullAt);
    nextStageTargetTempF = Math.min(175, targetPullTempF);
  } else if (currentStage === 'push') {
    nextStageLabel = 'NEXT: FINAL PUSH / RENDER';
    nextStageTargetAt = projectedPullAt;
    nextStageTargetTempF = targetPullTempF;
  } else {
    nextStageLabel = 'RESTING / CARRYOVER';
    nextStageTargetAt = projectedCompletionAt;
    nextStageTargetTempF = targetPullTempF;
  }

  const pctDiff = Math.round((multipliers.overall - 1) * 100);
  const modelDeltaLabel =
    series.length < 2
      ? 'BASELINE MODEL'
      : Math.abs(pctDiff) <= 3
        ? 'ON TRACK'
        : pctDiff > 0
          ? `+${pctDiff}% FASTER`
          : `${pctDiff}% SLOWER`;

  const airDensityPct = Math.round(
    computeBarometricPressureRatio(cook.config.environment.altitudeFt) * 100
  );
  const estimatedStallTempF = computeEstimatedStallTempF(
    currentPitTempF,
    cook.config.environment.altitudeFt,
    cook.config.environment,
    cook.calibrationSnapshot.waterPan
  );
  const profile = CUT_PROFILES[cook.config.cut];
  const boilingPointWarning =
    profile.isCollagenHeavy && targetPullTempF > boilF - 2
      ? `Target is within 2°F of local boiling point (${boilF.toFixed(1)}°F) — meat risks drying out. Pull lower & extend rest hold.`
      : null;

  return {
    localBoilingPointF: Math.round(boilF * 10) / 10,
    recommendedPullTempF: recPullF,
    currentTempF,
    currentPitTempF,
    currentStage,
    nextStageLabel,
    nextStageTargetAt,
    nextStageTargetTempF,
    projectedPullAt,
    projectedCompletionAt,
    carryoverEstimateF,
    estimatedPeakTempF,
    barkEndAt,
    stallEndAt,
    wrapThresholdTempF: cook.config.wrapTriggerTempF,
    observedDiffusivityRatio: multipliers.overall,
    stageMultipliers: {
      bark: multipliers.bark,
      stall: multipliers.stall,
      push: multipliers.push,
    },
    modelDeltaLabel,
    projectedCurve,
    airDensityPct,
    estimatedStallTempF,
    boilingPointWarning,
  };
}

/**
 * Convenience helper for live config preview before starting a cook.
 */
export function previewConfigPrediction(
  config: CookConfig,
  calibration: SmokerCalibration = DEFAULT_CALIBRATION,
  nowMs: number = Date.now()
): CookPrediction {
  const syntheticCook: ActiveCook = {
    id: 'preview',
    config,
    startedAt: nowMs,
    probes: [{ id: 'probe-1', name: 'Probe 1', color: '#FFFFFF', isPrimary: true }],
    trackingMode: 'primary',
    logs: [],
    pitEvents: [{ timestamp: nowMs, pitTempF: config.pitTempF }],
    calibrationSnapshot: calibration,
  };
  return predictCook(syntheticCook, nowMs);
}
