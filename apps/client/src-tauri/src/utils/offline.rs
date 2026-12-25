use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::time::Duration;

use super::shell::app_data_dir;

const PENDING_LOGS_FILE: &str = "pending_logs.jsonl";
const MAX_PENDING_LOGS: usize = 500;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflineSoftwareSummary {
    pub id: u64,
    pub slug: String,
    pub name: String,
    pub installer_type: String,
    pub local_filename: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflineStatusResponse {
    pub has_offline_packages: bool,
    pub has_manifest: bool,
    pub manifest_software_count: usize,
    pub pending_logs_count: usize,
    pub packages_dir: String,
}

pub fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// Returns `<exe_dir>\offline_packages`.
pub fn offline_packages_dir() -> PathBuf {
    exe_dir().join("offline_packages")
}

/// Returns `%APPDATA%\ITSupportTool\cache`.
pub fn metadata_cache_dir() -> PathBuf {
    let dir = app_data_dir().join("cache");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// Returns `%APPDATA%\ITSupportTool\pending_logs.jsonl`.
pub fn pending_logs_path() -> PathBuf {
    let dir = app_data_dir();
    let _ = fs::create_dir_all(&dir);
    dir.join(PENDING_LOGS_FILE)
}

/// Finds a pre-bundled installer inside `<exe_dir>\offline_packages\` without modifying it.
pub fn find_local_installer(
    slug: &str,
    installer_type: &str,
    local_filename: Option<&str>,
) -> Option<PathBuf> {
    let dir = offline_packages_dir();
    if !dir.exists() {
        return None;
    }

    if let Some(name) = local_filename {
        let trimmed = name.trim();
        // Prevent path traversal
        if !trimmed.is_empty() && !trimmed.contains(['/', '\\']) && !trimmed.contains("..") {
            let candidate = dir.join(trimmed);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    let fallback = dir.join(format!("{}.{}", slug, installer_type.to_ascii_lowercase()));
    if fallback.is_file() {
        return Some(fallback);
    }

    None
}

/// Appends one JSON log payload line to `%APPDATA%\ITSupportTool\pending_logs.jsonl`.
pub fn append_pending_log(payload_json: &str) {
    let path = pending_logs_path();

    if let Ok(existing) = fs::read_to_string(&path) {
        let lines: Vec<&str> = existing.lines().filter(|l| !l.trim().is_empty()).collect();
        if lines.len() >= MAX_PENDING_LOGS {
            let keep = &lines[lines.len() - (MAX_PENDING_LOGS - 1)..];
            let _ = fs::write(&path, format!("{}\n", keep.join("\n")));
        }
    }

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(file, "{}", payload_json.trim());
    }
}

fn count_pending_logs() -> usize {
    let path = pending_logs_path();
    fs::read_to_string(&path)
        .map(|content| content.lines().filter(|l| !l.trim().is_empty()).count())
        .unwrap_or(0)
}

#[tauri::command]
pub fn get_offline_status() -> OfflineStatusResponse {
    let dir = offline_packages_dir();
    let manifest_path = dir.join("manifest.json");
    let has_manifest = manifest_path.is_file();
    let manifest_software_count = if has_manifest {
        fs::read_to_string(&manifest_path)
            .ok()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
            .and_then(|v| v.get("softwares").and_then(|arr| arr.as_array()).map(|a| a.len()))
            .unwrap_or(0)
    } else {
        0
    };

    OfflineStatusResponse {
        has_offline_packages: dir.is_dir(),
        has_manifest,
        manifest_software_count,
        pending_logs_count: count_pending_logs(),
        packages_dir: dir.to_string_lossy().to_string(),
    }
}

#[tauri::command]
pub fn load_offline_manifest() -> Option<String> {
    let path = offline_packages_dir().join("manifest.json");
    fs::read_to_string(path).ok()
}

#[tauri::command]
pub fn save_metadata_cache(filename: String, content: String) -> Result<(), String> {
    let safe_name = match filename.as_str() {
        "softwares.json" | "bundles.json" | "manifest.json" => filename,
        _ => return Err("Tên file cache không hợp lệ.".to_string()),
    };
    let path = metadata_cache_dir().join(safe_name);
    fs::write(&path, content).map_err(|e| format!("Không thể lưu cache {}: {}", path.display(), e))
}

#[tauri::command]
pub fn load_metadata_cache(filename: String) -> Option<String> {
    let safe_name = match filename.as_str() {
        "softwares.json" | "bundles.json" | "manifest.json" => filename,
        _ => return None,
    };
    let path = metadata_cache_dir().join(safe_name);
    fs::read_to_string(path).ok()
}

#[tauri::command]
pub async fn flush_pending_logs(api_base_url: String) -> Result<usize, String> {
    let trimmed = api_base_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(0);
    }

    let path = pending_logs_path();
    let Ok(content) = fs::read_to_string(&path) else {
        return Ok(0);
    };

    let lines: Vec<String> = content
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(String::from)
        .collect();

    if lines.is_empty() {
        return Ok(0);
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    let url = format!("{}/logs", trimmed);
    let mut sent = 0usize;
    let mut remaining: Vec<String> = Vec::new();

    for line in lines {
        let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) else {
            continue; // drop corrupted lines
        };

        if !remaining.is_empty() {
            remaining.push(line);
            continue;
        }

        match client.post(&url).json(&value).send().await {
            Ok(res) if res.status().is_success() || res.status().is_client_error() => {
                sent += 1;
            }
            _ => {
                remaining.push(line);
            }
        }
    }

    if remaining.is_empty() {
        let _ = fs::remove_file(&path);
    } else {
        let _ = fs::write(&path, format!("{}\n", remaining.join("\n")));
    }

    Ok(sent)
}

#[tauri::command]
pub fn queue_pending_log(payload_json: String) {
    append_pending_log(&payload_json);
}
