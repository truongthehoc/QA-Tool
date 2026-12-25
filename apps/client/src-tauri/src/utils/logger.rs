use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;

use super::shell::{app_data_dir, backups_dir};

const MAX_LOG_ENTRIES: usize = 300;
const MAX_LOG_BYTES: u64 = 256 * 1024; // 256 KB compact local log

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalLogEntry {
    pub timestamp: String,
    pub level: String,  // "info" | "warning" | "error" | "success"
    pub source: String, // e.g. "printer_fix", "system_info"
    pub action: String,
    pub message: String,
}

fn log_dir() -> PathBuf {
    let dir = app_data_dir().join("logs");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn log_file_path() -> PathBuf {
    log_dir().join("client.log")
}

/// Appends a structured JSON-line entry to `%APPDATA%\ITSupportTool\logs\client.log`
/// and compacts the file automatically if it grows beyond MAX_LOG_BYTES.
pub fn write_log(level: &str, source: &str, action: &str, message: &str) {
    let entry = LocalLogEntry {
        timestamp: Utc::now().to_rfc3339(),
        level: level.to_string(),
        source: source.to_string(),
        action: action.to_string(),
        message: message.to_string(),
    };

    let Ok(line) = serde_json::to_string(&entry) else {
        return;
    };

    let path = log_file_path();

    // Rotate/trim if log exceeds compact limit
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > MAX_LOG_BYTES {
            if let Ok(content) = fs::read_to_string(&path) {
                let mut lines: Vec<&str> = content.lines().collect();
                if lines.len() > MAX_LOG_ENTRIES / 2 {
                    let start = lines.len() - (MAX_LOG_ENTRIES / 2);
                    lines = lines[start..].to_vec();
                }
                let _ = fs::write(&path, format!("{}\n", lines.join("\n")));
            }
        }
    }

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(file, "{}", line);
    }
}

#[tauri::command]
pub fn get_recent_logs(limit: Option<usize>) -> Vec<LocalLogEntry> {
    let max_items = limit.unwrap_or(100).min(MAX_LOG_ENTRIES);
    let path = log_file_path();
    let Ok(content) = fs::read_to_string(&path) else {
        return Vec::new();
    };

    let mut entries: Vec<LocalLogEntry> = content
        .lines()
        .filter_map(|line| serde_json::from_str::<LocalLogEntry>(line).ok())
        .collect();

    entries.reverse(); // Newest first
    entries.truncate(max_items);
    entries
}

#[tauri::command]
pub fn clear_local_logs() -> Result<(), String> {
    let path = log_file_path();
    if path.exists() {
        fs::write(&path, "").map_err(|e| format!("Không thể xóa log cục bộ: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
pub fn open_appdata_dir() -> Result<String, String> {
    let dir = app_data_dir();
    Command::new("explorer.exe")
        .arg(&dir)
        .spawn()
        .map_err(|e| format!("Không thể mở thư mục dữ liệu: {}", e))?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_backups_dir() -> Result<String, String> {
    let dir = backups_dir();
    Command::new("explorer.exe")
        .arg(&dir)
        .spawn()
        .map_err(|e| format!("Không thể mở thư mục backup Registry: {}", e))?;
    Ok(dir.to_string_lossy().to_string())
}
