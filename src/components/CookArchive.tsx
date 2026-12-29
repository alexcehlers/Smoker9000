import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { ATTRIBUTE_LABELS, ATTRIBUTES_BY_CATEGORY, CUT_PROFILES } from '../thermodynamics';
import type { ArchivedCook } from '../types';

interface CookArchiveProps {
  archive: ArchivedCook[];
  onUpdateNotes: (id: string, notes: string) => void;
  onDeleteCook: (id: string) => void;
}

function formatArchiveDate(ms: number): string {
  return new Date(ms).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).toUpperCase();
}

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function getAttributeLabel(cook: ArchivedCook): string {
  const options = ATTRIBUTES_BY_CATEGORY[cook.config.category]?.options ?? [];
  return (
    options.find((o) => o.value === cook.config.attribute)?.label ??
    ATTRIBUTE_LABELS[cook.config.attribute] ??
    cook.config.attribute
  );
}

export const CookArchive: React.FC<CookArchiveProps> = ({
  archive,
  onUpdateNotes,
  onDeleteCook,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <section style={{ marginTop: 24 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
          paddingLeft: 2,
          paddingRight: 2,
        }}
      >
        <span className="micro-label" style={{ color: '#9CA3AF' }}>
          COOK ARCHIVE
        </span>
        <span className="micro-label" style={{ color: '#6B7280' }}>
          {archive.length} {archive.length === 1 ? 'LOG' : 'LOGS'}
        </span>
      </div>

      {archive.length === 0 ? (
        <div
          className="tactical-card"
          style={{
            padding: '20px 16px',
            textAlign: 'center',
            color: '#6B7280',
            fontSize: 13,
          }}
        >
          No archived cooks yet. Completed sessions appear here with full telemetry curves.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {archive.map((cook) => {
            const isExpanded = expandedId === cook.id;
            const cutProfile = CUT_PROFILES[cook.config.cut];
            const primaryProbeId =
              cook.probes.find((p) => p.isPrimary)?.id ?? cook.probes[0]?.id ?? 'probe-1';
            const primaryLogs = cook.logs
              .filter((l) => l.probeId === primaryProbeId)
              .sort((a, b) => a.timestamp - b.timestamp);

            return (
              <div
                key={cook.id}
                className="tactical-card"
                style={{
                  padding: '14px 16px',
                  transition: 'border-color 150ms ease',
                  borderColor: isExpanded ? '#404040' : '#2E2E2E',
                }}
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : cook.id)}
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    color: 'inherit',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'block',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 6,
                    }}
                  >
                    <span className="micro-label" style={{ color: '#FF5500' }}>
                      {formatArchiveDate(cook.startedAt)}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="micro-label" style={{ color: '#9CA3AF' }}>
                        {cook.durationHours.toFixed(1)} HRS
                      </span>
                      {isExpanded ? (
                        <ChevronUp size={15} color="#9CA3AF" />
                      ) : (
                        <ChevronDown size={15} color="#6B7280" />
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div
                      className="font-display"
                      style={{
                        fontSize: 22,
                        fontWeight: 700,
                        letterSpacing: '0.02em',
                        lineHeight: 1.1,
                        textTransform: 'uppercase',
                      }}
                    >
                      {cutProfile?.label ?? cook.config.cut}
                    </div>
                    <div
                      className="tabular-nums"
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: '#D1D5DB',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {cook.config.weightLb} LBS &bull;{' '}
                      <span style={{ color: '#34D399' }}>{Math.round(cook.finalPullTempF)}°F</span>
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: '1px solid #2E2E2E',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    {/* Mini Sparkline */}
                    {primaryLogs.length >= 2 && (
                      <ArchiveSparkline
                        logs={primaryLogs}
                        targetTempF={cook.config.targetPullTempF}
                      />
                    )}

                    {/* Pull vs Serve Breakdown */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: 8,
                      }}
                    >
                      <InfoBox
                        label="PULLED FROM PIT"
                        value={`${formatClock(cook.finishedAt)} • ${Math.round(cook.finalPullTempF)}°F`}
                      />
                      <InfoBox
                        label="READY / SERVE"
                        value={`${formatClock(cook.projectedServeAt)} (${cook.restMinutes}m rest)`}
                      />
                      <InfoBox
                        label="WRAP & GRADE"
                        value={`${(cook.actualWrap?.strategy ?? cook.config.wrapStrategy).toUpperCase()} • ${getAttributeLabel(cook)}`}
                      />
                      <InfoBox
                        label="THERMAL PACE"
                        value={`PIT ${cook.config.pitTempF}°F • ${cook.observedDiffusivityRatio.toFixed(2)}x`}
                      />
                    </div>

                    {/* Environment Snapshot */}
                    <div
                      style={{
                        backgroundColor: '#151515',
                        border: '1px solid #2A2A2A',
                        borderRadius: 12,
                        padding: '8px 10px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span className="micro-label" style={{ color: '#9CA3AF', fontSize: 10 }}>
                        ALT {cook.config.environment.altitudeFt} FT
                      </span>
                      <span className="micro-label" style={{ color: '#9CA3AF', fontSize: 10 }}>
                        HUM {cook.config.environment.humidityPct}%
                      </span>
                      <span className="micro-label" style={{ color: '#9CA3AF', fontSize: 10 }}>
                        WIND {cook.config.environment.windMph} MPH
                      </span>
                      <span className="micro-label" style={{ color: '#9CA3AF', fontSize: 10 }}>
                        AMB {cook.config.environment.ambientTempF}°F
                      </span>
                    </div>

                    {/* Probe Logs Summary */}
                    {cook.logs.length > 0 && (
                      <div>
                        <div className="micro-label" style={{ color: '#9CA3AF', marginBottom: 6 }}>
                          RECORDED TELEMETRY ({cook.logs.length})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {cook.logs.slice(0, 12).map((l) => {
                            const probeName =
                              cook.probes.find((p) => p.id === l.probeId)?.name ?? 'Probe';
                            return (
                              <span
                                key={l.id}
                                className="tabular-nums"
                                style={{
                                  fontSize: 11,
                                  padding: '4px 8px',
                                  borderRadius: 8,
                                  backgroundColor: '#151515',
                                  border: '1px solid #2A2A2A',
                                  color: '#D1D5DB',
                                }}
                              >
                                {cook.probes.length > 1 ? `${probeName} ` : ''}
                                {formatClock(l.timestamp)} → <strong>{l.tempF}°F</strong>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Editable Journal Notes */}
                    <div>
                      <label
                        className="micro-label"
                        style={{ color: '#9CA3AF', display: 'block', marginBottom: 6 }}
                      >
                        PITMASTER NOTES
                      </label>
                      <textarea
                        rows={2}
                        value={cook.notes}
                        onChange={(e) => onUpdateNotes(cook.id, e.target.value)}
                        placeholder="Bark quality, pellet blend, tenderness, adjustments for next run..."
                        style={{
                          width: '100%',
                          backgroundColor: '#151515',
                          border: '1px solid #2E2E2E',
                          borderRadius: 10,
                          padding: '8px 10px',
                          color: '#FFFFFF',
                          fontSize: 13,
                          resize: 'vertical',
                          outline: 'none',
                          fontFamily: 'inherit',
                        }}
                      />
                    </div>

                    {/* Delete Cook */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      {confirmDeleteId === cook.id ? (
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <span style={{ fontSize: 12, color: '#9CA3AF' }}>Delete entry?</span>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCook(cook.id);
                              setConfirmDeleteId(null);
                            }}
                            style={{
                              backgroundColor: '#7F1D1D',
                              color: '#FCA5A5',
                              border: '1px solid #991B1B',
                              borderRadius: 8,
                              padding: '5px 10px',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            DELETE
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            style={{
                              backgroundColor: '#262626',
                              color: '#D1D5DB',
                              border: '1px solid #333',
                              borderRadius: 8,
                              padding: '5px 10px',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            CANCEL
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(cook.id)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            background: 'transparent',
                            border: 'none',
                            color: '#6B7280',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: '4px 6px',
                          }}
                        >
                          <Trash2 size={13} />
                          REMOVE LOG
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

const InfoBox: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div
    style={{
      backgroundColor: '#151515',
      border: '1px solid #2A2A2A',
      borderRadius: 12,
      padding: '8px 10px',
    }}
  >
    <div className="micro-label" style={{ color: '#6B7280', fontSize: 10, marginBottom: 3 }}>
      {label}
    </div>
    <div className="tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: '#F3F4F6' }}>
      {value}
    </div>
  </div>
);

const ArchiveSparkline: React.FC<{
  logs: { timestamp: number; tempF: number }[];
  targetTempF: number;
}> = ({ logs, targetTempF }) => {
  const width = 340;
  const height = 74;
  const padX = 8;
  const padY = 10;

  const minT = logs[0].timestamp;
  const maxT = Math.max(minT + 60_000, logs[logs.length - 1].timestamp);
  const allTemps = logs.map((l) => l.tempF).concat(targetTempF);
  const minF = Math.min(...allTemps) - 5;
  const maxF = Math.max(...allTemps) + 5;

  const toX = (t: number) => padX + ((t - minT) / (maxT - minT)) * (width - padX * 2);
  const toY = (f: number) =>
    height - padY - ((f - minF) / Math.max(1, maxF - minF)) * (height - padY * 2);

  const pathD = logs
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.timestamp).toFixed(1)} ${toY(pt.tempF).toFixed(1)}`)
    .join(' ');
  const targetY = toY(targetTempF);

  return (
    <div
      style={{
        backgroundColor: '#151515',
        border: '1px solid #2A2A2A',
        borderRadius: 12,
        padding: '6px 8px',
      }}
    >
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 68, display: 'block' }}>
        <line
          x1={padX}
          y1={targetY}
          x2={width - padX}
          y2={targetY}
          stroke="#FF5500"
          strokeOpacity={0.55}
          strokeDasharray="4 4"
          strokeWidth={1.2}
        />
        <path d={pathD} fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
        {logs.map((pt, i) => (
          <circle key={i} cx={toX(pt.timestamp)} cy={toY(pt.tempF)} r={2.8} fill="#FF5500" />
        ))}
      </svg>
    </div>
  );
};
