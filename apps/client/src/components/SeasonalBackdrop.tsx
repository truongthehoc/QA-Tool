import { useTheme } from '../context/ThemeContext';

const PARTICLE_SEEDS = [
  { left: '4%', delay: '0s', duration: '11s', size: 8, drift: '18px' },
  { left: '12%', delay: '3.2s', duration: '13s', size: 6, drift: '-14px' },
  { left: '21%', delay: '1.5s', duration: '10s', size: 10, drift: '22px' },
  { left: '30%', delay: '5.1s', duration: '14s', size: 7, drift: '-18px' },
  { left: '39%', delay: '2.4s', duration: '12s', size: 9, drift: '15px' },
  { left: '48%', delay: '6.8s', duration: '11s', size: 6, drift: '-12px' },
  { left: '57%', delay: '0.9s', duration: '15s', size: 11, drift: '24px' },
  { left: '66%', delay: '4.3s', duration: '12s', size: 7, drift: '-20px' },
  { left: '75%', delay: '2.1s', duration: '13s', size: 9, drift: '16px' },
  { left: '84%', delay: '5.9s', duration: '10.5s', size: 6, drift: '-16px' },
  { left: '92%', delay: '1.1s', duration: '14s', size: 10, drift: '20px' },
  { left: '96%', delay: '7.4s', duration: '12.5s', size: 7, drift: '-14px' },
];

export function SeasonalBackdrop() {
  const { activeSeasonal } = useTheme();

  if (activeSeasonal.id === 'default') return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* CHRISTMAS (Giáng sinh) */}
      {activeSeasonal.id === 'christmas' && (
        <>
          {/* Soft fairy-light garland along the top edge */}
          <svg
            viewBox="0 0 1200 72"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-0 h-16 w-full opacity-55"
          >
            <path
              d="M0,14 Q150,48 300,18 T600,22 T900,18 T1200,24"
              fill="none"
              stroke="rgba(22,101,52,0.35)"
              strokeWidth="2"
            />
            {[
              { x: 90, y: 29, c: '#ef4444' },
              { x: 210, y: 31, c: '#f59e0b' },
              { x: 330, y: 19, c: '#10b981' },
              { x: 460, y: 34, c: '#ef4444' },
              { x: 590, y: 23, c: '#f59e0b' },
              { x: 720, y: 13, c: '#38bdf8' },
              { x: 860, y: 20, c: '#ef4444' },
              { x: 1000, y: 28, c: '#10b981' },
              { x: 1120, y: 26, c: '#f59e0b' },
            ].map((b, i) => (
              <g key={i} className="seasonal-twinkle" style={{ animationDelay: `${i * 0.35}s` }}>
                <circle cx={b.x} cy={b.y} r="8" fill={b.c} opacity="0.22" />
                <circle cx={b.x} cy={b.y} r="3.5" fill={b.c} opacity="0.85" />
              </g>
            ))}
          </svg>

          {/* Stylized pine tree silhouette in bottom-right corner */}
          <svg
            viewBox="0 0 220 260"
            className="absolute -bottom-6 -right-4 h-60 w-52 opacity-22 dark:opacity-30"
          >
            <polygon points="110,18 68,90 152,90" fill="#15803d" />
            <polygon points="110,58 50,148 170,148" fill="#166534" />
            <polygon points="110,108 32,216 188,216" fill="#14532d" />
            <rect x="96" y="216" width="28" height="36" rx="4" fill="#78350f" />
            <polygon
              points="110,2 115,16 130,16 118,24 122,38 110,30 98,38 102,24 90,16 105,16"
              fill="#f59e0b"
            />
            <circle cx="95" cy="115" r="5" fill="#ef4444" />
            <circle cx="132" cy="138" r="5" fill="#fbbf24" />
            <circle cx="82" cy="182" r="5.5" fill="#ef4444" />
            <circle cx="140" cy="192" r="5" fill="#38bdf8" />
          </svg>

          {/* Falling snowflakes */}
          {PARTICLE_SEEDS.map((p, i) => (
            <span
              key={i}
              className="seasonal-snow absolute -top-6 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] dark:bg-sky-100"
              style={{
                left: p.left,
                width: `${p.size}px`,
                height: `${p.size}px`,
                opacity: i % 2 === 0 ? 0.8 : 0.5,
                animationDuration: p.duration,
                animationDelay: p.delay,
                ['--drift' as string]: p.drift,
              }}
            />
          ))}
        </>
      )}

      {/* TẾT NGUYÊN ĐÁN */}
      {activeSeasonal.id === 'tet' && (
        <>
          {/* Soft apricot blossom branch top-left */}
          <svg
            viewBox="0 0 280 220"
            className="absolute -left-4 -top-2 h-52 w-64 opacity-45 dark:opacity-35"
          >
            <path
              d="M0,18 Q90,55 170,40 T260,72"
              fill="none"
              stroke="#92400e"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M110,45 Q138,85 165,112"
              fill="none"
              stroke="#92400e"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {[
              { x: 65, y: 36, r: 9, c: '#fbbf24' },
              { x: 122, y: 48, r: 11, c: '#f43f5e' },
              { x: 175, y: 42, r: 10, c: '#fbbf24' },
              { x: 222, y: 58, r: 9, c: '#fb7185' },
              { x: 158, y: 102, r: 8, c: '#f59e0b' },
            ].map((f, i) => (
              <g key={i} transform={`translate(${f.x}, ${f.y})`}>
                {[0, 72, 144, 216, 288].map((deg) => (
                  <ellipse
                    key={deg}
                    cx="0"
                    cy={-f.r * 0.65}
                    rx={f.r * 0.48}
                    ry={f.r * 0.68}
                    fill={f.c}
                    opacity="0.72"
                    transform={`rotate(${deg})`}
                  />
                ))}
                <circle r={f.r * 0.28} fill="#fef08a" />
              </g>
            ))}
          </svg>

          {/* Hanging red lantern top-right */}
          <svg
            viewBox="0 0 120 190"
            className="seasonal-sway absolute right-12 top-0 h-44 w-28 origin-top opacity-45 dark:opacity-50"
          >
            <line x1="60" y1="0" x2="60" y2="34" stroke="#b91c1c" strokeWidth="2.5" />
            <rect x="44" y="34" width="32" height="8" rx="3" fill="#d97706" />
            <ellipse cx="60" cy="76" rx="36" ry="38" fill="#ef4444" opacity="0.88" />
            <ellipse cx="60" cy="76" rx="20" ry="38" fill="none" stroke="#f59e0b" strokeWidth="1.5" opacity="0.7" />
            <rect x="44" y="110" width="32" height="8" rx="3" fill="#d97706" />
            <line x1="60" y1="118" x2="60" y2="162" stroke="#f59e0b" strokeWidth="3" />
            <line x1="52" y1="118" x2="49" y2="150" stroke="#ef4444" strokeWidth="2" />
            <line x1="68" y1="118" x2="71" y2="150" stroke="#ef4444" strokeWidth="2" />
          </svg>

          {/* Drifting apricot / peach blossom petals */}
          {PARTICLE_SEEDS.map((p, i) => (
            <span
              key={i}
              className={`seasonal-petal absolute -top-6 rounded-tl-full rounded-br-full ${
                i % 2 === 0 ? 'bg-amber-300/75' : 'bg-rose-300/75'
              }`}
              style={{
                left: p.left,
                width: `${p.size + 4}px`,
                height: `${p.size}px`,
                animationDuration: p.duration,
                animationDelay: p.delay,
                ['--drift' as string]: p.drift,
              }}
            />
          ))}
        </>
      )}

      {/* GIỖ TỔ HÙNG VƯƠNG */}
      {activeSeasonal.id === 'hung-kings' && (
        <>
          {/* Stylized Dong Son bronze drum geometric halo watermark */}
          <svg
            viewBox="0 0 360 360"
            className="seasonal-spin-slow absolute -bottom-24 -right-24 h-96 w-96 opacity-18 dark:opacity-22"
          >
            <circle cx="180" cy="180" r="168" fill="none" stroke="#b45309" strokeWidth="3" strokeDasharray="10 8" />
            <circle cx="180" cy="180" r="142" fill="none" stroke="#92400e" strokeWidth="2" />
            <circle cx="180" cy="180" r="110" fill="none" stroke="#d97706" strokeWidth="4" strokeDasharray="6 10" />
            <circle cx="180" cy="180" r="76" fill="none" stroke="#b45309" strokeWidth="2" />
            <circle cx="180" cy="180" r="34" fill="#d97706" opacity="0.35" />
            {Array.from({ length: 12 }).map((_, i) => (
              <polygon
                key={i}
                points="180,108 172,148 188,148"
                fill="#b45309"
                transform={`rotate(${i * 30} 180 180)`}
              />
            ))}
          </svg>
          {PARTICLE_SEEDS.slice(0, 8).map((p, i) => (
            <span
              key={i}
              className="seasonal-float-up absolute bottom-0 rounded-full bg-amber-400/50 blur-[1px]"
              style={{
                left: p.left,
                width: `${p.size}px`,
                height: `${p.size}px`,
                animationDuration: p.duration,
                animationDelay: p.delay,
              }}
            />
          ))}
        </>
      )}

      {/* 30/4 - 1/5 & QUỐC KHÁNH 2/9 */}
      {(activeSeasonal.id === 'reunification' || activeSeasonal.id === 'national-day') && (
        <>
          {/* Stylized golden star & radiant glow in top-right */}
          <svg
            viewBox="0 0 260 260"
            className="absolute -right-8 -top-8 h-64 w-64 opacity-25 dark:opacity-30"
          >
            <circle cx="140" cy="120" r="105" fill="#ef4444" opacity="0.22" />
            <polygon
              points="140,42 158,96 215,96 169,129 186,184 140,150 94,184 111,129 65,96 122,96"
              fill="#f59e0b"
              className="seasonal-twinkle"
            />
          </svg>
          {PARTICLE_SEEDS.slice(0, 10).map((p, i) => (
            <span
              key={i}
              className={`seasonal-petal absolute -top-6 rounded-sm ${
                i % 2 === 0 ? 'bg-amber-400/65' : 'bg-red-400/55'
              }`}
              style={{
                left: p.left,
                width: `${p.size + 1}px`,
                height: `${p.size - 2}px`,
                animationDuration: p.duration,
                animationDelay: p.delay,
                ['--drift' as string]: p.drift,
              }}
            />
          ))}
        </>
      )}

      {/* TẾT ĐOAN NGỌ */}
      {activeSeasonal.id === 'doan-ngo' && (
        <>
          {/* Bamboo stem silhouette bottom-left */}
          <svg
            viewBox="0 0 180 280"
            className="absolute -bottom-4 -left-4 h-72 w-44 opacity-25 dark:opacity-30"
          >
            <path d="M52,280 Q58,180 48,40" fill="none" stroke="#059669" strokeWidth="9" strokeLinecap="round" />
            <path d="M96,280 Q92,195 108,85" fill="none" stroke="#10b981" strokeWidth="7" strokeLinecap="round" />
            {[
              { x: 52, y: 120, r: -35 },
              { x: 54, y: 165, r: 28 },
              { x: 99, y: 138, r: 35 },
              { x: 94, y: 195, r: -28 },
            ].map((l, i) => (
              <ellipse
                key={i}
                cx={l.x + 26}
                cy={l.y}
                rx="28"
                ry="7"
                fill="#059669"
                transform={`rotate(${l.r} ${l.x} ${l.y})`}
              />
            ))}
          </svg>
          {PARTICLE_SEEDS.map((p, i) => (
            <span
              key={i}
              className="seasonal-petal absolute -top-6 rounded-tl-full rounded-br-full bg-emerald-400/55"
              style={{
                left: p.left,
                width: `${p.size + 6}px`,
                height: `${p.size - 1}px`,
                animationDuration: p.duration,
                animationDelay: p.delay,
                ['--drift' as string]: p.drift,
              }}
            />
          ))}
        </>
      )}

      {/* TẾT TRUNG THU */}
      {activeSeasonal.id === 'mid-autumn' && (
        <>
          {/* Glowing full moon & soft cloud top-right */}
          <svg
            viewBox="0 0 260 220"
            className="absolute right-6 top-6 h-52 w-60 opacity-45 dark:opacity-55"
          >
            <circle cx="170" cy="84" r="64" fill="#fde68a" opacity="0.28" />
            <circle cx="170" cy="84" r="46" fill="#fef08a" opacity="0.88" />
            <path
              d="M72,126 Q92,102 124,114 Q145,98 176,118 Q198,116 202,132 Z"
              fill="#e0e7ff"
              opacity="0.72"
            />
          </svg>

          {/* Rising glowing sky lanterns */}
          {PARTICLE_SEEDS.slice(0, 7).map((p, i) => (
            <span
              key={i}
              className="seasonal-float-up absolute -bottom-8 rounded-t-full rounded-b-sm bg-gradient-to-b from-amber-300 to-orange-400 opacity-55 shadow-[0_0_14px_rgba(251,191,36,0.55)]"
              style={{
                left: p.left,
                width: `${p.size + 5}px`,
                height: `${p.size + 9}px`,
                animationDuration: `${14 + i * 1.4}s`,
                animationDelay: p.delay,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}
