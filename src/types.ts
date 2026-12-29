export type MeatCategory = 'beef' | 'pork' | 'poultry';

export type MeatCut =
  | 'full_packer'
  | 'flat_only'
  | 'plate_ribs'
  | 'rib_roast'
  | 'picanha'
  | 'beef_tenderloin'
  | 'tri_tip'
  | 'thick_steak'
  | 'chuck_roast'
  | 'shoulder_butt'
  | 'st_louis'
  | 'baby_back'
  | 'whole_turkey'
  | 'spatchcock'
  | 'whole_chicken';

export type BeefDoneness = 'rare' | 'medium_rare' | 'medium' | 'medium_well';

export type SearMethod = 'gas_grill' | 'cast_iron' | 'oven';

export type CutAttribute =
  | 'prime'
  | 'choice'
  | 'select'
  | 'bone_in'
  | 'boneless'
  | 'wet_brined'
  | 'dry_rub';

export type WrapStrategy = 'bare' | 'paper' | 'foil';

export type GeometryArchetype = 'compact' | 'cylinder' | 'slab' | 'spatchcocked';

export type SurfacePrep = 'none' | 'dry_brine' | 'wet_brine';

export interface CollagenTenderWindow {
  checkStartF: number;
  peakTenderF: number;
  ceilingF: number;
}

export type ProbeTrackingMode = 'primary' | 'coldest';

export interface EnvironmentConditions {
  altitudeFt: number;
  humidityPct: number;
  windMph: number;
  ambientTempF: number;
  syncedAt?: number;
  locationLabel?: string;
}

export interface CookConfig {
  category: MeatCategory;
  cut: MeatCut;
  attribute: CutAttribute;
  wrapStrategy: WrapStrategy;
  weightLb: number;
  pitTempF: number;
  startingTempF: number;
  restMinutes: number;
  wrapTriggerTempF: number;
  environment: EnvironmentConditions;
  targetPullTempF: number;
  thicknessIn?: number;
  startTempF?: number;
  surfacePrep?: SurfacePrep;
  doneness?: BeefDoneness;
  reverseSear?: boolean;
  searMethod?: SearMethod;
  searMinutes?: number;
}

export interface CookPreset {
  id: string;
  name: string;
  config: CookConfig;
  createdAt: number;
}

export interface SmokerCalibration {
  smokerName: string;
  pitOffsetF: number;
  thermalFactor: number;
  waterPan: boolean;
  convectionMultiplier: number;
  presets: CookPreset[];
}

export interface ProbeDefinition {
  id: string;
  name: string;
  color: string;
  isPrimary: boolean;
}

export interface TelemetryLog {
  id: string;
  timestamp: number;
  probeId: string;
  tempF: number;
  pitTempF?: number;
}

export interface PitTempEvent {
  timestamp: number;
  pitTempF: number;
}

export interface WrapEvent {
  timestamp: number;
  strategy: WrapStrategy;
}

export interface ActiveCook {
  id: string;
  config: CookConfig;
  startedAt: number;
  probes: ProbeDefinition[];
  trackingMode: ProbeTrackingMode;
  logs: TelemetryLog[];
  pitEvents: PitTempEvent[];
  actualWrap?: WrapEvent;
  calibrationSnapshot: SmokerCalibration;
}

export interface ArchivedCook {
  id: string;
  startedAt: number;
  finishedAt: number;
  durationHours: number;
  config: CookConfig;
  probes: ProbeDefinition[];
  logs: TelemetryLog[];
  pitEvents: PitTempEvent[];
  actualWrap?: WrapEvent;
  finalPullTempF: number;
  projectedServeAt: number;
  restMinutes: number;
  carryoverEstimateF: number;
  notes: string;
  observedDiffusivityRatio: number;
}

export type CookStage = 'bark' | 'stall' | 'push' | 'rest' | 'sear' | 'complete';

export interface CurvePoint {
  timestamp: number;
  tempF: number;
  stage: CookStage;
}

export interface CookPrediction {
  localBoilingPointF: number;
  recommendedPullTempF: number;
  currentTempF: number;
  currentPitTempF: number;
  currentStage: CookStage;
  nextStageLabel: string;
  nextStageTargetAt: number;
  nextStageTargetTempF: number;
  projectedPullAt: number;
  projectedSearAt?: number;
  projectedCompletionAt: number;
  carryoverEstimateF: number;
  searPulseF?: number;
  donenessTargetFinalF?: number;
  estimatedPeakTempF: number;
  barkEndAt: number;
  stallEndAt: number;
  wrapThresholdTempF: number;
  observedDiffusivityRatio: number;
  stageMultipliers: {
    bark: number;
    stall: number;
    push: number;
  };
  modelDeltaLabel: string;
  projectedCurve: CurvePoint[];
  airDensityPct: number;
  estimatedStallTempF: number;
  boilingPointWarning: string | null;
  estimatedThicknessIn: number;
  effectiveStartTempF: number;
  collagenTenderWindow: CollagenTenderWindow | null;
}
