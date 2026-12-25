import type { SeasonalThemeId } from '../types';

export interface SeasonalThemeMeta {
  id: Exclude<SeasonalThemeId, 'auto'>;
  name: string;
  dateLabel: string;
  cssClass: string;
  swatch: string; // CSS gradient for compact preview pill
  badgeClass: string;
}

export const SEASONAL_THEMES: SeasonalThemeMeta[] = [
  {
    id: 'default',
    name: 'Mặc định',
    dateLabel: 'Quanh năm',
    cssClass: '',
    swatch: 'linear-gradient(135deg, #bae6fd 0%, #f1f7ff 50%, #ddd6fe 100%)',
    badgeClass: 'text-sky-700 bg-sky-50/90 ring-sky-200/80 dark:text-sky-300 dark:bg-sky-950/60 dark:ring-sky-800/60',
  },
  {
    id: 'christmas',
    name: 'Giáng sinh',
    dateLabel: '20/12 – 26/12',
    cssClass: 'theme-christmas',
    swatch: 'linear-gradient(135deg, #bbf7d0 0%, #f0f9ff 50%, #fecaca 100%)',
    badgeClass: 'text-rose-700 bg-rose-50/90 ring-rose-200/80 dark:text-rose-300 dark:bg-rose-950/60 dark:ring-rose-800/60',
  },
  {
    id: 'tet',
    name: 'Tết Nguyên Đán',
    dateLabel: 'Âm lịch 27/12 – 07/01',
    cssClass: 'theme-tet',
    swatch: 'linear-gradient(135deg, #fde68a 0%, #fff7ed 48%, #fecdd3 100%)',
    badgeClass: 'text-red-700 bg-amber-50/90 ring-amber-200/90 dark:text-amber-300 dark:bg-red-950/60 dark:ring-amber-800/60',
  },
  {
    id: 'hung-kings',
    name: 'Giỗ Tổ Hùng Vương',
    dateLabel: 'Âm lịch 10/03',
    cssClass: 'theme-hung-kings',
    swatch: 'linear-gradient(135deg, #fed7aa 0%, #fefce8 55%, #fde68a 100%)',
    badgeClass: 'text-amber-800 bg-amber-50/90 ring-amber-200/90 dark:text-amber-300 dark:bg-amber-950/60 dark:ring-amber-800/60',
  },
  {
    id: 'reunification',
    name: '30/4 – 1/5',
    dateLabel: '28/04 – 02/05',
    cssClass: 'theme-reunification',
    swatch: 'linear-gradient(135deg, #bae6fd 0%, #fef9c3 55%, #fecaca 100%)',
    badgeClass: 'text-red-700 bg-red-50/90 ring-red-200/80 dark:text-red-300 dark:bg-red-950/60 dark:ring-red-800/60',
  },
  {
    id: 'doan-ngo',
    name: 'Tết Đoan Ngọ',
    dateLabel: 'Âm lịch 05/05',
    cssClass: 'theme-doan-ngo',
    swatch: 'linear-gradient(135deg, #a7f3d0 0%, #f0fdfa 52%, #fef08a 100%)',
    badgeClass: 'text-emerald-700 bg-emerald-50/90 ring-emerald-200/80 dark:text-emerald-300 dark:bg-emerald-950/60 dark:ring-emerald-800/60',
  },
  {
    id: 'national-day',
    name: 'Quốc khánh 2/9',
    dateLabel: '31/08 – 03/09',
    cssClass: 'theme-national-day',
    swatch: 'linear-gradient(135deg, #fecaca 0%, #fffbeb 52%, #fde047 100%)',
    badgeClass: 'text-red-700 bg-amber-50/90 ring-red-200/80 dark:text-amber-300 dark:bg-red-950/60 dark:ring-red-800/60',
  },
  {
    id: 'mid-autumn',
    name: 'Tết Trung Thu',
    dateLabel: 'Âm lịch 15/08',
    cssClass: 'theme-mid-autumn',
    swatch: 'linear-gradient(135deg, #fde68a 0%, #f5f3ff 52%, #c4b5fd 100%)',
    badgeClass: 'text-amber-800 bg-amber-50/90 ring-amber-200/80 dark:text-amber-300 dark:bg-violet-950/60 dark:ring-violet-800/60',
  },
];

interface DateWindow {
  theme: Exclude<SeasonalThemeId, 'auto'>;
  start: string; // MM-DD or YYYY-MM-DD
  end: string;
}

const FIXED_WINDOWS: DateWindow[] = [
  { theme: 'christmas', start: '12-20', end: '12-26' },
  { theme: 'reunification', start: '04-28', end: '05-02' },
  { theme: 'national-day', start: '08-31', end: '09-03' },
];

// Solar date ranges for major Vietnamese lunar holidays (2025–2030)
const LUNAR_WINDOWS_BY_YEAR: DateWindow[] = [
  // Tết Nguyên Đán
  { theme: 'tet', start: '2025-01-26', end: '2025-02-05' },
  { theme: 'tet', start: '2026-02-14', end: '2026-02-23' },
  { theme: 'tet', start: '2027-02-03', end: '2027-02-12' },
  { theme: 'tet', start: '2028-01-23', end: '2028-02-02' },
  { theme: 'tet', start: '2029-02-10', end: '2029-02-19' },
  { theme: 'tet', start: '2030-01-31', end: '2030-02-09' },
  // Giỗ Tổ Hùng Vương (10/3 âm lịch)
  { theme: 'hung-kings', start: '2025-04-06', end: '2025-04-08' },
  { theme: 'hung-kings', start: '2026-04-25', end: '2026-04-27' },
  { theme: 'hung-kings', start: '2027-04-15', end: '2027-04-17' },
  { theme: 'hung-kings', start: '2028-04-03', end: '2028-04-05' },
  { theme: 'hung-kings', start: '2029-04-22', end: '2029-04-24' },
  { theme: 'hung-kings', start: '2030-04-11', end: '2030-04-13' },
  // Tết Đoan Ngọ (5/5 âm lịch)
  { theme: 'doan-ngo', start: '2025-05-30', end: '2025-06-01' },
  { theme: 'doan-ngo', start: '2026-06-18', end: '2026-06-20' },
  { theme: 'doan-ngo', start: '2027-06-08', end: '2027-06-10' },
  { theme: 'doan-ngo', start: '2028-05-27', end: '2028-05-29' },
  { theme: 'doan-ngo', start: '2029-06-15', end: '2029-06-17' },
  { theme: 'doan-ngo', start: '2030-06-04', end: '2030-06-06' },
  // Tết Trung Thu (15/8 âm lịch)
  { theme: 'mid-autumn', start: '2025-10-04', end: '2025-10-07' },
  { theme: 'mid-autumn', start: '2026-09-23', end: '2026-09-26' },
  { theme: 'mid-autumn', start: '2027-09-13', end: '2027-09-16' },
  { theme: 'mid-autumn', start: '2028-10-01', end: '2028-10-04' },
  { theme: 'mid-autumn', start: '2029-09-20', end: '2029-09-23' },
  { theme: 'mid-autumn', start: '2030-09-10', end: '2030-09-13' },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function detectHolidayTheme(date = new Date()): Exclude<SeasonalThemeId, 'auto'> {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const ymd = `${y}-${m}-${d}`;
  const md = `${m}-${d}`;

  for (const w of LUNAR_WINDOWS_BY_YEAR) {
    if (ymd >= w.start && ymd <= w.end) {
      return w.theme;
    }
  }
  for (const w of FIXED_WINDOWS) {
    if (md >= w.start && md <= w.end) {
      return w.theme;
    }
  }
  return 'default';
}

export function resolveSeasonalTheme(
  selected: SeasonalThemeId,
  date = new Date()
): SeasonalThemeMeta {
  const id = selected === 'auto' ? detectHolidayTheme(date) : selected;
  return SEASONAL_THEMES.find((t) => t.id === id) ?? SEASONAL_THEMES[0];
}
