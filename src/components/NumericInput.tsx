import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

interface NumericInputProps {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  allowNegative?: boolean;
  suffix?: string;
  ariaLabel?: string;
  showSteppers?: boolean;
  stepperDeltas?: number[];
  stepperUnit?: string;
  style?: React.CSSProperties;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min,
  max,
  step = 1,
  integer = false,
  allowNegative = false,
  suffix,
  ariaLabel,
  showSteppers = false,
  stepperDeltas,
  stepperUnit,
  style,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() => String(value));

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const clampValue = (num: number): number => {
    let next = num;
    if (integer) next = Math.round(next);
    if (typeof min === 'number') next = Math.max(min, next);
    if (typeof max === 'number') next = Math.min(max, next);
    // Avoid floating point drift like 6.5000000001
    return integer ? next : Math.round(next * 100) / 100;
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const pattern = allowNegative
      ? integer
        ? /^-?\d*$/
        : /^-?\d*\.?\d*$/
      : integer
        ? /^\d*$/
        : /^\d*\.?\d*$/;

    if (!pattern.test(raw)) return;
    setDraft(raw);

    if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;

    // Live-emit valid numbers within bounds without aggressively clamping mid-typing
    const inMin = typeof min !== 'number' || parsed >= min;
    const inMax = typeof max !== 'number' || parsed <= max;
    if (inMin && inMax) {
      onChange(integer ? Math.round(parsed) : parsed);
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    setDraft(String(value));
    // Select text on tap/focus so replacing a number takes 1 keystroke
    window.setTimeout(() => {
      try {
        e.target.select();
      } catch {
        // Ignore selection errors on unsupported inputs
      }
    }, 0);
  };

  const handleBlur = () => {
    setFocused(false);
    const parsed = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = clampValue(parsed);
    setDraft(String(clamped));
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  const adjustStep = (delta: number) => {
    const base = Number.isFinite(Number(draft)) ? Number(draft) : value;
    const next = clampValue(base + delta);
    setDraft(String(next));
    onChange(next);
  };

  const inputEl = (
    <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
      <input
        type="text"
        inputMode={integer && !allowNegative ? 'numeric' : 'decimal'}
        aria-label={ariaLabel}
        className="tactical-input"
        value={focused ? draft : String(value)}
        onChange={handleTextChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        style={{
          paddingRight: suffix ? 30 : 12,
          textAlign: showSteppers ? 'center' : 'left',
          minHeight: 42,
          ...style,
        }}
      />
      {suffix && (
        <span
          style={{
            position: 'absolute',
            right: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: 12,
            fontWeight: 700,
            color: '#6B7280',
            pointerEvents: 'none',
          }}
        >
          {suffix}
        </span>
      )}
    </div>
  );

  if (!showSteppers && (!stepperDeltas || stepperDeltas.length === 0)) {
    return inputEl;
  }

  // When stepperDeltas is provided, hide inline -/+ buttons and render one compact button row
  if (stepperDeltas && stepperDeltas.length > 0) {
    const unit = stepperUnit ?? (suffix && suffix.includes('°') ? '°' : '');
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {inputEl}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${stepperDeltas.length}, minmax(0, 1fr))`,
            gap: 6,
          }}
        >
          {stepperDeltas.map((delta) => (
            <button
              key={delta}
              type="button"
              onClick={() => adjustStep(delta)}
              aria-label={
                ariaLabel
                  ? `${delta > 0 ? 'Increase' : 'Decrease'} ${ariaLabel} by ${Math.abs(delta)}${unit}`
                  : `${delta > 0 ? '+' : ''}${delta}${unit}`
              }
              className="btn-press tabular-nums"
              style={{
                minHeight: 44,
                backgroundColor: '#151515',
                border: '1px solid #333333',
                borderRadius: 11,
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              {delta > 0 ? `+${delta}${unit}` : `${delta}${unit}`}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        onClick={() => adjustStep(-step)}
        aria-label={ariaLabel ? `Decrease ${ariaLabel}` : 'Decrease value'}
        className="btn-press"
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          backgroundColor: '#151515',
          border: '1px solid #333333',
          color: '#D1D5DB',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Minus size={16} />
      </button>
      {inputEl}
      <button
        type="button"
        onClick={() => adjustStep(step)}
        aria-label={ariaLabel ? `Increase ${ariaLabel}` : 'Increase value'}
        className="btn-press"
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          backgroundColor: '#151515',
          border: '1px solid #333333',
          color: '#D1D5DB',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Plus size={16} />
      </button>
    </div>
  );
};
