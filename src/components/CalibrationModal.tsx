import React, { useRef, useState } from 'react';
import { Download, Flame, RotateCcw, Save, Upload, X } from 'lucide-react';
import { DEFAULT_CALIBRATION, exportAllDataJson, importAllDataJson } from '../storage';
import { CUT_PROFILES } from '../thermodynamics';
import type { ArchivedCook, CookConfig, CookPreset, SmokerCalibration } from '../types';
import { NumericInput } from './NumericInput';

interface CalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  calibration: SmokerCalibration;
  onSaveCalibration: (cal: SmokerCalibration) => void;
  currentConfig: CookConfig;
  onLoadPreset: (config: CookConfig) => void;
  archive: ArchivedCook[];
  onDataImported: () => void;
}

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  isOpen,
  onClose,
  calibration,
  onSaveCalibration,
  currentConfig,
  onLoadPreset,
  archive,
  onDataImported,
}) => {
  const [presetName, setPresetName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const avgObservedRatio =
    archive.length > 0
      ? Math.round(
          (archive.reduce((acc, c) => acc + (c.observedDiffusivityRatio || 1), 0) / archive.length) *
            100
        ) / 100
      : null;

  const handleSavePreset = () => {
    const label =
      presetName.trim() || `${CUT_PROFILES[currentConfig.cut].shortLabel} (${currentConfig.weightLb} LB)`;
    const nextPreset: CookPreset = {
      id: `preset-${Date.now()}`,
      name: label,
      config: currentConfig,
      createdAt: Date.now(),
    };
    onSaveCalibration({
      ...calibration,
      presets: [nextPreset, ...calibration.presets].slice(0, 8),
    });
    setPresetName('');
    setStatusMsg(`Saved preset "${label}"`);
  };

  const handleExport = async () => {
    const json = await exportAllDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smoker9000-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg('Backup JSON downloaded.');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importAllDataJson(text);
      onDataImported();
      setStatusMsg('Backup restored successfully.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to restore backup.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        backgroundColor: 'rgba(0, 0, 0, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="tactical-card"
        style={{
          width: '100%',
          maxWidth: 400,
          maxHeight: '88dvh',
          overflowY: 'auto',
          padding: 18,
          backgroundColor: '#191919',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={18} color="#FF5500" />
            <span className="font-display" style={{ fontSize: 20, fontWeight: 700, letterSpacing: '0.04em' }}>
              PELLET PIT CALIBRATION
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#262626',
              border: '1px solid #333',
              borderRadius: 10,
              width: 34,
              height: 34,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#D1D5DB',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Pellet Smoker Parameters */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              backgroundColor: '#131313',
              border: '1px solid #2A2A2A',
              borderRadius: 14,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div className="micro-label" style={{ color: '#FF5500' }}>
              SMOKER PROFILE: PELLET FORCED-AIR
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                  PIT OFFSET (°F)
                </label>
                <NumericInput
                  value={calibration.pitOffsetF}
                  min={-50}
                  max={50}
                  step={1}
                  integer
                  allowNegative
                  showSteppers
                  suffix="°F"
                  ariaLabel="Pit offset in Fahrenheit"
                  onChange={(val) =>
                    onSaveCalibration({
                      ...calibration,
                      pitOffsetF: val,
                    })
                  }
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 6 }}>
                  {[-1, 1, 5].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        onSaveCalibration({
                          ...calibration,
                          pitOffsetF: Math.max(-50, Math.min(50, calibration.pitOffsetF + delta)),
                        })
                      }
                      className="btn-press tabular-nums"
                      style={{
                        minHeight: 44,
                        backgroundColor: '#1B1B1B',
                        border: '1px solid #333333',
                        borderRadius: 10,
                        color: '#E5E7EB',
                        fontSize: 13,
                        fontWeight: 800,
                      }}
                    >
                      {delta > 0 ? `+${delta}°` : `${delta}°`}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="micro-label" style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}>
                  THERMAL MULT (X)
                </label>
                <NumericInput
                  value={calibration.thermalFactor}
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  showSteppers
                  ariaLabel="Thermal multiplier"
                  onChange={(val) =>
                    onSaveCalibration({
                      ...calibration,
                      thermalFactor: val,
                    })
                  }
                />
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#1B1B1B',
                border: '1px solid #2E2E2E',
                borderRadius: 10,
                padding: '9px 12px',
                cursor: 'pointer',
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Water Pan in Chamber</div>
                <div style={{ fontSize: 11, color: '#9CA3AF' }}>+14% chamber humidity during stall</div>
              </div>
              <input
                type="checkbox"
                checked={calibration.waterPan}
                onChange={(e) =>
                  onSaveCalibration({ ...calibration, waterPan: e.target.checked })
                }
                style={{ width: 18, height: 18, accentColor: '#FF5500' }}
              />
            </label>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {avgObservedRatio !== null && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveCalibration({ ...calibration, thermalFactor: avgObservedRatio });
                    setStatusMsg(`Applied ${avgObservedRatio}x from ${archive.length} past cook(s).`);
                  }}
                  style={{
                    flex: 1,
                    backgroundColor: '#262626',
                    border: '1px solid #FF5500',
                    color: '#FF5500',
                    borderRadius: 10,
                    padding: '8px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  LEARN FROM ARCHIVE ({avgObservedRatio}x)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSaveCalibration({ ...DEFAULT_CALIBRATION, presets: calibration.presets });
                  setStatusMsg('Calibration reset to pellet baseline.');
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  backgroundColor: '#222',
                  border: '1px solid #333',
                  color: '#D1D5DB',
                  borderRadius: 10,
                  padding: '8px 10px',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={13} />
                RESET
              </button>
            </div>
          </div>

          {/* Saved Cook Presets */}
          <div
            style={{
              backgroundColor: '#131313',
              border: '1px solid #2A2A2A',
              borderRadius: 14,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="micro-label" style={{ color: '#9CA3AF' }}>
              COOK PRESETS
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="tactical-input"
                placeholder="Preset name (e.g. Weekend Brisket)"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                style={{ fontSize: 13, padding: '8px 10px' }}
              />
              <button
                type="button"
                onClick={handleSavePreset}
                style={{
                  backgroundColor: '#FF5500',
                  color: '#FFF',
                  border: 'none',
                  borderRadius: 10,
                  padding: '0 12px',
                  fontWeight: 700,
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <Save size={14} />
                SAVE
              </button>
            </div>

            {calibration.presets.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                {calibration.presets.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: '#1D1D1D',
                      border: '1px solid #2E2E2E',
                      borderRadius: 10,
                      padding: '8px 10px',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onLoadPreset(p.config);
                        onClose();
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#FFF',
                        textAlign: 'left',
                        cursor: 'pointer',
                        flex: 1,
                        padding: 0,
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{p.name}</div>
                      <div style={{ fontSize: 11, color: '#9CA3AF' }}>
                        {CUT_PROFILES[p.config.cut].label} • {p.config.weightLb} lb • {p.config.pitTempF}°F
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveCalibration({
                          ...calibration,
                          presets: calibration.presets.filter((x) => x.id !== p.id),
                        })
                      }
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#6B7280',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      DEL
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Local Storage JSON Backup */}
          <div
            style={{
              backgroundColor: '#131313',
              border: '1px solid #2A2A2A',
              borderRadius: 14,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="micro-label" style={{ color: '#9CA3AF' }}>
              LOCAL DATA BACKUP
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={handleExport}
                style={{
                  backgroundColor: '#232323',
                  border: '1px solid #333',
                  borderRadius: 10,
                  padding: '9px 10px',
                  color: '#FFF',
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  cursor: 'pointer',
                }}
              >
                <Download size={14} color="#FF5500" />
                EXPORT JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  backgroundColor: '#232323',
                  border: '1px solid #333',
                  borderRadius: 10,
                  padding: '9px 10px',
                  color: '#FFF',
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  cursor: 'pointer',
                }}
              >
                <Upload size={14} color="#34D399" />
                IMPORT JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImport}
                style={{ display: 'none' }}
              />
            </div>
          </div>

          {statusMsg && (
            <div
              style={{
                fontSize: 12,
                color: '#34D399',
                textAlign: 'center',
                fontWeight: 600,
              }}
            >
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
