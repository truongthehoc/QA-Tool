import { useTheme } from '../context/ThemeContext';

type CornerSlot = 'sidebar-top-left' | 'content-top-right';

/**
 * Floating holiday corner ornaments anchored ON frame corners (z-20, pointer-events-none)
 * so the seasonal motif is clearly visible even above frosted glass cards.
 */
export function SeasonalCornerOrnament({ slot }: { slot: CornerSlot }) {
  const { activeSeasonal } = useTheme();
  const id = activeSeasonal.id;

  if (id === 'default') return null;

  if (slot === 'sidebar-top-left') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-2 -top-2.5 z-20 select-none"
      >
        {id === 'christmas' && (
          <svg viewBox="0 0 56 44" className="h-10 w-12 drop-shadow-sm">
            {/* Holly leaves & bright red berries */}
            <path d="M24,22 Q10,6 4,18 Q12,28 24,22 Z" fill="#16a34a" />
            <path d="M26,22 Q40,6 48,18 Q38,28 26,22 Z" fill="#15803d" />
            <path d="M24,24 Q14,34 8,28 Q16,18 24,24 Z" fill="#22c55e" opacity="0.85" />
            <circle cx="25" cy="21" r="4" fill="#ef4444" />
            <circle cx="20" cy="25" r="3.5" fill="#dc2626" />
            <circle cx="29" cy="25" r="3.5" fill="#b91c1c" />
            <circle cx="24" cy="19.5" r="1.2" fill="#fecaca" />
          </svg>
        )}

        {id === 'tet' && (
          <svg viewBox="0 0 56 48" className="h-10 w-12 drop-shadow-sm">
            <path d="M4,42 Q18,22 46,10" fill="none" stroke="#92400e" strokeWidth="2.5" strokeLinecap="round" />
            {[
              { x: 18, y: 24, c: '#fbbf24' },
              { x: 32, y: 15, c: '#f43f5e' },
              { x: 42, y: 12, c: '#facc15' },
            ].map((f, i) => (
              <g key={i} transform={`translate(${f.x}, ${f.y})`}>
                {[0, 72, 144, 216, 288].map((deg) => (
                  <ellipse
                    key={deg}
                    cx="0"
                    cy="-4.5"
                    rx="3.2"
                    ry="4.8"
                    fill={f.c}
                    transform={`rotate(${deg})`}
                  />
                ))}
                <circle r="2.2" fill="#fef08a" />
              </g>
            ))}
          </svg>
        )}

        {id === 'doan-ngo' && (
          <svg viewBox="0 0 52 44" className="h-9 w-11 drop-shadow-sm">
            <ellipse cx="20" cy="18" rx="14" ry="4.5" fill="#10b981" transform="rotate(-32 20 18)" />
            <ellipse cx="26" cy="24" rx="13" ry="4" fill="#059669" transform="rotate(14 26 24)" />
            <circle cx="14" cy="28" r="2.5" fill="#facc15" opacity="0.85" />
          </svg>
        )}

        {id === 'mid-autumn' && (
          <svg viewBox="0 0 44 48" className="seasonal-sway h-10 w-9 origin-top drop-shadow-sm">
            <line x1="22" y1="0" x2="22" y2="10" stroke="#b45309" strokeWidth="1.5" />
            <rect x="16" y="10" width="12" height="3" rx="1" fill="#d97706" />
            <ellipse cx="22" cy="24" rx="11" ry="12" fill="#f59e0b" />
            <rect x="16" y="35" width="12" height="3" rx="1" fill="#d97706" />
            <line x1="22" y1="38" x2="22" y2="46" stroke="#ef4444" strokeWidth="2" />
          </svg>
        )}

        {(id === 'hung-kings' || id === 'reunification' || id === 'national-day') && (
          <svg viewBox="0 0 40 40" className="h-8 w-8 drop-shadow-sm">
            <polygon
              points="20,4 24.5,14.5 36,15.5 27,23 29.8,34 20,28 10.2,34 13,23 4,15.5 15.5,14.5"
              fill={id === 'hung-kings' ? '#d97706' : '#f59e0b'}
            />
          </svg>
        )}
      </div>
    );
  }

  // content-top-right
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -right-2 -top-2.5 z-20 select-none"
    >
      {id === 'christmas' && (
        <svg viewBox="0 0 48 64" className="seasonal-sway h-12 w-10 origin-top drop-shadow-md">
          <line x1="24" y1="0" x2="24" y2="16" stroke="#94a3b8" strokeWidth="1.5" />
          <rect x="19" y="15" width="10" height="5" rx="2" fill="#f59e0b" />
          <circle cx="24" cy="34" r="15" fill="#ef4444" />
          <ellipse cx="19" cy="29" rx="4.5" ry="3" fill="#fecaca" opacity="0.65" transform="rotate(-30 19 29)" />
          <path d="M9,34 Q24,42 39,34" fill="none" stroke="#fef08a" strokeWidth="2" opacity="0.85" />
        </svg>
      )}

      {id === 'tet' && (
        <svg viewBox="0 0 48 68" className="seasonal-sway h-14 w-10 origin-top drop-shadow-md">
          <line x1="24" y1="0" x2="24" y2="12" stroke="#b91c1c" strokeWidth="1.8" />
          <rect x="17" y="11" width="14" height="4" rx="1.5" fill="#f59e0b" />
          <ellipse cx="24" cy="30" rx="15" ry="16" fill="#dc2626" />
          <ellipse cx="24" cy="30" rx="8" ry="16" fill="none" stroke="#fbbf24" strokeWidth="1.2" opacity="0.75" />
          <rect x="17" y="45" width="14" height="4" rx="1.5" fill="#f59e0b" />
          <line x1="24" y1="49" x2="24" y2="65" stroke="#f59e0b" strokeWidth="2.2" />
        </svg>
      )}

      {id === 'mid-autumn' && (
        <svg viewBox="0 0 56 56" className="h-11 w-11 drop-shadow-md">
          <circle cx="30" cy="24" r="18" fill="#fde68a" opacity="0.45" />
          <circle cx="30" cy="24" r="12" fill="#facc15" />
          <path d="M12,34 Q18,26 26,30 Q32,25 38,31 Q43,31 44,36 Z" fill="#e0e7ff" opacity="0.92" />
        </svg>
      )}

      {id === 'doan-ngo' && (
        <svg viewBox="0 0 48 44" className="h-9 w-10 drop-shadow-sm">
          <ellipse cx="26" cy="18" rx="14" ry="4.5" fill="#059669" transform="rotate(28 26 18)" />
          <ellipse cx="20" cy="24" rx="12" ry="4" fill="#34d399" transform="rotate(-18 20 24)" />
        </svg>
      )}

      {id === 'hung-kings' && (
        <svg viewBox="0 0 52 52" className="seasonal-spin-slow h-10 w-10 drop-shadow-sm">
          <circle cx="26" cy="26" r="21" fill="#fef3c7" stroke="#b45309" strokeWidth="2" strokeDasharray="5 3" />
          <circle cx="26" cy="26" r="12" fill="none" stroke="#d97706" strokeWidth="1.5" />
          <circle cx="26" cy="26" r="4.5" fill="#b45309" />
        </svg>
      )}

      {(id === 'reunification' || id === 'national-day') && (
        <svg viewBox="0 0 48 48" className="h-10 w-10 drop-shadow-md">
          <circle cx="24" cy="24" r="19" fill="#dc2626" opacity="0.9" />
          <polygon
            points="24,10 27.5,20 38,20 29.5,26.5 32.8,37 24,30.5 15.2,37 18.5,26.5 10,20 20.5,20"
            fill="#facc15"
          />
        </svg>
      )}
    </div>
  );
}
