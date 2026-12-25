import type { ReactNode } from 'react';

interface GaugeRingProps {
  label: string;
  icon: ReactNode;
  percent: number | null; // 0..100 or null when metric is unavailable
  centerValue: string;
  centerSub: string;
  footerLabel: string;
  accentColor: string;
  rightSlot?: ReactNode;
}

export function GaugeRing({
  label,
  icon,
  percent,
  centerValue,
  centerSub,
  footerLabel,
  accentColor,
  rightSlot,
}: GaugeRingProps) {
  const size = 112;
  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center">
      <div className="mb-2 flex min-h-[24px] items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
        {icon}
        <span>{label}</span>
        {rightSlot}
      </div>

      <div className="relative flex h-[112px] w-[112px] items-center justify-center">
        <svg width={size} height={size} className="-rotate-90 transform">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-200/90 dark:text-slate-700/80"
          />
          {percent !== null && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={accentColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700 ease-out"
            />
          )}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {centerValue}
          </span>
          <span className="mt-0.5 max-w-[74px] truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {centerSub}
          </span>
        </div>
      </div>

      <div
        className="mt-2.5 max-w-[160px] truncate text-center text-[11px] font-semibold text-slate-700 dark:text-slate-300"
        title={footerLabel}
      >
        {footerLabel}
      </div>
    </div>
  );
}
