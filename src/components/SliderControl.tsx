import React from 'react';

interface SliderControlProps {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  decimals?: number;
  accent?: 'sky' | 'amber';
  resetHint?: string;
  onChange: (value: number) => void;
}

export const SliderControl: React.FC<SliderControlProps> = ({
  label,
  value,
  defaultValue,
  min,
  max,
  step = 0.01,
  unit = '',
  decimals = 2,
  accent = 'sky',
  resetHint,
  onChange,
}) => {
  const formatted =
    decimals === 0 ? Math.round(value).toString() : value.toFixed(decimals);

  return (
    <div className="space-y-1.5" title={resetHint}>
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300 font-medium truncate pr-2">{label}</span>
        <button
          type="button"
          onDoubleClick={() => onChange(defaultValue)}
          className="font-mono text-[11px] tabular-nums text-slate-400 hover:text-sky-300 transition-colors px-1 rounded bg-[#181c26] border border-[#252b3b]"
          title={resetHint}
        >
          {formatted}
          {unit}
        </button>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onDoubleClick={() => onChange(defaultValue)}
        className={`w-full studio-slider ${accent === 'amber' ? 'amber' : ''}`}
      />
    </div>
  );
};
