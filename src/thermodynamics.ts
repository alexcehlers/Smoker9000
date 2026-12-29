import { DEFAULT_CALIBRATION } from './storage';
import type {
  ActiveCook,
  BeefDoneness,
  CollagenTenderWindow,
  CookConfig,
  CookPrediction,
  CookStage,
  CurvePoint,
  CutAttribute,
  GeometryArchetype,
  MeatCategory,
  MeatCut,
  PitTempEvent,
  ProbeDefinition,
  ProbeTrackingMode,
  SearMethod,
  SmokerCalibration,
  SurfacePrep,
  TelemetryLog,
  WrapEvent,
  WrapStrategy,
} from './types';

export interface CutProfile {
  cut: MeatCut;
  category: MeatCategory;
  label: string;
  shortLabel: string;
  archetype: GeometryArchetype;
  defaultWeightLb: number;
  refWeightLb: number;
  refThicknessIn: number;
  thicknessExponent: number;
  boneShieldingFactor: number;
  defaultBoneIn: boolean;
  defaultPitTempF: number;
  seaLevelPullTempF: number;
  isCollagenHeavy: boolean;
  geometryFactor: number;
  baseK: number; // °F/min per °F gradient at reference weight/thickness before env/convection
  stallIntensity: number; // 0..1.4 evaporative moisture coefficient
  defaultRestMinutes: number;
  defaultSearMinutes?: number;
  defaultReverseSear?: boolean;
  carryoverFactor: number;
  defaultWrap: WrapStrategy;
  supportedAttributes?: CutAttribute[];
}

export const CUT_PROFILES: Record<MeatCut, CutProfile> = {
  full_packer: {
    cut: 'full_packer',
    category: 'beef',
    label: 'FULL PACKER',
    shortLabel: 'PACKER BRISKET',
    archetype: 'slab',
    defaultWeightLb: 14,
    refWeightLb: 14,
    refThicknessIn: 2.6,
    thicknessExponent: 0.31,
    boneShieldingFactor: 1.0,
    defaultBoneIn: false,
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
    archetype: 'slab',
    defaultWeightLb: 6.5,
    refWeightLb: 6.5,
    refThicknessIn: 1.8,
    thicknessExponent: 0.28,
    boneShieldingFactor: 1.0,
    defaultBoneIn: false,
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
    archetype: 'slab',
    defaultWeightLb: 5.5,
    refWeightLb: 5.5,
    refThicknessIn: 2.1,
    thicknessExponent: 0.25,
    boneShieldingFactor: 0.92,
    defaultBoneIn: true,
    defaultPitTempF: 250,
    seaLevelPullTempF: 203,
    isCollagenHeavy: true,
    geometryFactor: 1.18,
    baseK: 0.0040,
    stallIntensity: 0.88,
    defaultRestMinutes: 45,
    carryoverFactor: 0.04,
    defaultWrap: 'bare',
  },
  rib_roast: {
    cut: 'rib_roast',
    category: 'beef',
    label: 'RIB ROAST / PRIME RIB',
    shortLabel: 'RIB ROAST',
    archetype: 'cylinder',
    defaultWeightLb: 9.0,
    refWeightLb: 9.0,
    refThicknessIn: 5.2,
    thicknessExponent: 0.33,
    boneShieldingFactor: 0.91,
    defaultBoneIn: false,
    defaultPitTempF: 250,
    seaLevelPullTempF: 121,
    isCollagenHeavy: false,
    geometryFactor: 0.95,
    baseK: 0.0036,
    stallIntensity: 0.16,
    defaultRestMinutes: 35,
    defaultSearMinutes: 10,
    defaultReverseSear: true,
    carryoverFactor: 0.072,
    defaultWrap: 'bare',
    supportedAttributes: ['prime', 'choice', 'select', 'bone_in', 'boneless', 'dry_rub'],
  },
  picanha: {
    cut: 'picanha',
    category: 'beef',
    label: 'PICANHA',
    shortLabel: 'PICANHA',
    archetype: 'slab',
    defaultWeightLb: 4.0,
    refWeightLb: 4.0,
    refThicknessIn: 2.6,
    thicknessExponent: 0.28,
    boneShieldingFactor: 1.0,
    defaultBoneIn: false,
    defaultPitTempF: 225,
    seaLevelPullTempF: 123,
    isCollagenHeavy: false,
    geometryFactor: 1.28,
    baseK: 0.0044,
    stallIntensity: 0.16,
    defaultRestMinutes: 20,
    defaultSearMinutes: 6,
    defaultReverseSear: true,
    carryoverFactor: 0.048,
    defaultWrap: 'bare',
    supportedAttributes: ['prime', 'choice', 'select', 'dry_rub'],
  },
  beef_tenderloin: {
    cut: 'beef_tenderloin',
    category: 'beef',
    label: 'BEEF TENDERLOIN',
    shortLabel: 'TENDERLOIN',
    archetype: 'cylinder',
    defaultWeightLb: 3.5,
    refWeightLb: 3.5,
    refThicknessIn: 3.0,
    thicknessExponent: 0.30,
    boneShieldingFactor: 1.0,
    defaultBoneIn: false,
    defaultPitTempF: 225,
    seaLevelPullTempF: 121,
    isCollagenHeavy: false,
    geometryFactor: 1.45,
    baseK: 0.0050,
    stallIntensity: 0.14,
    defaultRestMinutes: 15,
    defaultSearMinutes: 6,
    defaultReverseSear: true,
    carryoverFactor: 0.046,
    defaultWrap: 'bare',
    supportedAttributes: ['prime', 'choice', 'select', 'dry_rub'],
  },
  tri_tip: {
    cut: 'tri_tip',
    category: 'beef',
    label: 'TRI-TIP',
    shortLabel: 'TRI-TIP',
    archetype: 'slab',
    defaultWeightLb: 3.0,
    refWeightLb: 3.0,
    refThicknessIn: 2.2,
    thicknessExponent: 0.27,
    boneShieldingFactor: 1.0,
    defaultBoneIn: false,
    defaultPitTempF: 225,
    seaLevelPullTempF: 123,
    isCollagenHeavy: false,
    geometryFactor: 1.42,
    baseK: 0.0048,
    stallIntensity: 0.15,
    defaultRestMinutes: 15,
    defaultSearMinutes: 5,
    defaultReverseSear: true,
    carryoverFactor: 0.042,
    defaultWrap: 'bare',
    supportedAttributes: ['prime', 'choice', 'select', 'dry_rub'],
  },
  thick_steak: {
    cut: 'thick_steak',
    category: 'beef',
    label: 'THICK STEAK / TOMAHAWK',
    shortLabel: 'THICK STEAK',
    archetype: 'slab',
    defaultWeightLb: 2.2,
    refWeightLb: 2.2,
    refThicknessIn: 2.0,
    thicknessExponent: 0.26,
    boneShieldingFactor: 0.94,
    defaultBoneIn: false,
    defaultPitTempF: 225,
    seaLevelPullTempF: 123,
    isCollagenHeavy: false,
    geometryFactor: 1.65,
    baseK: 0.0054,
    stallIntensity: 0.12,
    defaultRestMinutes: 10,
    defaultSearMinutes: 4,
    defaultReverseSear: true,
    carryoverFactor: 0.034,
    defaultWrap: 'bare',
    supportedAttributes: ['prime', 'choice', 'select', 'bone_in', 'boneless', 'dry_rub'],
  },
  chuck_roast: {
    cut: 'chuck_roast',
    category: 'beef',
    label: 'CHUCK ROAST',
    shortLabel: 'CHUCK ROAST',
    archetype: 'compact',
    defaultWeightLb: 4.0,
    refWeightLb: 4.0,
    refThicknessIn: 3.2,
    thicknessExponent: 0.32,
    boneShieldingFactor: 1.0,
    defaultBoneIn: false,
    defaultPitTempF: 250,
    seaLevelPullTempF: 203,
    isCollagenHeavy: true,
    geometryFactor: 1.12,
    baseK: 0.0044,
    stallIntensity: 1.15,
    defaultRestMinutes: 45,
    carryoverFactor: 0.045,
    defaultWrap: 'foil',
    supportedAttributes: ['prime', 'choice', 'select', 'dry_rub'],
  },
  shoulder_butt: {
    cut: 'shoulder_butt',
    category: 'pork',
    label: 'SHOULDER / BUTT',
    shortLabel: 'PORK BUTT',
    archetype: 'compact',
    defaultWeightLb: 9,
    refWeightLb: 9,
    refThicknessIn: 4.5,
    thicknessExponent: 0.33,
    boneShieldingFactor: 0.91,
    defaultBoneIn: false,
    defaultPitTempF: 225,
    seaLevelPullTempF: 203,
    isCollagenHeavy: true,
    geometryFactor: 0.88,
    baseK: 0.0048,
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
    archetype: 'slab',
    defaultWeightLb: 3.2,
    refWeightLb: 3.2,
    refThicknessIn: 1.15,
    thicknessExponent: 0.22,
    boneShieldingFactor: 0.93,
    defaultBoneIn: false,
    defaultPitTempF: 250,
    seaLevelPullTempF: 200,
    isCollagenHeavy: true,
    geometryFactor: 1.65,
    baseK: 0.0029,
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
    archetype: 'cylinder',
    defaultWeightLb: 2.5,
    refWeightLb: 2.5,
    refThicknessIn: 1.35,
    thicknessExponent: 0.24,
    boneShieldingFactor: 0.94,
    defaultBoneIn: false,
    defaultPitTempF: 250,
    seaLevelPullTempF: 198,
    isCollagenHeavy: true,
    geometryFactor: 1.78,
    baseK: 0.0031,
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
    archetype: 'compact',
    defaultWeightLb: 14,
    refWeightLb: 14,
    refThicknessIn: 4.8,
    thicknessExponent: 0.33,
    boneShieldingFactor: 0.94,
    defaultBoneIn: true,
    defaultPitTempF: 300,
    seaLevelPullTempF: 162,
    isCollagenHeavy: false,
    geometryFactor: 1.05,
    baseK: 0.0032,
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
    archetype: 'spatchcocked',
    defaultWeightLb: 12,
    refWeightLb: 12,
    refThicknessIn: 2.2,
    thicknessExponent: 0.28,
    boneShieldingFactor: 0.96,
    defaultBoneIn: true,
    defaultPitTempF: 325,
    seaLevelPullTempF: 164,
    isCollagenHeavy: false,
    geometryFactor: 1.48,
    baseK: 0.0038,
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
    archetype: 'compact',
    defaultWeightLb: 4.5,
    refWeightLb: 4.5,
    refThicknessIn: 3.2,
    thicknessExponent: 0.33,
    boneShieldingFactor: 0.95,
    defaultBoneIn: true,
    defaultPitTempF: 325,
    seaLevelPullTempF: 163,
    isCollagenHeavy: false,
    geometryFactor: 1.38,
    baseK: 0.0048,
    stallIntensity: 0.26,
    defaultRestMinutes: 15,
    carryoverFactor: 0.03,
    defaultWrap: 'bare',
  },
};

export const CUTS_BY_CATEGORY: Record<MeatCategory, MeatCut[]> = {
  beef: [
    'full_packer',
    'flat_only',
    'plate_ribs',
    'chuck_roast',
    'rib_roast',
    'picanha',
    'beef_tenderloin',
    'tri_tip',
    'thick_steak',
  ],
  pork: ['shoulder_butt', 'st_louis', 'baby_back'],
  poultry: ['whole_turkey', 'spatchcock', 'whole_chicken'],
};

export const ATTRIBUTE_LABELS: Record<CutAttribute, string> = {
  prime: 'PRIME / HIGH FAT',
  choice: 'CHOICE / MED FAT',
  select: 'SELECT / LEAN',
  bone_in: 'BONE-IN',
  boneless: 'BONELESS',
  wet_brined: 'WET BRINED',
  dry_rub: 'DRY RUB',
};

export const DONENESS_FINAL_TEMPS_F: Record<BeefDoneness, number> = {
  rare: 125,
  medium_rare: 132,
  medium: 140,
  medium_well: 150,
};

export function getAttributeOptionsForCut(cut: MeatCut): {
  title: string;
  options: { value: CutAttribute; label: string }[];
} {
  const profile = CUT_PROFILES[cut];
  if (profile.supportedAttributes && profile.supportedAttributes.length > 0) {
    return {
      title: profile.category === 'beef' ? 'USDA GRADE & PREP' : ATTRIBUTES_BY_CATEGORY[profile.category].title,
      options: profile.supportedAttributes.map((value) => ({
        value,
        label: ATTRIBUTE_LABELS[value],
      })),
    };
  }
  return ATTRIBUTES_BY_CATEGORY[profile.category];
}

export function isNonCollagenBeefCut(cut: MeatCut): boolean {
  const profile = CUT_PROFILES[cut];
  return profile.category === 'beef' && !profile.isCollagenHeavy;
}

/**
 * Returns true when the cut already exposes wet_brined / dry_rub treatment toggles
 * in section 3, making surfacePrep derived rather than independently edited.
 */
export function hasTreatmentAttribute(cut: MeatCut): boolean {
  const options = getAttributeOptionsForCut(cut).options;
  return options.some((opt) => opt.value === 'wet_brined') && options.some((opt) => opt.value === 'dry_rub');
}

/**
 * Single source of truth for effective surface prep (prevents contradictory
 * poultry treatment vs surfacePrep values).
 */
export function resolveEffectiveSurfacePrep(
  config: Pick<CookConfig, 'cut' | 'attribute' | 'surfacePrep'>
): SurfacePrep {
  if (hasTreatmentAttribute(config.cut)) {
    if (config.attribute === 'wet_brined') return 'wet_brine';
    if (config.attribute === 'dry_rub') return 'dry_brine';
  }
  return config.surfacePrep ?? 'none';
}

export function getProbeQuickLabels(category: MeatCategory): string[] {
  switch (category) {
    case 'beef':
      return ['Flat', 'Point', 'Center', 'End'];
    case 'pork':
      return ['Center', 'Bone'];
    case 'poultry':
      return ['Breast', 'Thigh'];
  }
}

export function getDonenessTargetFinalF(cut: MeatCut, doneness?: BeefDoneness): number {
  const d = doneness ?? 'medium_rare';
  if (cut === 'beef_tenderloin' && d === 'medium_rare') {
    return 130;
  }
  return DONENESS_FINAL_TEMPS_F[d];
}

export const SEAR_METHOD_LABELS: Record<SearMethod, string> = {
  gas_grill: 'Gas Grill',
  cast_iron: 'Cast Iron',
  oven: '500°F Oven',
};

export const SEAR_METHOD_OPTIONS: { id: SearMethod; label: string }[] = [
  { id: 'gas_grill', label: 'GAS GRILL' },
  { id: 'cast_iron', label: 'CAST IRON' },
  { id: 'oven', label: '500°F OVEN' },
];

const RECOMMENDED_SEAR_MINUTES: Partial<Record<MeatCut, Record<SearMethod, number>>> = {
  rib_roast: { gas_grill: 5, cast_iron: 5, oven: 10 },
  picanha: { gas_grill: 5, cast_iron: 4, oven: 8 },
  beef_tenderloin: { gas_grill: 4, cast_iron: 4, oven: 8 },
  tri_tip: { gas_grill: 5, cast_iron: 4, oven: 7 },
  thick_steak: { gas_grill: 4, cast_iron: 3, oven: 6 },
};

export function getDefaultSearMethod(cut: MeatCut): SearMethod {
  return cut === 'rib_roast' ? 'oven' : 'gas_grill';
}

export function getRecommendedSearMinutes(cut: MeatCut, method: SearMethod): number {
  return RECOMMENDED_SEAR_MINUTES[cut]?.[method] ?? CUT_PROFILES[cut].defaultSearMinutes ?? 5;
}

export function resolveReverseSear(config: CookConfig): {
  enabled: boolean;
  searMinutes: number;
  method: SearMethod;
} {
  const profile = CUT_PROFILES[config.cut];
  const method = config.searMethod ?? getDefaultSearMethod(config.cut);
  if (isNonCollagenBeefCut(config.cut)) {
    const enabled = config.reverseSear ?? (profile.defaultReverseSear ?? true);
    const searMinutes = enabled
      ? Math.max(0, Math.round(config.searMinutes ?? getRecommendedSearMinutes(config.cut, method)))
      : 0;
    return { enabled: enabled && searMinutes > 0, searMinutes, method };
  }
  const enabled = Boolean(config.reverseSear) && (config.searMinutes ?? 0) > 0;
  return {
    enabled,
    searMinutes: enabled ? Math.max(0, Math.round(config.searMinutes ?? 0)) : 0,
    method,
  };
}

/**
 * Estimates additional internal temperature pulse (°F) during high-heat reverse sear.
 * Scales by cut thickness, sear method intensity, and sear duration.
 */
export function computeSearPulseF(
  cut: MeatCut,
  thicknessIn?: number,
  reverseSear?: boolean,
  searMethod?: SearMethod,
  searMinutes?: number
): number {
  if (!isNonCollagenBeefCut(cut) || reverseSear === false) return 0;
  const L = thicknessIn ?? CUT_PROFILES[cut].refThicknessIn;
  const base = Math.max(2, Math.min(6, 6.9 - 0.85 * L));
  const method = searMethod ?? getDefaultSearMethod(cut);
  const refMinutes = Math.max(1, getRecommendedSearMinutes(cut, getDefaultSearMethod(cut)));
  const actualMinutes = Math.max(1, searMinutes ?? getRecommendedSearMinutes(cut, method));
  const methodFactor = method === 'gas_grill' ? 0.9 : method === 'cast_iron' ? 1.08 : 1.0;
  const durationFactor = Math.max(0.55, Math.min(1.45, Math.pow(actualMinutes / refMinutes, 0.55)));
  return Math.round(Math.max(1.0, Math.min(7.0, base * methodFactor * durationFactor)) * 10) / 10;
}

export interface RecommendedPullOptions {
  doneness?: BeefDoneness;
  reverseSear?: boolean;
  searMethod?: SearMethod;
  searMinutes?: number;
  pitTempF?: number;
  weightLb?: number;
  thicknessIn?: number;
  wrapStrategy?: WrapStrategy;
}

export interface DonenessBreakdown {
  doneness: BeefDoneness;
  finalTargetF: number;
  carryoverEstimateF: number;
  searPulseF: number;
  recommendedPullTempF: number;
  reverseSearEnabled: boolean;
  searMinutes: number;
}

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
  // Bone shielding is modeled explicitly via computeBoneShieldingFactor
  bone_in: { diffusivity: 1.0, moistureStall: 0.98 },
  boneless: { diffusivity: 1.0, moistureStall: 1.02 },
  // Wet brine increases surface moisture & thermal mass -> slightly stronger evaporation
  wet_brined: { diffusivity: 0.97, moistureStall: 1.15 },
  dry_rub: { diffusivity: 1.02, moistureStall: 0.94 },
};

const SURFACE_PREP_MODIFIERS: Record<
  SurfacePrep,
  { diffusivity: number; earlyEvap: number; stallEvap: number }
> = {
  none: { diffusivity: 1.0, earlyEvap: 1.0, stallEvap: 1.0 },
  // Dry brine equilibrates salt & dries the pellicle -> minimal early surface evaporation
  dry_brine: { diffusivity: 1.02, earlyEvap: 0.35, stallEvap: 0.90 },
  // Wet brine saturates surface moisture -> stronger early evaporative cooling & slightly higher stall load
  wet_brine: { diffusivity: 0.97, earlyEvap: 2.25, stallEvap: 1.12 },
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
 * Estimates characteristic cut thickness (inches) from cut archetype and weight (lb).
 */
export function estimateCutThicknessIn(cut: MeatCut, weightLb: number): number {
  const profile = CUT_PROFILES[cut];
  const safeWeight = Math.max(0.5, Number.isFinite(weightLb) ? weightLb : profile.refWeightLb);
  const raw = profile.refThicknessIn * Math.pow(safeWeight / profile.refWeightLb, profile.thicknessExponent);
  return Math.round(Math.max(0.5, Math.min(10, raw)) * 10) / 10;
}

/**
 * Resolves effective thickness (inches), honoring an optional user override.
 */
export function resolveEffectiveThicknessIn(config: CookConfig): number {
  if (typeof config.thicknessIn === 'number' && Number.isFinite(config.thicknessIn) && config.thicknessIn > 0) {
    return Math.round(Math.max(0.5, Math.min(10, config.thicknessIn)) * 10) / 10;
  }
  return estimateCutThicknessIn(config.cut, config.weightLb);
}

/**
 * Resolves effective starting internal temp (°F), supporting optional startTempF with legacy fallback.
 */
export function resolveStartTempF(config: CookConfig): number {
  const raw =
    typeof config.startTempF === 'number' && Number.isFinite(config.startTempF)
      ? config.startTempF
      : typeof config.startingTempF === 'number' && Number.isFinite(config.startingTempF)
        ? config.startingTempF
        : 38;
  return Math.max(30, Math.min(140, raw));
}

/**
 * Returns the thermal shielding factor when a cut includes bone mass insulating core heat penetration.
 */
export function computeBoneShieldingFactor(cut: MeatCut, attribute: CutAttribute): number {
  const profile = CUT_PROFILES[cut];
  if (profile.defaultBoneIn || attribute === 'bone_in') {
    return profile.boneShieldingFactor;
  }
  return 1.0;
}

/**
 * Computes an altitude-adjusted probe-tender check window for collagen-heavy cuts.
 * Returns null for poultry so food-safety floors are never reduced.
 */
export function computeCollagenTenderWindow(
  cut: MeatCut,
  altitudeFt: number
): CollagenTenderWindow | null {
  const profile = CUT_PROFILES[cut];
  if (!profile.isCollagenHeavy) return null;

  const boilF = computeLocalBoilingPointF(altitudeFt);
  const peakTenderF = computeRecommendedPullTempF(cut, altitudeFt);
  const boilDepression = Math.max(0, 212 - boilF);
  const maxSafeCeiling = Math.floor(boilF - 2);
  const targetCeiling = Math.round(profile.seaLevelPullTempF + 3 - boilDepression * 0.45);
  const ceilingF = Math.max(peakTenderF, Math.min(targetCeiling, maxSafeCeiling));
  const checkStartF = Math.max(180, Math.min(peakTenderF, peakTenderF - 7));

  return { checkStartF, peakTenderF, ceilingF };
}

/**
 * Computes recommended pull temperature (°F) based on cut and elevation.
 * At higher elevations (lower boiling point), collagen-heavy cuts are pulled slightly lower
 * (e.g. 203°F at sea level -> 199°F at ~5,200 ft) so free water does not flash-boil out
 * of muscle fibers before gelatinization completes.
 * For non-collagen beef roasts/steaks, deducts estimated carryover and optional reverse-sear
 * pulse from the chosen doneness target and ignores altitude boiling lapse.
 */
export function computeRecommendedPullTempF(
  cut: MeatCut,
  altitudeFt: number,
  options?: RecommendedPullOptions
): number {
  const profile = CUT_PROFILES[cut];
  const boilF = computeLocalBoilingPointF(altitudeFt);

  if (isNonCollagenBeefCut(cut)) {
    const finalTargetF = getDonenessTargetFinalF(cut, options?.doneness);
    const effectiveReverseSear = options?.reverseSear ?? (profile.defaultReverseSear ?? true);
    const pitTempF = options?.pitTempF ?? profile.defaultPitTempF;
    const weightLb = options?.weightLb ?? profile.defaultWeightLb;
    const thicknessIn = options?.thicknessIn ?? estimateCutThicknessIn(cut, weightLb);
    const wrapStrategy = options?.wrapStrategy ?? profile.defaultWrap;
    const searPulseF = computeSearPulseF(
      cut,
      thicknessIn,
      effectiveReverseSear,
      options?.searMethod,
      options?.searMinutes
    );

    const syntheticBase: CookConfig = {
      category: 'beef',
      cut,
      attribute: 'choice',
      wrapStrategy,
      weightLb,
      pitTempF,
      startingTempF: 38,
      restMinutes: profile.defaultRestMinutes,
      wrapTriggerTempF: 165,
      environment: { altitudeFt: 0, humidityPct: 50, windMph: 5, ambientTempF: 70 },
      targetPullTempF: Math.max(105, Math.round(finalTargetF - searPulseF - 4)),
      thicknessIn,
      doneness: options?.doneness,
      reverseSear: effectiveReverseSear,
    };

    const co1 = estimateCarryoverF(syntheticBase, pitTempF, wrapStrategy);
    const approxPull = Math.max(105, Math.round(finalTargetF - co1 - searPulseF));
    const co2 = estimateCarryoverF(
      { ...syntheticBase, targetPullTempF: approxPull },
      pitTempF,
      wrapStrategy
    );
    return Math.max(105, Math.round(finalTargetF - co2 - searPulseF));
  }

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
 * Returns a structured breakdown of doneness pull temp, carryover, and reverse-sear pulse.
 */
export function computeDonenessBreakdown(config: CookConfig): DonenessBreakdown {
  const doneness: BeefDoneness = config.doneness ?? 'medium_rare';
  const finalTargetF = getDonenessTargetFinalF(config.cut, doneness);
  const { enabled: reverseSearEnabled, searMinutes, method: searMethod } = resolveReverseSear(config);
  const thicknessIn = resolveEffectiveThicknessIn(config);
  const searPulseF = computeSearPulseF(
    config.cut,
    thicknessIn,
    reverseSearEnabled,
    searMethod,
    searMinutes
  );
  const recommendedPullTempF = computeRecommendedPullTempF(
    config.cut,
    config.environment.altitudeFt,
    {
      doneness,
      reverseSear: reverseSearEnabled,
      searMethod,
      searMinutes,
      pitTempF: config.pitTempF,
      weightLb: config.weightLb,
      thicknessIn,
      wrapStrategy: config.wrapStrategy,
    }
  );
  const carryoverEstimateF = estimateCarryoverF(
    { ...config, targetPullTempF: recommendedPullTempF },
    config.pitTempF,
    config.wrapStrategy
  );
  return {
    doneness,
    finalTargetF,
    carryoverEstimateF,
    searPulseF,
    recommendedPullTempF,
    reverseSearEnabled,
    searMinutes,
  };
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
  const effectivePrep = resolveEffectiveSurfacePrep(config);
  const rawPrepMod = SURFACE_PREP_MODIFIERS[effectivePrep] ?? SURFACE_PREP_MODIFIERS.none;
  // When treatment attribute already models brine diffusivity/stall (poultry), avoid double-counting
  const prepMod = hasTreatmentAttribute(config.cut)
    ? { diffusivity: 1.0, earlyEvap: rawPrepMod.earlyEvap, stallEvap: 1.0 }
    : rawPrepMod;

  const effectivePitF = pitTempF + (calibration.pitOffsetF || 0);
  const thermalGradient = Math.max(0, effectivePitF - meatTempF);
  if (thermalGradient <= 0.2) return 0;

  // 1. Thickness L^2 thermal diffusion scaling + cut geometry archetype
  const effectiveThicknessIn = resolveEffectiveThicknessIn(config);
  const thicknessRatio = effectiveThicknessIn / profile.refThicknessIn;
  const diffusionScale = Math.max(0.25, Math.min(4.5, thicknessRatio * thicknessRatio));
  const saToVolumeRatio = profile.geometryFactor / diffusionScale;
  const boneShielding = computeBoneShieldingFactor(config.cut, config.attribute);

  // Initial thermal-wave lag for cold/thick starts before core gradient stabilizes
  const effectiveStartF = resolveStartTempF(config);
  const startWarmupDelta = meatTempF - effectiveStartF;
  const startLagFactor =
    startWarmupDelta >= 0 && startWarmupDelta < 22
      ? Math.max(0.76, 1 - 0.12 * (1 - startWarmupDelta / 22) * Math.min(1.5, thicknessRatio))
      : 1.0;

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
    prepMod.diffusivity *
    boneShielding *
    startLagFactor *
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

  // Early surface-moisture evaporation (strongly driven by wet vs dry brine state)
  const earlyRamp = Math.max(0, Math.min(1, (meatTempF - 58) / 14));
  const zEarly = (meatTempF - 112) / 22;
  const earlyEnvelope = Math.exp(-0.5 * zEarly * zEarly) * earlyRamp;

  // Vapor-pressure driving force amplified by thinner high-altitude air (1 / P_ratio)
  const surfaceTempEstF = Math.min(boilF - 1, meatTempF + Math.min(10, thermalGradient * 0.08));
  const eSurface = computeSaturationVaporPressureKpa(surfaceTempEstF);
  const eChamber = computeChamberVaporPressureKpa(config.environment, calibration.waterPan);
  const vaporDriveRatio = Math.max(0.2, (eSurface - eChamber) / (30.5 * pressureRatio));

  const airflowFactor = 1 + Math.min(0.14, Math.max(0, config.environment.windMph) * 0.005);

  const qEvapStall =
    0.145 *
    saToVolumeRatio *
    profile.stallIntensity *
    attrMod.moistureStall *
    prepMod.stallEvap *
    moistureEnvelope *
    vaporDriveRatio *
    airflowFactor *
    wrapEvapFactor;

  const qEvapEarly =
    0.055 *
    saToVolumeRatio *
    earlyEnvelope *
    prepMod.earlyEvap *
    vaporDriveRatio *
    airflowFactor *
    wrapEvapFactor;

  const qEvap = qEvapStall + qEvapEarly;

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
  const thicknessRatio = resolveEffectiveThicknessIn(config) / profile.refThicknessIn;
  const thicknessFactor = Math.pow(Math.max(0.5, Math.min(2.0, thicknessRatio)), 0.35);
  const wrapRetention = wrapApplied === 'foil' ? 1.15 : wrapApplied === 'paper' ? 1.06 : 0.94;
  const raw = gradient * profile.carryoverFactor * weightFactor * thicknessFactor * wrapRetention;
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
  const effectiveStartTempF = resolveStartTempF(cook.config);
  const points: { timestamp: number; tempF: number }[] =
    series[0].timestamp > cook.startedAt + 60_000
      ? [{ timestamp: cook.startedAt, tempF: effectiveStartTempF }, ...series]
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
  const effectiveStartTempF = resolveStartTempF(cook.config);
  const estimatedThicknessIn = resolveEffectiveThicknessIn(cook.config);
  const anchorTime = latestPoint ? latestPoint.timestamp : cook.startedAt;
  const anchorTemp = latestPoint ? latestPoint.tempF : effectiveStartTempF;
  const currentPitTempF = getPitTempAtTime(
    Math.max(nowMs, anchorTime),
    cook.config.pitTempF,
    sortedPitEvents
  );

  const boilF = computeLocalBoilingPointF(cook.config.environment.altitudeFt);
  const { enabled: reverseSearEnabled, searMinutes, method: searMethod } = resolveReverseSear(cook.config);
  const nonCollagenBeef = isNonCollagenBeefCut(cook.config.cut);
  const searPulseF = nonCollagenBeef
    ? computeSearPulseF(
        cook.config.cut,
        estimatedThicknessIn,
        reverseSearEnabled,
        searMethod,
        searMinutes
      )
    : 0;
  const donenessTargetFinalF = nonCollagenBeef
    ? getDonenessTargetFinalF(cook.config.cut, cook.config.doneness)
    : undefined;
  const recPullF = computeRecommendedPullTempF(cook.config.cut, cook.config.environment.altitudeFt, {
    doneness: cook.config.doneness,
    reverseSear: reverseSearEnabled,
    searMethod,
    searMinutes,
    pitTempF: cook.config.pitTempF,
    weightLb: cook.config.weightLb,
    thicknessIn: estimatedThicknessIn,
    wrapStrategy: cook.config.wrapStrategy,
  });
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
  const estimatedPeakTempF = Math.round((targetPullTempF + carryoverEstimateF + searPulseF) * 10) / 10;
  const restMs = Math.max(0, cook.config.restMinutes) * 60_000;
  const projectedSearAt = reverseSearEnabled ? projectedPullAt + restMs : undefined;
  const projectedCompletionAt = reverseSearEnabled
    ? (projectedSearAt ?? projectedPullAt + restMs) + searMinutes * 60_000
    : projectedPullAt + restMs;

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

  if (nonCollagenBeef) {
    if (currentStage !== 'rest') {
      nextStageLabel = reverseSearEnabled ? 'NEXT: PULL FOR REST & SEAR' : 'NEXT: PULL FROM PIT';
      nextStageTargetAt = projectedPullAt;
      nextStageTargetTempF = targetPullTempF;
    } else if (reverseSearEnabled && projectedSearAt && nowMs < projectedSearAt) {
      nextStageLabel = 'RESTING BEFORE SEAR';
      nextStageTargetAt = projectedSearAt;
      nextStageTargetTempF = Math.round(targetPullTempF + carryoverEstimateF);
    } else if (reverseSearEnabled && projectedSearAt && nowMs >= projectedSearAt) {
      nextStageLabel = 'REVERSE SEAR FINISH';
      nextStageTargetAt = projectedCompletionAt;
      nextStageTargetTempF = donenessTargetFinalF ?? Math.round(estimatedPeakTempF);
    } else {
      nextStageLabel = 'RESTING / CARRYOVER';
      nextStageTargetAt = projectedCompletionAt;
      nextStageTargetTempF = targetPullTempF;
    }
  } else if (currentStage === 'bark') {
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
  const collagenTenderWindow = computeCollagenTenderWindow(
    cook.config.cut,
    cook.config.environment.altitudeFt
  );
  const boilingPointWarning =
    profile.isCollagenHeavy && targetPullTempF >= boilF - 2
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
    ...(projectedSearAt !== undefined ? { projectedSearAt } : {}),
    projectedCompletionAt,
    carryoverEstimateF,
    ...(nonCollagenBeef ? { searPulseF, donenessTargetFinalF } : {}),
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
    estimatedThicknessIn,
    effectiveStartTempF,
    collagenTenderWindow,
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

export type WhatIfScenario =
  | { kind: 'pit_delta'; deltaF: number; label: string }
  | { kind: 'wrap'; strategy: Exclude<WrapStrategy, 'bare'>; label: string };

export interface WhatIfResult {
  scenario: WhatIfScenario;
  baselinePullAt: number;
  baselineCompletionAt: number;
  projectedPullAt: number;
  projectedCompletionAt: number;
  deltaPullMin: number;
  targetPitTempF?: number;
  wrapStrategy?: Exclude<WrapStrategy, 'bare'>;
  prediction: CookPrediction;
}

/**
 * Pure, read-only "What-If" simulation applying a hypothetical pit-temp bump or wrap
 * event starting at `nowMs` without mutating the input `cook`.
 */
export function simulateWhatIfScenario(
  cook: ActiveCook,
  scenario: WhatIfScenario,
  nowMs: number = Date.now(),
  baselinePrediction?: CookPrediction
): WhatIfResult {
  const baseline = baselinePrediction ?? predictCook(cook, nowMs);
  const eventTime = Math.max(nowMs, cook.startedAt);
  const sortedPitEvents = [...(cook.pitEvents || [])].sort((a, b) => a.timestamp - b.timestamp);

  let targetPitTempF: number | undefined;
  let wrapStrategy: Exclude<WrapStrategy, 'bare'> | undefined;

  const hypotheticalCook: ActiveCook = {
    ...cook,
    config: {
      ...cook.config,
      environment: { ...cook.config.environment },
    },
    probes: cook.probes.map((p) => ({ ...p })),
    logs: cook.logs.map((l) => ({ ...l })),
    pitEvents: sortedPitEvents.map((e) => ({ ...e })),
    ...(cook.actualWrap ? { actualWrap: { ...cook.actualWrap } } : {}),
    calibrationSnapshot: { ...cook.calibrationSnapshot },
  };

  if (scenario.kind === 'pit_delta') {
    const currentPit = getPitTempAtTime(eventTime, cook.config.pitTempF, sortedPitEvents);
    targetPitTempF = Math.min(450, Math.max(150, Math.round(currentPit + scenario.deltaF)));
    hypotheticalCook.pitEvents.push({
      timestamp: eventTime,
      pitTempF: targetPitTempF,
    });
  } else {
    wrapStrategy = scenario.strategy;
    hypotheticalCook.actualWrap = {
      strategy: scenario.strategy,
      timestamp: eventTime,
    };
  }

  const prediction = predictCook(hypotheticalCook, nowMs);
  const deltaPullMin = Math.round((prediction.projectedPullAt - baseline.projectedPullAt) / 60_000);

  return {
    scenario,
    baselinePullAt: baseline.projectedPullAt,
    baselineCompletionAt: baseline.projectedCompletionAt,
    projectedPullAt: prediction.projectedPullAt,
    projectedCompletionAt: prediction.projectedCompletionAt,
    deltaPullMin,
    targetPitTempF,
    wrapStrategy,
    prediction,
  };
}

/**
 * Computes recent temperature rise rate (°F/hr) using OLS slope over recent points.
 * Returns `null` when fewer than 2 distinct points exist or the time span is under 5 minutes.
 */
export function computeRecentRiseRateFPerHr(
  logs: Array<{ timestamp: number; tempF: number }>,
  windowMinutes: number = 90
): number | null {
  if (!logs || logs.length < 2) return null;

  const sorted = [...logs].sort((a, b) => a.timestamp - b.timestamp);
  const deduped = deduplicateByTimestamp(sorted);
  if (deduped.length < 2) return null;

  const latest = deduped[deduped.length - 1];
  const cutoff = latest.timestamp - Math.max(10, windowMinutes) * 60_000;
  let windowPts = deduped.filter((pt) => pt.timestamp >= cutoff);

  if (windowPts.length < 2) {
    windowPts = deduped.slice(-2);
  }

  const spanMinutes = (windowPts[windowPts.length - 1].timestamp - windowPts[0].timestamp) / 60_000;
  if (spanMinutes < 5) return null;

  const t0 = windowPts[0].timestamp;
  const xs = windowPts.map((pt) => (pt.timestamp - t0) / 3_600_000);
  const ys = windowPts.map((pt) => pt.tempF);
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    num += dx * (ys[i] - meanY);
    den += dx * dx;
  }

  if (den <= 1e-9) return null;
  const rounded = Math.round((num / den) * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Determines whether evaporative stall is actively occurring on a stall-prone cut.
 */
export function isStallActive(cook: ActiveCook, prediction: CookPrediction): boolean {
  const profile = CUT_PROFILES[cook.config.cut];
  if (!profile || !profile.isCollagenHeavy || profile.stallIntensity < 0.5) return false;

  const currentTemp = prediction.currentTempF;
  if (currentTemp < 145 || currentTemp > 182 || currentTemp >= cook.config.targetPullTempF - 2) {
    return false;
  }

  // Foil eliminates evaporative cooling once applied or auto-triggered
  if (cook.actualWrap?.strategy === 'foil') return false;
  if (
    !cook.actualWrap &&
    cook.config.wrapStrategy === 'foil' &&
    currentTemp >= cook.config.wrapTriggerTempF
  ) {
    return false;
  }

  const tracked = extractTrackedSeries(cook.logs, cook.probes, cook.trackingMode);
  const riseRate = computeRecentRiseRateFPerHr(tracked);
  if (riseRate !== null) {
    return riseRate <= 6.0;
  }

  return prediction.currentStage === 'stall';
}
