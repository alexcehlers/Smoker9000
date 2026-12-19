import { CUT_PROFILES } from './thermodynamics';
import type { ActiveCook, CookPrediction } from './types';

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

  const summaryPull = `PULL FROM PIT: ${cutLabel} (${cook.config.targetPullTempF}°F)`;
  const descPull =
    `Smoker9000 Alert\\nCut: ${cutLabel} (${cook.config.weightLb} lb)\\n` +
    `Target Pull Temp: ${cook.config.targetPullTempF}°F (Est Peak w/ Carryover: ${Math.round(prediction.estimatedPeakTempF)}°F)\\n` +
    `Rest Period: ${cook.config.restMinutes} min -> Ready to Serve ~${formatClockTime(prediction.projectedCompletionAt)}`;

  const summaryServe = `READY TO SERVE: ${cutLabel}`;
  const descServe =
    `Smoker9000 Completion\\nRest complete (${cook.config.restMinutes} min). Time to slice & serve!`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smoker9000//Pitmaster Telemetry//EN',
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
  a.download = `smoker9000-${cook.config.cut}.ics`;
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

  const details =
    kind === 'pull'
      ? `Smoker9000 Telemetry\nCut: ${cutLabel} (${cook.config.weightLb} lb)\nTarget Pull: ${cook.config.targetPullTempF}°F\nCarryover Est: +${prediction.carryoverEstimateF.toFixed(1)}°F\nRest: ${cook.config.restMinutes} min (Serve ~${formatClockTime(prediction.projectedCompletionAt)})`
      : `Smoker9000 Telemetry\n${cutLabel} (${cook.config.weightLb} lb) rest complete after ${cook.config.restMinutes} min. Ready to slice & serve!`;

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
  const text =
    `🔥 ${cutLabel} (${cook.config.weightLb} lb)\n` +
    `• Pull from Pit: ${formatClockTime(prediction.projectedPullAt)} at ${cook.config.targetPullTempF}°F\n` +
    `• Ready to Serve: ${formatClockTime(prediction.projectedCompletionAt)} (${cook.config.restMinutes}m rest, est peak ${Math.round(prediction.estimatedPeakTempF)}°F)`;

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: `Smoker9000: ${cutLabel}`,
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
