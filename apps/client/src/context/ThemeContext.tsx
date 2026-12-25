import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  SEASONAL_THEMES,
  resolveSeasonalTheme,
  type SeasonalThemeMeta,
} from '../themes/seasonalThemes';
import type { AppConfig, SeasonalThemeId, ThemeMode } from '../types';
import { getAppConfig, saveAppConfig } from '../services/tauri';

interface ThemeContextValue {
  config: AppConfig;
  activeSeasonal: SeasonalThemeMeta;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setSeasonalTheme: (seasonal: SeasonalThemeId) => Promise<void>;
  loading: boolean;
}

const DEFAULT_CONFIG: AppConfig = {
  theme: 'system',
  seasonal_theme: 'auto',
  compact_mode: false,
  last_checked_api: null,
};

const ThemeContext = createContext<ThemeContextValue>({
  config: DEFAULT_CONFIG,
  activeSeasonal: SEASONAL_THEMES[0],
  setTheme: async () => {},
  setSeasonalTheme: async () => {},
  loading: false,
});

function applyThemeToDom(theme: ThemeMode, seasonal: SeasonalThemeId): SeasonalThemeMeta {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);

  // Remove any previous seasonal class and apply the resolved one
  for (const t of SEASONAL_THEMES) {
    if (t.cssClass) root.classList.remove(t.cssClass);
  }
  const resolved = resolveSeasonalTheme(seasonal);
  if (resolved.cssClass) {
    root.classList.add(resolved.cssClass);
  }
  return resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [activeSeasonal, setActiveSeasonal] = useState<SeasonalThemeMeta>(() =>
    resolveSeasonalTheme('auto')
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    // Apply auto holiday theme immediately to avoid flash on startup
    setActiveSeasonal(applyThemeToDom('system', 'auto'));

    getAppConfig()
      .then((loaded) => {
        if (!active) return;
        const normalized: AppConfig = {
          ...DEFAULT_CONFIG,
          ...loaded,
          seasonal_theme: loaded.seasonal_theme ?? 'auto',
        };
        setConfig(normalized);
        setActiveSeasonal(applyThemeToDom(normalized.theme, normalized.seasonal_theme));
      })
      .catch(() => {
        setActiveSeasonal(applyThemeToDom('system', 'auto'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (config.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setActiveSeasonal(applyThemeToDom('system', config.seasonal_theme));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [config.theme, config.seasonal_theme]);

  const setTheme = async (theme: ThemeMode) => {
    const next: AppConfig = { ...config, theme };
    setConfig(next);
    setActiveSeasonal(applyThemeToDom(next.theme, next.seasonal_theme));
    try {
      const saved = await saveAppConfig(next);
      setConfig(saved);
    } catch {
      // Keep UI responsive
    }
  };

  const setSeasonalTheme = async (seasonal_theme: SeasonalThemeId) => {
    const next: AppConfig = { ...config, seasonal_theme };
    setConfig(next);
    setActiveSeasonal(applyThemeToDom(next.theme, next.seasonal_theme));
    try {
      const saved = await saveAppConfig(next);
      setConfig(saved);
    } catch {
      // Keep UI responsive
    }
  };

  return (
    <ThemeContext.Provider
      value={{ config, activeSeasonal, setTheme, setSeasonalTheme, loading }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
