import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  SEASONAL_THEMES,
  resolveSeasonalTheme,
  type SeasonalThemeMeta,
} from '../themes/seasonalThemes';
import type { AppConfig, FontScale, SeasonalThemeId, ThemeMode, UiMode } from '../types';
import { getAppConfig, saveAppConfig } from '../services/tauri';

interface ThemeContextValue {
  config: AppConfig;
  activeSeasonal: SeasonalThemeMeta;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setSeasonalTheme: (seasonal: SeasonalThemeId) => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  setUiMode: (mode: UiMode) => Promise<void>;
  setFontScale: (scale: FontScale) => Promise<void>;
  loading: boolean;
}

const DEFAULT_CONFIG: AppConfig = {
  theme: 'system',
  seasonal_theme: 'auto',
  ui_mode: 'pro',
  font_scale: 100,
  it_contact_name: null,
  it_contact_phone: null,
  it_contact_email: null,
  it_contact_note: null,
  compact_mode: false,
  last_checked_api: null,
};

const ThemeContext = createContext<ThemeContextValue>({
  config: DEFAULT_CONFIG,
  activeSeasonal: SEASONAL_THEMES[0],
  setTheme: async () => {},
  setSeasonalTheme: async () => {},
  updateConfig: async () => {},
  setUiMode: async () => {},
  setFontScale: async () => {},
  loading: false,
});

function applyFontScaleToDom(scale: FontScale) {
  const root = document.documentElement;
  root.style.fontSize = scale === 100 ? '' : `${scale}%`;
}

function applyThemeToDom(theme: ThemeMode, seasonal: SeasonalThemeId): SeasonalThemeMeta {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);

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
    setActiveSeasonal(applyThemeToDom('system', 'auto'));

    getAppConfig()
      .then((loaded) => {
        if (!active) return;
        const normalized: AppConfig = {
          ...DEFAULT_CONFIG,
          ...loaded,
          seasonal_theme: loaded.seasonal_theme ?? 'auto',
          ui_mode: loaded.ui_mode === 'simple' ? 'simple' : 'pro',
          font_scale:
            loaded.font_scale === 115 || loaded.font_scale === 130 ? loaded.font_scale : 100,
        };
        setConfig(normalized);
        setActiveSeasonal(applyThemeToDom(normalized.theme, normalized.seasonal_theme));
        applyFontScaleToDom(normalized.font_scale);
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

  const updateConfig = async (patch: Partial<AppConfig>) => {
    const next: AppConfig = { ...config, ...patch };
    setConfig(next);
    setActiveSeasonal(applyThemeToDom(next.theme, next.seasonal_theme));
    applyFontScaleToDom(next.font_scale);
    try {
      const saved = await saveAppConfig(next);
      setConfig(saved);
    } catch {
      // Keep UI responsive
    }
  };

  const setTheme = (theme: ThemeMode) => updateConfig({ theme });
  const setSeasonalTheme = (seasonal_theme: SeasonalThemeId) => updateConfig({ seasonal_theme });
  const setUiMode = (ui_mode: UiMode) => updateConfig({ ui_mode });
  const setFontScale = (font_scale: FontScale) => updateConfig({ font_scale });

  return (
    <ThemeContext.Provider
      value={{
        config,
        activeSeasonal,
        setTheme,
        setSeasonalTheme,
        updateConfig,
        setUiMode,
        setFontScale,
        loading,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
