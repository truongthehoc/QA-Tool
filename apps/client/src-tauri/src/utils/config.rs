use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use super::shell::app_data_dir;

fn default_seasonal_theme() -> String {
    "auto".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub theme: String, // "system" | "light" | "dark"
    #[serde(default = "default_seasonal_theme")]
    pub seasonal_theme: String, // "auto" | "default" | "christmas" | "tet" | ...
    pub compact_mode: bool,
    pub last_checked_api: Option<String>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            seasonal_theme: default_seasonal_theme(),
            compact_mode: false,
            last_checked_api: None,
        }
    }
}

fn config_path() -> PathBuf {
    app_data_dir().join("config.json")
}

#[tauri::command]
pub fn get_app_config() -> AppConfig {
    let path = config_path();
    if let Ok(content) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AppConfig>(&content) {
            return cfg;
        }
    }
    let default_cfg = AppConfig::default();
    let _ = save_app_config(default_cfg.clone());
    default_cfg
}

#[tauri::command]
pub fn save_app_config(config: AppConfig) -> Result<AppConfig, String> {
    let sanitized_theme = match config.theme.as_str() {
        "light" | "dark" | "system" => config.theme.clone(),
        _ => "system".to_string(),
    };
    let sanitized_seasonal = match config.seasonal_theme.as_str() {
        "auto" | "default" | "christmas" | "tet" | "hung-kings" | "reunification"
        | "doan-ngo" | "national-day" | "mid-autumn" => config.seasonal_theme.clone(),
        _ => "auto".to_string(),
    };
    let clean = AppConfig {
        theme: sanitized_theme,
        seasonal_theme: sanitized_seasonal,
        compact_mode: config.compact_mode,
        last_checked_api: config.last_checked_api,
    };
    let path = config_path();
    let json = serde_json::to_string_pretty(&clean)
        .map_err(|e| format!("Không thể tuần tự hóa cấu hình: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Không thể lưu cấu hình: {}", e))?;
    Ok(clean)
}
