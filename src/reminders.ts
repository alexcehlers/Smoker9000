import {
  CUT_PROFILES,
  SEAR_METHOD_LABELS,
  isNonCollagenBeefCut,
  resolveReverseSear,
} from './thermodynamics';
import type { ActiveCook, CookConfig, CookPrediction } from './types';

export type TimelineMode = 'start_now' | 'serve_at';

export type TimelineMilestoneKind =
  | 'preheat'
  | 'meat_on'
  | 'checkpoint'
  | 'pull'
  | 'rest'
  | 'reverse_sear'
  | 'serve';

export interface TimelineMilestone {
  kind: TimelineMilestoneKind;
  label: string;
  timestampMs: number;
  detail: string;
}

export interface BuildCookTimelineOptions {
  mode: TimelineMode;
  targetTimeMs?: number;
  nowMs?: number;
  preheatMinutes?: number;
  reverseSearMinutes?: number;
}

export interface CookTimeline {
  mode: TimelineMode;
  preheatMinutes: number;
  reverseSearMinutes: number;
  preheatMs: number;
  meatOnMs: number;
  pullMs: number;
  serveMs: number;
  startsInPast: boolean;
  minutesLate: number;
  pastWarning: string | null;
  milestones: TimelineMilestone[];
}

function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatShortTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatTimelineStamp(ms: number, referenceMs?: number): string {
  const d = new Date(ms);
  const timeStr = formatShortTime(ms);
  if (referenceMs === undefined) return timeStr;
  const ref = new Date(referenceMs);
  const sameDay =
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate();
  if (sameDay) return timeStr;
  const dayLabel = d.toLocaleDateString([], { weekday: 'short' });
  return `${dayLabel} ${timeStr}`;
}

/**
 * Pure forward or reverse-scheduled milestone builder anchored to wall-clock ms.
 */
export function buildCookTimeline(
  config: CookConfig,
  prediction: CookPrediction,
  options: BuildCookTimelineOptions
): CookTimeline {
  const nowMs = options.nowMs ?? Date.now();
  const preheatMinutes = Math.max(0, Math.round(options.preheatMinutes ?? 20));
  const resolvedSear = resolveReverseSear(config);
  const reverseSearMinutes = Math.max(
    0,
    Math.round(options.reverseSearMinutes ?? (resolvedSear.enabled ? resolvedSear.searMinutes : 0))
  );
  const preheatMsDelta = preheatMinutes * 60_000;
  const restMs = Math.max(0, config.restMinutes) * 60_000;
  const searMs = reverseSearMinutes * 60_000;
  const nonCollagenBeef = isNonCollagenBeefCut(config.cut);

  const curveStartMs = prediction.projectedCurve[0]?.timestamp ?? nowMs;
  const cookDurationMs = Math.max(60_000, prediction.projectedPullAt - curveStartMs);

  let meatOnMs: number;
  let pullMs: number;
  let searStartMs: number;
  let serveMs: number;

  if (options.mode === 'serve_at') {
    serveMs = options.targetTimeMs ?? nowMs + cookDurationMs + restMs + searMs;
    searStartMs = serveMs - searMs;
    pullMs = searStartMs - restMs;
    meatOnMs = pullMs - cookDurationMs;
  } else {
    meatOnMs = options.targetTimeMs ?? curveStartMs;
    pullMs = meatOnMs + cookDurationMs;
    searStartMs = pullMs + restMs;
    serveMs = searStartMs + searMs;
  }

  const preheatMs = meatOnMs - preheatMsDelta;
  const minutesLate =
    meatOnMs < nowMs ? Math.max(1, Math.round((nowMs - meatOnMs) / 60_000)) : 0;
  const startsInPast = options.mode === 'serve_at' && minutesLate > 0;
  const pastWarning = startsInPast
    ? `Need to start ${formatDurationMinutes(minutesLate)} ago — raise pit temp or shift serve time.`
    : null;

  const cutProfile = CUT_PROFILES[config.cut];
  const milestones: TimelineMilestone[] = [
    {
      kind: 'preheat',
      label: 'Preheat Pit',
      timestampMs: preheatMs,
      detail: `Heat pellet pit to ${config.pitTempF}°F (${preheatMinutes}m buffer)`,
    },
    {
      kind: 'meat_on',
      label: 'Meat On',
      timestampMs: meatOnMs,
      detail: `${cutProfile.label} • ${config.weightLb} lb`,
    },
  ];

  // Optional Wrap / Crisp Skin checkpoint
  if (!nonCollagenBeef && config.wrapStrategy !== 'bare') {
    const wrapPoint = prediction.projectedCurve.find((pt) => pt.tempF >= config.wrapTriggerTempF);
    const wrapOffsetMs = wrapPoint
      ? Math.max(60_000, Math.min(cookDurationMs - 60_000, wrapPoint.timestamp - curveStartMs))
      : Math.round(cookDurationMs * 0.58);
    milestones.push({
      kind: 'checkpoint',
      label: `Wrap (${config.wrapStrategy.toUpperCase()})`,
      timestampMs: meatOnMs + wrapOffsetMs,
      detail: `Target ~${config.wrapTriggerTempF}°F internal`,
    });
  } else if (config.category === 'poultry') {
    const skinOffsetMs = Math.round(cookDurationMs * 0.7);
    milestones.push({
      kind: 'checkpoint',
      label: 'Crisp Skin Check',
      timestampMs: meatOnMs + skinOffsetMs,
      detail: 'Check skin color & baste/rotate',
    });
  }

  milestones.push({
    kind: 'pull',
    label: 'Pull From Pit',
    timestampMs: pullMs,
    detail: `Target ${config.targetPullTempF}°F • +${prediction.carryoverEstimateF.toFixed(1)}°F carryover`,
  });

  if (config.restMinutes > 0) {
    milestones.push({
      kind: 'rest',
      label: 'Rest / Hold',
      timestampMs: pullMs,
      detail:
        reverseSearMinutes > 0
          ? `${config.restMinutes}m rest before sear • Post-rest ~${Math.round(config.targetPullTempF + prediction.carryoverEstimateF)}°F`
          : `${config.restMinutes}m hold • Est peak ~${Math.round(prediction.estimatedPeakTempF)}°F`,
    });
  }

  if (reverseSearMinutes > 0) {
    const pulseSuffix =
      prediction.searPulseF && prediction.searPulseF > 0
        ? ` (+${prediction.searPulseF.toFixed(1)}°F pulse)`
        : '';
    milestones.push({
      kind: 'reverse_sear',
      label: 'Reverse Sear',
      timestampMs: searStartMs,
      detail: `${SEAR_METHOD_LABELS[resolvedSear.method]} • ${reverseSearMinutes}m${pulseSuffix} • Final ~${Math.round(prediction.estimatedPeakTempF)}°F`,
    });
  }

  milestones.push({
    kind: 'serve',
    label: 'Serve',
    timestampMs: serveMs,
    detail: nonCollagenBeef
      ? `Final ~${Math.round(prediction.estimatedPeakTempF)}°F • Ready to slice & serve`
      : 'Ready to slice & serve',
  });

  return {
    mode: options.mode,
    preheatMinutes,
    reverseSearMinutes,
    preheatMs,
    meatOnMs,
    pullMs,
    serveMs,
    startsInPast,
    minutesLate,
    pastWarning,
    milestones,
  };
}

/**
 * Formats a crisp plain-text SMS-ready schedule from a CookTimeline.
 */
export function formatShareableTimelineText(
  config: CookConfig,
  timeline: CookTimeline,
  prediction?: CookPrediction
): string {
  const cutLabel = CUT_PROFILES[config.cut].label;
  const refMs = timeline.preheatMs;
  const header = `MEAT MASTER — ${cutLabel} (${config.weightLb} lb @ ${config.pitTempF}°F)`;
  const lines = [header];

  if (timeline.pastWarning) {
    lines.push(`⚠ ${timeline.pastWarning}`);
  }

  for (const m of timeline.milestones) {
    const stamp = formatTimelineStamp(m.timestampMs, refMs);
    lines.push(`• ${stamp} — ${m.label}: ${m.detail}`);
  }

  if (prediction) {
    if (timeline.reverseSearMinutes > 0) {
      const searLabel = SEAR_METHOD_LABELS[resolveReverseSear(config).method];
      lines.push(
        `Target Pull: ${config.targetPullTempF}°F | Final Target: ~${Math.round(prediction.estimatedPeakTempF)}°F (${timeline.reverseSearMinutes}m ${searLabel} sear) | Serve: ${formatTimelineStamp(timeline.serveMs, refMs)}`
      );
    } else {
      lines.push(
        `Target Pull: ${config.targetPullTempF}°F (Peak ~${Math.round(prediction.estimatedPeakTempF)}°F) | Serve: ${formatTimelineStamp(timeline.serveMs, refMs)}`
      );
    }
  }

  return lines.join('\n');
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function formatIcsUtc(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

function formatClockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function generateCookIcs(cook: ActiveCook, prediction: CookPrediction): string {
  const cutLabel = CUT_PROFILES[cook.config.cut].label;
  const nowStamp = formatIcsUtc(Date.now());
  const pullStart = formatIcsUtc(prediction.projectedPullAt);
  const pullEnd = formatIcsUtc(prediction.projectedPullAt + 15 * 60_000);
  const serveStart = formatIcsUtc(prediction.projectedCompletionAt);
  const serveEnd = formatIcsUtc(prediction.projectedCompletionAt + 30 * 60_000);

  const { enabled: searOn, searMinutes, method: searMethod } = resolveReverseSear(cook.config);
  const searMethodLabel = SEAR_METHOD_LABELS[searMethod];
  const restSearLabel = searOn
    ? `${cook.config.restMinutes} min rest + ${searMinutes} min ${searMethodLabel} sear`
    : `${cook.config.restMinutes} min`;
  const summaryPull = `PULL FROM PIT: ${cutLabel} (${cook.config.targetPullTempF}°F)`;
  const descPull =
    `Meat Master Alert\\nCut: ${cutLabel} (${cook.config.weightLb} lb)\\n` +
    `Target Pull Temp: ${cook.config.targetPullTempF}°F (Est Final: ${Math.round(prediction.estimatedPeakTempF)}°F)\\n` +
    `Rest Period: ${restSearLabel} -> Ready to Serve ~${formatClockTime(prediction.projectedCompletionAt)}`;

  const summaryServe = `READY TO SERVE: ${cutLabel}`;
  const descServe =
    `Meat Master Completion\\n${searOn ? `Rest (${cook.config.restMinutes} min) + Reverse Sear (${searMinutes} min ${searMethodLabel})` : `Rest complete (${cook.config.restMinutes} min)`}. Time to slice & serve!`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Meat Master//Pitmaster Telemetry//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:smoker9000-pull-${cook.id}@local`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${pullStart}`,
    `DTEND:${pullEnd}`,
    `SUMMARY:${escapeIcsText(summaryPull)}`,
    `DESCRIPTION:${descPull}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`15m to pull ${cutLabel} at ${cook.config.targetPullTempF}°F`)}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summaryPull)}`,
    'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT',
    `UID:smoker9000-serve-${cook.id}@local`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${serveStart}`,
    `DTEND:${serveEnd}`,
    `SUMMARY:${escapeIcsText(summaryServe)}`,
    `DESCRIPTION:${descServe}`,
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summaryServe)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.join('\r\n');
}

export function downloadCookIcs(cook: ActiveCook, prediction: CookPrediction): void {
  const ics = generateCookIcs(cook, prediction);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `meat-master-${cook.config.cut}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildGoogleCalendarUrl(
  cook: ActiveCook,
  prediction: CookPrediction,
  kind: 'pull' | 'serve' = 'pull'
): string {
  const cutLabel = CUT_PROFILES[cook.config.cut].label;
  const startMs = kind === 'pull' ? prediction.projectedPullAt : prediction.projectedCompletionAt;
  const endMs = startMs + (kind === 'pull' ? 15 : 30) * 60_000;

  const title =
    kind === 'pull'
      ? `Pull ${cutLabel} from Pit (${cook.config.targetPullTempF}°F)`
      : `Serve ${cutLabel} (Rest Complete)`;

  const { enabled: searOn, searMinutes, method: searMethod } = resolveReverseSear(cook.config);
  const restSearText = searOn
    ? `${cook.config.restMinutes} min + ${searMinutes}m ${SEAR_METHOD_LABELS[searMethod]} sear`
    : `${cook.config.restMinutes} min`;
  const details =
    kind === 'pull'
      ? `Meat Master Telemetry\nCut: ${cutLabel} (${cook.config.weightLb} lb)\nTarget Pull: ${cook.config.targetPullTempF}°F\nCarryover Est: +${prediction.carryoverEstimateF.toFixed(1)}°F\nRest: ${restSearText} (Serve ~${formatClockTime(prediction.projectedCompletionAt)})`
      : `Meat Master Telemetry\n${cutLabel} (${cook.config.weightLb} lb) ready after ${restSearText}. Ready to slice & serve!`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${formatIcsUtc(startMs)}/${formatIcsUtc(endMs)}`,
    details,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export async function shareOrCopyCookReminder(
  cook: ActiveCook,
  prediction: CookPrediction
): Promise<'shared' | 'copied'> {
  const cutLabel = CUT_PROFILES[cook.config.cut].label;
  const { enabled: searOn, searMinutes, method: searMethod } = resolveReverseSear(cook.config);
  const restSearNote = searOn
    ? `${cook.config.restMinutes}m rest + ${searMinutes}m ${SEAR_METHOD_LABELS[searMethod]} sear`
    : `${cook.config.restMinutes}m rest`;
  const text =
    `🔥 ${cutLabel} (${cook.config.weightLb} lb)\n` +
    `• Pull from Pit: ${formatClockTime(prediction.projectedPullAt)} at ${cook.config.targetPullTempF}°F\n` +
    `• Ready to Serve: ${formatClockTime(prediction.projectedCompletionAt)} (${restSearNote}, est final ${Math.round(prediction.estimatedPeakTempF)}°F)`;

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: `Meat Master: ${cutLabel}`,
        text,
      });
      return 'shared';
    } catch {
      // User cancelled or share unsupported; fall back to clipboard
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(text);
  }
  return 'copied';
}
