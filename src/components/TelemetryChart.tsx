import React, { useMemo, useState } from 'react';
import {
  computeRecentRiseRateFPerHr,
  extractTrackedSeries,
  isStallActive,
} from '../thermodynamics';
import type { ActiveCook, CookPrediction } from '../types';

interface TelemetryChartProps {
  cook: ActiveCook;
  prediction: CookPrediction;
  headerRight?: React.ReactNode;
}

function formatAxisTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const TelemetryChart: React.FC<TelemetryChartProps> = ({ cook, prediction, headerRight }) => {
  const [selectedPoint, setSelectedPoint] = useState<{
    label: string;
    tempF: number;
    timeMs: number;
    kind: 'actual' | 'projected';
  } | null>(null);

  const chartData = useMemo(() => {
    const startMs = cook.startedAt;
    const endMs = Math.max(
      prediction.projectedPullAt,
      cook.logs.length > 0 ? Math.max(...cook.logs.map((l) => l.timestamp)) : startMs + 60 * 60_000
    );
    const totalSpanMs = Math.max(30 * 60_000, endMs - startMs);

    const allTemps: number[] = [
      cook.config.startingTempF,
      cook.config.targetPullTempF,
      ...cook.logs.map((l) => l.tempF),
      ...prediction.projectedCurve.map((p) => p.tempF),
    ];

    const minTemp = Math.max(30, Math.floor((Math.min(...allTemps) - 8) / 10) * 10);
    const maxTemp = Math.min(230, Math.ceil((Math.max(...allTemps) + 10) / 10) * 10);
    const tempSpan = Math.max(20, maxTemp - minTemp);

    return { startMs, endMs, totalSpanMs, minTemp, maxTemp, tempSpan };
  }, [cook, prediction]);

  const riseRateFPerHr = useMemo(() => {
    const tracked = extractTrackedSeries(cook.logs, cook.probes, cook.trackingMode);
    return computeRecentRiseRateFPerHr(tracked);
  }, [cook.logs, cook.probes, cook.trackingMode]);

  const stallActive = useMemo(() => isStallActive(cook, prediction), [cook, prediction]);

  const width = 370;
  const height = 216;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 26;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (ms: number) =>
    padLeft + ((ms - chartData.startMs) / chartData.totalSpanMs) * plotW;
  const toY = (tempF: number) =>
    padTop + plotH - ((tempF - chartData.minTemp) / chartData.tempSpan) * plotH;

  const targetY = toY(cook.config.targetPullTempF);
  const stallTopY = toY(Math.min(chartData.maxTemp, 175));
  const stallBotY = toY(Math.max(chartData.minTemp, 160));

  const projectedPathD = prediction.projectedCurve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.timestamp).toFixed(1)} ${toY(pt.tempF).toFixed(1)}`)
    .join(' ');

  const primaryProbe = cook.probes.find((p) => p.isPrimary) ?? cook.probes[0];
  const probeSeries = cook.probes.map((probe) => {
    const logs = cook.logs
      .filter((l) => l.probeId === probe.id)
      .sort((a, b) => a.timestamp - b.timestamp);
    return { probe, logs };
  });

  const yTicks = [chartData.minTemp, Math.round((chartData.minTemp + chartData.maxTemp) / 2), cook.config.targetPullTempF];
  const uniqueYTicks = Array.from(new Set(yTicks)).sort((a, b) => a - b);

  const xTicks = [
    chartData.startMs,
    chartData.startMs + chartData.totalSpanMs * 0.5,
    chartData.endMs,
  ];

  const eventMarkers = useMemo(() => {
    type MarkerItem = {
      key: string;
      x: number;
      label: string;
      color: string;
      timestamp: number;
    };
    const items: MarkerItem[] = [];

    const sortedPitEvents = [...(cook.pitEvents || [])].sort((a, b) => a.timestamp - b.timestamp);
    let prevPit: number | null = cook.config.pitTempF;
    sortedPitEvents.forEach((evt, idx) => {
      const isInitialBaseline =
        Math.abs(evt.timestamp - cook.startedAt) < 60_000 && evt.pitTempF === cook.config.pitTempF;
      if (isInitialBaseline) return;
      if (evt.timestamp < chartData.startMs || evt.timestamp > chartData.endMs) return;
      if (prevPit !== null && evt.pitTempF === prevPit) return;
      prevPit = evt.pitTempF;
      items.push({
        key: `pit-${evt.timestamp}-${idx}`,
        x: toX(evt.timestamp),
        label: `${evt.pitTempF}°`,
        color: '#38BDF8',
        timestamp: evt.timestamp,
      });
    });

    if (
      cook.actualWrap &&
      cook.actualWrap.strategy !== 'bare' &&
      cook.actualWrap.timestamp >= chartData.startMs &&
      cook.actualWrap.timestamp <= chartData.endMs
    ) {
      items.push({
        key: `wrap-${cook.actualWrap.timestamp}`,
        x: toX(cook.actualWrap.timestamp),
        label: cook.actualWrap.strategy === 'foil' ? 'Foil' : 'Paper',
        color: '#F59E0B',
        timestamp: cook.actualWrap.timestamp,
      });
    }

    items.sort((a, b) => a.timestamp - b.timestamp);

    const rowLastX = [-Infinity, -Infinity];
    const minGapPx = 38;
    return items.map((item) => {
      let labelY: number | null = null;
      const inTargetZone = item.x > width - padRight - 72;
      if (!inTargetZone && item.x - rowLastX[0] >= minGapPx) {
        labelY = 10;
        rowLastX[0] = item.x;
      } else if (item.x - rowLastX[1] >= minGapPx) {
        labelY = 21;
        rowLastX[1] = item.x;
      }
      const textAnchor: 'start' | 'middle' | 'end' =
        item.x < padLeft + 24
          ? 'start'
          : item.x > width - padRight - 28
            ? 'end'
            : 'middle';
      return { ...item, labelY, textAnchor };
    });
  }, [cook.pitEvents, cook.actualWrap, cook.startedAt, cook.config.pitTempF, chartData]);

  return (
    <div>
      {/* Compact Telemetry Pill Bar: Live °F/hr & Stall Active */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span
            className="tabular-nums"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 9px',
              borderRadius: 999,
              backgroundColor: '#151515',
              border: '1px solid #2E2E2E',
              fontSize: 11,
              fontWeight: 800,
              color: riseRateFPerHr === null ? '#6B7280' : '#E5E7EB',
            }}
          >
            {riseRateFPerHr === null
              ? '— °F/hr'
              : `${riseRateFPerHr > 0 ? '+' : ''}${riseRateFPerHr.toFixed(1)}°F/hr`}
          </span>

          {stallActive && (
            <span
              className="micro-label"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 9px',
                borderRadius: 999,
                backgroundColor: 'rgba(255, 85, 0, 0.16)',
                border: '1px solid #FF5500',
                fontSize: 10,
                fontWeight: 800,
                color: '#FF5500',
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 999,
                  backgroundColor: '#F59E0B',
                  display: 'inline-block',
                }}
              />
              STALL ACTIVE
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
          <span className="micro-label" style={{ color: '#9CA3AF', fontSize: 10 }}>
            {prediction.modelDeltaLabel}
          </span>
          {headerRight}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 6,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#E5E7EB' }}>
          <span style={{ width: 12, height: 2.5, backgroundColor: '#FFFFFF', display: 'inline-block' }} />
          ACTUAL
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#FF5500' }}>
          <span
            style={{
              width: 12,
              borderTop: '2px dashed #FF5500',
              display: 'inline-block',
            }}
          />
          PROJECTED
        </span>
        {eventMarkers.length > 0 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#9CA3AF' }}>
            <span
              style={{
                width: 10,
                borderTop: '1.5px dashed #38BDF8',
                display: 'inline-block',
              }}
            />
            EVENTS
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'manipulation' }}
      >
        {/* Subtle Stall Zone Shading (160°F - 175°F) */}
        {cook.config.targetPullTempF > 175 && stallBotY > stallTopY && (
          <rect
            x={padLeft}
            y={stallTopY}
            width={plotW}
            height={stallBotY - stallTopY}
            fill="#FF5500"
            fillOpacity={0.07}
          />
        )}

        {/* Horizontal Grid Lines & Y-Axis Labels */}
        {uniqueYTicks.map((temp) => {
          const y = toY(temp);
          const isTarget = temp === cook.config.targetPullTempF;
          return (
            <g key={temp}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={isTarget ? '#34D399' : '#2C2C2C'}
                strokeWidth={isTarget ? 1.4 : 1}
                strokeDasharray={isTarget ? '5 4' : '2 3'}
                strokeOpacity={isTarget ? 0.85 : 0.9}
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                fill={isTarget ? '#34D399' : '#6B7280'}
                fontSize={10}
                fontWeight={isTarget ? 700 : 600}
              >
                {temp}°
              </text>
            </g>
          );
        })}

        {/* Target Pull Tag */}
        <text
          x={width - padRight}
          y={Math.max(11, targetY - 5)}
          textAnchor="end"
          fill="#34D399"
          fontSize={9.5}
          fontWeight={700}
          letterSpacing="0.08em"
        >
          TARGET {cook.config.targetPullTempF}°F
        </text>

        {/* Logged Event Vertical Markers (Pit Temp & Wrap) */}
        {eventMarkers.map((marker) => (
          <g key={marker.key}>
            <line
              x1={marker.x}
              y1={padTop}
              x2={marker.x}
              y2={padTop + plotH}
              stroke={marker.color}
              strokeWidth={1.1}
              strokeDasharray="3 3"
              strokeOpacity={0.75}
            />
            {marker.labelY !== null && (
              <text
                x={marker.x}
                y={marker.labelY}
                textAnchor={marker.textAnchor}
                fill={marker.color}
                fontSize={8.5}
                fontWeight={700}
              >
                {marker.label}
              </text>
            )}
          </g>
        ))}

        {/* Dashed Orange Projected Multi-Stage Curve */}
        {prediction.projectedCurve.length >= 2 && (
          <path
            d={projectedPathD}
            fill="none"
            stroke="#FF5500"
            strokeWidth={2.3}
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
        )}

        {/* Invisible wider hit targets on projected milestones */}
        {prediction.projectedCurve
          .filter((_, idx) => idx % 4 === 0 || idx === prediction.projectedCurve.length - 1)
          .map((pt, i) => (
            <circle
              key={`proj-${i}`}
              cx={toX(pt.timestamp)}
              cy={toY(pt.tempF)}
              r={8}
              fill="transparent"
              onClick={() =>
                setSelectedPoint({
                  label: 'PROJECTED',
                  tempF: pt.tempF,
                  timeMs: pt.timestamp,
                  kind: 'projected',
                })
              }
            />
          ))}

        {/* Actual Probe Series (Primary solid white, additional probes distinct colors) */}
        {probeSeries.map(({ probe, logs }) => {
          if (logs.length === 0) return null;
          const isPrimary = probe.id === primaryProbe?.id;
          const strokeColor = isPrimary ? '#FFFFFF' : probe.color;
          const pathD = logs
            .map(
              (pt, idx) =>
                `${idx === 0 ? 'M' : 'L'} ${toX(pt.timestamp).toFixed(1)} ${toY(pt.tempF).toFixed(1)}`
            )
            .join(' ');

          return (
            <g key={probe.id}>
              {logs.length >= 2 && (
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isPrimary ? 2.6 : 1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {logs.map((pt) => (
                <g
                  key={pt.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() =>
                    setSelectedPoint({
                      label: probe.name.toUpperCase(),
                      tempF: pt.tempF,
                      timeMs: pt.timestamp,
                      kind: 'actual',
                    })
                  }
                >
                  <circle cx={toX(pt.timestamp)} cy={toY(pt.tempF)} r={10} fill="transparent" />
                  <circle
                    cx={toX(pt.timestamp)}
                    cy={toY(pt.tempF)}
                    r={isPrimary ? 4 : 3.2}
                    fill={strokeColor}
                    stroke="#1E1E1E"
                    strokeWidth={1.5}
                  />
                </g>
              ))}
            </g>
          );
        })}

        {/* X-Axis Time Labels */}
        {xTicks.map((t, idx) => (
          <text
            key={idx}
            x={toX(t)}
            y={height - 6}
            textAnchor={idx === 0 ? 'start' : idx === xTicks.length - 1 ? 'end' : 'middle'}
            fill="#6B7280"
            fontSize={9.5}
            fontWeight={600}
          >
            {formatAxisTime(t)}
          </text>
        ))}
      </svg>

      {selectedPoint && (
        <div
          style={{
            marginTop: 6,
            backgroundColor: '#151515',
            border: '1px solid #2E2E2E',
            borderRadius: 10,
            padding: '6px 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
          }}
        >
          <span>
            <strong style={{ color: selectedPoint.kind === 'projected' ? '#FF5500' : '#FFFFFF' }}>
              {selectedPoint.label}
            </strong>{' '}
            &bull; {formatAxisTime(selectedPoint.timeMs)}
          </span>
          <span className="tabular-nums" style={{ fontWeight: 700, color: '#34D399' }}>
            {selectedPoint.tempF.toFixed(1)}°F
          </span>
        </div>
      )}
    </div>
  );
};
