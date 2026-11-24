import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';

interface SensorGaugeProps {
  label: string;
  value: number | null;
  unit: string;
  min: number;
  max: number;
  optimalRangeLabel: string;
  status: 'optimal' | 'warning' | 'critical' | 'empty';
  statusText: string;
}

export const SensorGauge: React.FC<SensorGaugeProps> = ({
  label,
  value,
  unit,
  min,
  max,
  optimalRangeLabel,
  status,
  statusText,
}) => {
  const hasValue = value !== null && Number.isFinite(value);
  const clamped = hasValue ? Math.max(min, Math.min(max, value)) : min;
  const pct = hasValue ? ((clamped - min) / (max - min)) * 100 : 0;

  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.75; // 270 degree gauge arc
  const arcLength = circumference * arcFraction;
  const filledLength = (pct / 100) * arcLength;

  const strokeColor =
    status === 'empty'
      ? '#CBD5C7'
      : status === 'critical'
        ? '#DC2626'
        : status === 'warning'
          ? '#D97706'
          : '#6AB82E';

  const statusColorClass =
    status === 'empty'
      ? 'text-[#7C8C76]'
      : status === 'critical'
        ? 'text-[#DC2626]'
        : status === 'warning'
          ? 'text-[#B45309]'
          : 'text-[#2E7D32]';

  const StatusIcon =
    status === 'empty'
      ? Info
      : status === 'critical'
        ? AlertTriangle
        : status === 'warning'
          ? Info
          : CheckCircle2;

  return (
    <div
      className={`rounded-2xl border p-4 shadow-xs transition-colors ${
        status === 'critical'
          ? 'border-[#FECACA] bg-[#FEF2F2]'
          : status === 'warning'
            ? 'border-[#FDE68A] bg-[#FFFBEB]'
            : 'border-[#E4EAE0] bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#182414]">{label}</p>
          <p className="mt-0.5 text-[11px] text-[#586852]">{optimalRangeLabel}</p>
        </div>
        <div className={`inline-flex items-center gap-1 text-xs font-semibold ${statusColorClass}`}>
          <StatusIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="whitespace-nowrap">{statusText}</span>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-4">
        <div className="relative h-20 w-20 sm:h-22 sm:w-22 shrink-0">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-[225deg]">
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="#E6ECE2"
              strokeWidth="8.5"
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeLinecap="round"
            />
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth="8.5"
              strokeDasharray={`${filledLength} ${circumference}`}
              strokeLinecap="round"
              className="transition-[stroke-dasharray] duration-300"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className={`font-mono-tabular text-base sm:text-lg font-bold ${
                hasValue ? 'text-[#182414]' : 'text-[#7C8C76]'
              }`}
            >
              {hasValue ? value : 'N/A'}
            </span>
            {hasValue && unit && <span className="text-[10px] text-[#586852]">{unit}</span>}
          </div>
        </div>

        <div className="flex-1 space-y-1.5 text-xs">
          <div className="flex justify-between text-[#586852]">
            <span>Min</span>
            <span className="font-mono-tabular">{min}{unit}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6ECE2]">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${pct}%`, backgroundColor: strokeColor }}
            />
          </div>
          <div className="flex justify-between text-[#586852]">
            <span>Max</span>
            <span className="font-mono-tabular">{max}{unit}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
