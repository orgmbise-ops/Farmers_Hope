import React, { useState } from 'react';
import type { Language, SoilTelemetry } from '../types/farm';

interface TelemetryChartProps {
  history: SoilTelemetry[];
  lang: Language;
}

type MetricKey = 'soilMoisture' | 'airTemperature' | 'humidity' | 'ph' | 'ec';

export const TelemetryChart: React.FC<TelemetryChartProps> = ({ history, lang }) => {
  const [metric, setMetric] = useState<MetricKey>('soilMoisture');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const recent = history.slice(-14);

  const metricMeta: Record<
    MetricKey,
    { labelSw: string; labelEn: string; unit: string; color: string; min: number; max: number }
  > = {
    soilMoisture: {
      labelSw: 'Unyevu',
      labelEn: 'Moisture',
      unit: '%',
      color: '#5EA827',
      min: 0,
      max: 100,
    },
    airTemperature: {
      labelSw: 'Joto Anga',
      labelEn: 'Air °C',
      unit: '°C',
      color: '#D97706',
      min: 10,
      max: 45,
    },
    humidity: {
      labelSw: 'Hewa %',
      labelEn: 'Humidity',
      unit: '%',
      color: '#0EA5E9',
      min: 0,
      max: 100,
    },
    ph: {
      labelSw: 'pH',
      labelEn: 'pH',
      unit: '',
      color: '#0284C7',
      min: 4,
      max: 9,
    },
    ec: {
      labelSw: 'EC',
      labelEn: 'EC',
      unit: ' µS/cm',
      color: '#2F6B24',
      min: 0,
      max: 3000,
    },
  };

  const active = metricMeta[metric];
  const width = 640;
  const height = 220;
  const padX = 38;
  const padY = 22;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = recent.map((item, idx) => {
    const rawVal =
      metric === 'airTemperature'
        ? (item.airTemperature ?? item.temperature)
        : item[metric];
    const val = Number.isFinite(Number(rawVal)) ? Number(rawVal) : active.min;
    const norm = Math.max(0, Math.min(1, (val - active.min) / (active.max - active.min)));
    const x = recent.length === 1 ? padX + innerW / 2 : padX + (idx / (recent.length - 1)) * innerW;
    const y = padY + innerH - norm * innerH;
    return { x, y, val, item };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';

  const hovered = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="rounded-2xl border border-[#E4EAE0] bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-display text-base font-bold text-[#182414]">
            {lang === 'sw' ? 'Mwenendo wa Vipimo vya ESP32' : 'ESP32 Sensor Telemetry Trend'}
          </h3>
          {hovered && (
            <p className="mt-1 font-mono-tabular text-xs text-[#586852]">
              {new Date(hovered.item.recorded_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              · <span className="font-semibold text-[#182414]">{hovered.val}{active.unit}</span> · {hovered.item.source}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-1 rounded-2xl border border-[#E4EAE0] bg-[#F5F7F3] p-1 sm:inline-flex sm:rounded-full">
          {(Object.keys(metricMeta) as MetricKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setMetric(key)}
              className={`rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                metric === key
                  ? 'bg-[#82C841] text-[#13200D] font-semibold'
                  : 'text-[#586852] hover:text-[#182414]'
              }`}
            >
              {lang === 'sw' ? metricMeta[key].labelSw : metricMeta[key].labelEn}
            </button>
          ))}
        </div>
      </div>

      {recent.length === 0 ? (
        <div className="mt-6 flex h-44 items-center justify-center text-sm text-[#586852]">
          {lang === 'sw' ? 'Hakuna rekodi za vipimo bado.' : 'No telemetry points recorded yet.'}
        </div>
      ) : (
        <div className="mt-4 w-full">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-44 sm:h-52 w-full"
            role="img"
            aria-label="Soil telemetry trend chart"
          >
            <defs>
              <linearGradient id="shambaChartGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={active.color} stopOpacity="0.25" />
                <stop offset="100%" stopColor={active.color} stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = padY + innerH - step * innerH;
              const tickVal = Math.round(active.min + step * (active.max - active.min));
              return (
                <g key={step}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="#E4EAE0"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padX - 6}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#7C8C76] text-[10px] font-mono"
                  >
                    {tickVal}
                  </text>
                </g>
              );
            })}

            <path d={areaPath} fill="url(#shambaChartGrad)" />
            <path
              d={linePath}
              fill="none"
              stroke={active.color}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {points.map((p, idx) => (
              <g key={p.item.id}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hoverIdx === idx ? 5.5 : 3.5}
                  fill={hoverIdx === idx ? '#182414' : active.color}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => setHoverIdx(idx)}
                />
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
};
