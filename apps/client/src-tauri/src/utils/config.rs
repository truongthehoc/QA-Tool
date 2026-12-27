use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use super::shell::app_data_dir;

fn default_seasonal_theme() -> String {
    "auto".to_string()
}

fn default_ui_mode() -> String {
    "pro".to_string()
}

fn default_font_scale() -> u16 {
    100
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub theme: String, // "system" | "light" | "dark"
    #[serde(default = "default_seasonal_theme")]
    pub seasonal_theme: String, // "auto" | "default" | "christmas" | "tet" | ...
    #[serde(default = "default_ui_mode")]
    pub ui_mode: String, // "simple" | "pro"
    #[serde(default = "default_font_scale")]
    pub font_scale: u16, // 100 | 115 | 130
    #[serde(default)]
    pub it_contact_name: Option<String>,
    #[serde(default)]
    pub it_contact_phone: Option<String>,
    #[serde(default)]
    pub it_contact_email: Option<String>,
    #[serde(default)]
    pub it_contact_note: Option<String>,
    pub compact_mode: bool,
    pub last_checked_api: Option<String>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            seasonal_theme: default_seasonal_theme(),
            ui_mode: default_ui_mode(),
            font_scale: default_font_scale(),
            it_contact_name: None,
            it_contact_phone: None,
            it_contact_email: None,
            it_contact_note: None,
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

fn clean_opt_str(val: Option<String>, max_len: usize) -> Option<String> {
    val.map(|s| s.trim().chars().take(max_len).collect::<String>())
        .filter(|s| !s.is_empty())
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
    let sanitized_ui_mode = match config.ui_mode.as_str() {
        "simple" | "pro" => config.ui_mode.clone(),
        _ => "pro".to_string(),
    };
    let sanitized_font_scale = match config.font_scale {
        100 | 115 | 130 => config.font_scale,
        _ => 100,
    };
    let clean = AppConfig {
        theme: sanitized_theme,
        seasonal_theme: sanitized_seasonal,
        ui_mode: sanitized_ui_mode,
        font_scale: sanitized_font_scale,
        it_contact_name: clean_opt_str(config.it_contact_name, 100),
        it_contact_phone: clean_opt_str(config.it_contact_phone, 64),
        it_contact_email: clean_opt_str(config.it_contact_email, 128),
        it_contact_note: clean_opt_str(config.it_contact_note, 250),
        compact_mode: config.compact_mode,
        last_checked_api: config.last_checked_api,
    };
    let path = config_path();
    let json = serde_json::to_string_pretty(&clean)
        .map_err(|e| format!("Không thể tuần tự hóa cấu hình: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Không thể lưu cấu hình: {}", e))?;
    Ok(clean)
}
