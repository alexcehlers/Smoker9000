import { describe, expect, it } from 'vitest';
import { buildCookTimeline, formatShareableTimelineText } from './reminders';
import { DEFAULT_CALIBRATION } from './storage';
import { previewConfigPrediction } from './thermodynamics';
import type { CookConfig } from './types';

function makeConfig(overrides: Partial<CookConfig> = {}): CookConfig {
  return {
    category: 'beef',
    cut: 'full_packer',
    attribute: 'prime',
    wrapStrategy: 'paper',
    weightLb: 14,
    pitTempF: 225,
    startingTempF: 38,
    startTempF: 38,
    restMinutes: 120,
    wrapTriggerTempF: 165,
    environment: { altitudeFt: 0, humidityPct: 50, windMph: 5, ambientTempF: 70 },
    targetPullTempF: 203,
    ...overrides,
  };
}

describe('buildCookTimeline & formatShareableTimelineText', () => {
  it('builds ordered forward milestones in start_now mode', () => {
    const nowMs = Date.UTC(2026, 11, 29, 14, 0, 0);
    const config = makeConfig();
    const prediction = previewConfigPrediction(config, DEFAULT_CALIBRATION, nowMs);

    const timeline = buildCookTimeline(config, prediction, {
      mode: 'start_now',
      targetTimeMs: nowMs,
      nowMs,
      preheatMinutes: 20,
    });

    expect(timeline.mode).toBe('start_now');
    expect(timeline.startsInPast).toBe(false);
    expect(timeline.pastWarning).toBeNull();
    expect(timeline.preheatMs).toBe(nowMs - 20 * 60_000);
    expect(timeline.meatOnMs).toBe(nowMs);
    expect(timeline.pullMs).toBe(prediction.projectedPullAt);
    expect(timeline.serveMs).toBe(prediction.projectedCompletionAt);

    const kinds = timeline.milestones.map((m) => m.kind);
    expect(kinds).toEqual(['preheat', 'meat_on', 'checkpoint', 'pull', 'rest', 'serve']);
  });

  it('reverse-schedules milestones accurately in serve_at mode', () => {
    const nowMs = Date.UTC(2026, 11, 29, 12, 0, 0);
    const serveMs = nowMs + 24 * 3_600_000;
    const config = makeConfig({ restMinutes: 90 });
    const prediction = previewConfigPrediction(config, DEFAULT_CALIBRATION, nowMs);
    const expectedCookDuration = prediction.projectedPullAt - prediction.projectedCurve[0].timestamp;

    const timeline = buildCookTimeline(config, prediction, {
      mode: 'serve_at',
      targetTimeMs: serveMs,
      nowMs,
      preheatMinutes: 25,
    });

    expect(timeline.startsInPast).toBe(false);
    expect(timeline.serveMs).toBe(serveMs);
    expect(timeline.pullMs).toBe(serveMs - 90 * 60_000);
    expect(timeline.meatOnMs).toBe(timeline.pullMs - expectedCookDuration);
    expect(timeline.preheatMs).toBe(timeline.meatOnMs - 25 * 60_000);
  });

  it('flags when Meat On falls in the past for an aggressive serve_at target', () => {
    const nowMs = Date.UTC(2026, 11, 29, 12, 0, 0);
    const tooSoonServeMs = nowMs + 2 * 3_600_000;
    const config = makeConfig();
    const prediction = previewConfigPrediction(config, DEFAULT_CALIBRATION, nowMs);

    const timeline = buildCookTimeline(config, prediction, {
      mode: 'serve_at',
      targetTimeMs: tooSoonServeMs,
      nowMs,
    });

    expect(timeline.startsInPast).toBe(true);
    expect(timeline.minutesLate).toBeGreaterThan(0);
    expect(timeline.pastWarning).toContain('Need to start');
  });

  it('differentiates poultry crisp-skin + reverse sear vs collagen rest hold', () => {
    const nowMs = Date.UTC(2026, 11, 29, 12, 0, 0);
    const poultryCfg = makeConfig({
      category: 'poultry',
      cut: 'whole_turkey',
      attribute: 'dry_rub',
      wrapStrategy: 'bare',
      weightLb: 14,
      pitTempF: 300,
      restMinutes: 20,
      targetPullTempF: 162,
    });
    const poultryPred = previewConfigPrediction(poultryCfg, DEFAULT_CALIBRATION, nowMs);

    const withSear = buildCookTimeline(poultryCfg, poultryPred, {
      mode: 'start_now',
      targetTimeMs: nowMs,
      nowMs,
      reverseSearMinutes: 10,
    });

    expect(withSear.milestones.some((m) => m.label === 'Crisp Skin Check')).toBe(true);
    expect(withSear.milestones.some((m) => m.kind === 'reverse_sear')).toBe(true);
    expect(withSear.serveMs - withSear.pullMs).toBe(30 * 60_000);
  });

  it('formats crisp SMS-ready timeline text including cut, temps, milestones, and warnings', () => {
    const nowMs = Date.UTC(2026, 11, 29, 12, 0, 0);
    const config = makeConfig();
    const prediction = previewConfigPrediction(config, DEFAULT_CALIBRATION, nowMs);

    const timeline = buildCookTimeline(config, prediction, {
      mode: 'serve_at',
      targetTimeMs: nowMs + 3 * 3_600_000,
      nowMs,
    });

    const sms = formatShareableTimelineText(config, timeline, prediction);
    expect(sms).toContain('MEAT MASTER — FULL PACKER (14 lb @ 225°F)');
    expect(sms).toContain('Preheat Pit');
    expect(sms).toContain('Meat On');
    expect(sms).toContain('Pull From Pit');
    expect(sms).toContain('203°F');
    expect(sms).toContain('Serve');
    expect(sms).toContain('Need to start');
  });

  it('orders Rest and Reverse Sear milestones for rib_roast and omits sear when disabled', () => {
    const nowMs = Date.UTC(2026, 11, 29, 12, 0, 0);
    const serveMs = nowMs + 12 * 3_600_000;
    const ribCfg = makeConfig({
      cut: 'rib_roast',
      wrapStrategy: 'bare',
      weightLb: 9.0,
      pitTempF: 250,
      restMinutes: 35,
      doneness: 'medium_rare',
      reverseSear: true,
      searMinutes: 10,
      targetPullTempF: 121,
    });
    const ribPred = previewConfigPrediction(ribCfg, DEFAULT_CALIBRATION, nowMs);

    const fwd = buildCookTimeline(ribCfg, ribPred, {
      mode: 'start_now',
      targetTimeMs: nowMs,
      nowMs,
      preheatMinutes: 20,
    });
    expect(fwd.milestones.map((m) => m.kind)).toEqual([
      'preheat',
      'meat_on',
      'pull',
      'rest',
      'reverse_sear',
      'serve',
    ]);
    expect(fwd.serveMs).toBe(ribPred.projectedCompletionAt);

    const rev = buildCookTimeline(ribCfg, ribPred, {
      mode: 'serve_at',
      targetTimeMs: serveMs,
      nowMs,
      preheatMinutes: 20,
    });
    expect(rev.milestones.map((m) => m.kind)).toEqual([
      'preheat',
      'meat_on',
      'pull',
      'rest',
      'reverse_sear',
      'serve',
    ]);
    expect(rev.serveMs).toBe(serveMs);
    expect(rev.pullMs).toBe(serveMs - 45 * 60_000);

    const sms = formatShareableTimelineText(ribCfg, fwd, ribPred);
    expect(sms).toContain('Rest');
    expect(sms).toContain('Reverse Sear');
    expect(sms).toContain('10m');
    expect(sms).toContain('121°F');
    expect(sms).toContain('Final Target');

    const noSearCfg = { ...ribCfg, reverseSear: false };
    const noSearPred = previewConfigPrediction(noSearCfg, DEFAULT_CALIBRATION, nowMs);
    const noSearTl = buildCookTimeline(noSearCfg, noSearPred, {
      mode: 'start_now',
      targetTimeMs: nowMs,
      nowMs,
    });
    expect(noSearTl.milestones.map((m) => m.kind)).toEqual([
      'preheat',
      'meat_on',
      'pull',
      'rest',
      'serve',
    ]);
  });

  it('includes Gas Grill sear method label and 5m duration in timeline and SMS export', () => {
    const nowMs = Date.UTC(2026, 11, 29, 12, 0, 0);
    const ribGasCfg = makeConfig({
      cut: 'rib_roast',
      wrapStrategy: 'bare',
      weightLb: 9.0,
      pitTempF: 250,
      restMinutes: 35,
      doneness: 'medium_rare',
      reverseSear: true,
      searMethod: 'gas_grill',
      searMinutes: 5,
      targetPullTempF: 122,
    });
    const ribPred = previewConfigPrediction(ribGasCfg, DEFAULT_CALIBRATION, nowMs);
    const tl = buildCookTimeline(ribGasCfg, ribPred, {
      mode: 'start_now',
      targetTimeMs: nowMs,
      nowMs,
    });
    const searMilestone = tl.milestones.find((m) => m.kind === 'reverse_sear');
    expect(searMilestone?.detail).toContain('Gas Grill');
    expect(searMilestone?.detail).toContain('5m');

    const sms = formatShareableTimelineText(ribGasCfg, tl, ribPred);
    expect(sms).toContain('Gas Grill');
    expect(sms).toContain('5m Gas Grill sear');
  });
});
