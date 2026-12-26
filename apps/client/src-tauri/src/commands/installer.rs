use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};
use tokio::fs::File;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::utils::{args, cache, hash, logger, offline, shell, toast};

#[cfg(target_os = "windows")]
use crate::utils::shell::CREATE_NO_WINDOW;

#[derive(Default)]
pub struct InstallQueueState {
    pub is_running: Arc<AtomicBool>,
    pub cancel_requested: Arc<AtomicBool>,
    pub silent_is_running: Arc<AtomicBool>,
    pub silent_cancel_requested: Arc<AtomicBool>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct InstallQueueItem {
    pub id: u64,
    pub slug: String,
    pub name: String,
    pub version: String,
    pub installer_type: String, // "exe" | "msi" | "zip"
    pub download_url: String,
    pub is_private_repo: bool,
    pub silent_args: String,
    pub sha256: Option<String>,
    pub timeout_seconds: u64,
    pub local_filename: Option<String>,
    pub action_type: Option<String>, // "install" | "update"
}

#[derive(Debug, Clone, Deserialize)]
pub struct StartInstallQueueRequest {
    pub items: Vec<InstallQueueItem>,
    pub api_base_url: Option<String>,
    pub client_version: String,
    pub hostname: String,
    pub os_version: Option<String>,
    pub ipv4: Option<String>,
    #[serde(default)]
    pub silent: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallProgressEvent {
    pub software_id: u64,
    pub status: String, // "queued" | "downloading" | "verifying" | "installing" | "success" | "reboot_required" | "failed" | "skipped"
    pub progress: u8,   // 0..=100
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub exit_code: Option<i32>,
    pub message: Option<String>,
    pub duration_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallBatchSummary {
    pub total: usize,
    pub success: usize,
    pub reboot_required: usize,
    pub failed: usize,
    pub skipped: usize,
    pub cancelled: bool,
}

#[derive(Debug, Serialize)]
struct RemoteLogPayload {
    software_id: u64,
    software_name: String,
    action_type: String,
    action_name: Option<String>,
    client_version: String,
    hostname: String,
    os_version: Option<String>,
    ipv4: Option<String>,
    status: String, // "success" | "reboot_required" | "failed" | "timeout"
    exit_code: Option<i32>,
    duration_ms: u64,
    error_message: Option<String>,
}

fn is_allowed_download_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    lower.starts_with("https://")
        || lower.starts_with("http://localhost")
        || lower.starts_with("http://127.0.0.1")
}

fn resolve_download_url(item: &InstallQueueItem, api_base_url: &Option<String>) -> Result<String, String> {
    if item.is_private_repo {
        let base = api_base_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                "Phần mềm thuộc Private repo nhưng chưa cấu hình VITE_API_BASE_URL.".to_string()
            })?;
        let trimmed = base.trim_end_matches('/');
        let url = format!("{}/softwares/{}/download", trimmed, item.id);
        if !is_allowed_download_url(&url) {
            return Err("URL tải từ API phải sử dụng HTTPS (hoặc localhost khi dev).".to_string());
        }
        return Ok(url);
    }

    let url = item.download_url.trim().to_string();
    if !is_allowed_download_url(&url) {
        return Err("Chỉ cho phép tải bộ cài qua giao thức HTTPS (hoặc localhost khi dev).".to_string());
    }
    Ok(url)
}

fn emit_progress(app: &AppHandle, emit_events: bool, event: InstallProgressEvent) {
    if emit_events {
        let _ = app.emit("install-progress", event);
    }
}

async fn wait_for_cancel(cancel_requested: &Arc<AtomicBool>) {
    while !cancel_requested.load(Ordering::SeqCst) {
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
}

fn installer_filename(item: &InstallQueueItem) -> String {
    let slug = cache::sanitize_slug(&item.slug);
    let ext = match item.installer_type.to_ascii_lowercase().as_str() {
        "msi" => "msi",
        "zip" => "zip",
        "clickonce" => "application",
        "bat" => "bat",
        _ => "exe",
    };
    format!("{}.{}", slug, ext)
}

async fn send_remote_log(
    client: &reqwest::Client,
    api_base_url: &Option<String>,
    payload: RemoteLogPayload,
) {
    let serialized = serde_json::to_string(&payload).ok();
    let Some(base) = api_base_url.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        if let Some(line) = serialized {
            offline::append_pending_log(&line);
        }
        return;
    };
    let url = format!("{}/logs", base.trim_end_matches('/'));
    let res = client
        .post(url)
        .timeout(Duration::from_secs(5))
        .json(&payload)
        .send()
        .await;

    match res {
        Ok(r) if r.status().is_success() || r.status().is_client_error() => {}
        _ => {
            if let Some(line) = serialized {
                offline::append_pending_log(&line);
            }
        }
    }
}

async fn kill_process_tree(pid: Option<u32>) {
    if let Some(p) = pid {
        let mut cmd = Command::new("taskkill.exe");
        cmd.args(["/F", "/T", "/PID", &p.to_string()]);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.output().await;
    }
}

async fn process_single_item(
    app: &AppHandle,
    client: &reqwest::Client,
    cancel_requested: &Arc<AtomicBool>,
    item: &InstallQueueItem,
    api_base_url: &Option<String>,
    meta: &StartInstallQueueRequest,
) -> (&'static str, Option<i32>, String, u64) {
    let started = Instant::now();
    let emit_events = !meta.silent;

    if cancel_requested.load(Ordering::SeqCst) {
        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "skipped".to_string(),
                progress: 0,
                downloaded_bytes: 0,
                total_bytes: None,
                exit_code: None,
                message: Some("Đã hủy hàng đợi trước khi tải.".to_string()),
                duration_ms: Some(0),
            },
        );
        return ("skipped", None, "Đã hủy hàng đợi trước khi tải.".to_string(), 0);
    }

    // Validate installer type early
    let installer_type = item.installer_type.to_ascii_lowercase();
    if installer_type != "exe"
        && installer_type != "msi"
        && installer_type != "clickonce"
        && installer_type != "bat"
    {
        let msg = format!(
            "Loại bộ cài `{}` chưa hỗ trợ tự động cài (hỗ trợ exe, msi, clickonce, bat).",
            installer_type
        );
        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "failed".to_string(),
                progress: 0,
                downloaded_bytes: 0,
                total_bytes: None,
                exit_code: None,
                message: Some(msg.clone()),
                duration_ms: Some(started.elapsed().as_millis() as u64),
            },
        );
        return ("failed", None, msg, started.elapsed().as_millis() as u64);
    }

    // Check elevation before installing
    if !shell::is_elevated() {
        let msg = "Thiếu quyền Administrator để cài đặt phần mềm ngầm.".to_string();
        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "failed".to_string(),
                progress: 0,
                downloaded_bytes: 0,
                total_bytes: None,
                exit_code: None,
                message: Some(msg.clone()),
                duration_ms: Some(started.elapsed().as_millis() as u64),
            },
        );
        return ("failed", None, msg, started.elapsed().as_millis() as u64);
    }

    // 1. Prepare temp folder %TEMP%\IT_Tool_Cache\<slug>\
    let item_dir = match cache::prepare_item_dir(&item.slug) {
        Ok(d) => d,
        Err(e) => {
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "failed".to_string(),
                    progress: 0,
                    downloaded_bytes: 0,
                    total_bytes: None,
                    exit_code: None,
                    message: Some(e.clone()),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                },
            );
            return ("failed", None, e, started.elapsed().as_millis() as u64);
        }
    };

    let file_path: PathBuf = item_dir.join(installer_filename(item));

    // 2. Prefer local offline package if present (never delete original file)
    let local_source = offline::find_local_installer(
        &item.slug,
        &item.installer_type,
        item.local_filename.as_deref(),
    );

    let (downloaded_bytes, total_bytes): (u64, Option<u64>) = if let Some(local_path) = local_source {
        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "downloading".to_string(),
                progress: 50,
                downloaded_bytes: 0,
                total_bytes: None,
                exit_code: None,
                message: Some("Đang sao chép bộ cài từ offline_packages...".to_string()),
                duration_ms: None,
            },
        );
        match tokio::fs::copy(&local_path, &file_path).await {
            Ok(bytes) => {
                emit_progress(
                    app,
                    emit_events,
                    InstallProgressEvent {
                        software_id: item.id,
                        status: "downloading".to_string(),
                        progress: 100,
                        downloaded_bytes: bytes,
                        total_bytes: Some(bytes),
                        exit_code: None,
                        message: Some("Đã sẵn sàng từ gói Offline.".to_string()),
                        duration_ms: None,
                    },
                );
                (bytes, Some(bytes))
            }
            Err(e) => {
                cache::cleanup_item_dir(&item_dir);
                let msg = format!("Lỗi đọc bộ cài offline {:?}: {}", local_path, e);
                return ("failed", None, msg, started.elapsed().as_millis() as u64);
            }
        }
    } else {
        let download_url = match resolve_download_url(item, api_base_url) {
            Ok(u) => u,
            Err(e) => {
                cache::cleanup_item_dir(&item_dir);
                emit_progress(
                    app,
                    emit_events,
                    InstallProgressEvent {
                        software_id: item.id,
                        status: "failed".to_string(),
                        progress: 0,
                        downloaded_bytes: 0,
                        total_bytes: None,
                        exit_code: None,
                        message: Some(e.clone()),
                        duration_ms: Some(started.elapsed().as_millis() as u64),
                    },
                );
                return ("failed", None, e, started.elapsed().as_millis() as u64);
            }
        };

        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "downloading".to_string(),
                progress: 0,
                downloaded_bytes: 0,
                total_bytes: None,
                exit_code: None,
                message: Some("Đang kết nối tải bộ cài...".to_string()),
                duration_ms: None,
            },
        );

    let response = tokio::select! {
        _ = wait_for_cancel(cancel_requested) => {
            cache::cleanup_item_dir(&item_dir);
            let msg = "Đã hủy hàng đợi khi đang kết nối tải file.".to_string();
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "skipped".to_string(),
                    progress: 0,
                    downloaded_bytes: 0,
                    total_bytes: None,
                    exit_code: None,
                    message: Some(msg.clone()),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                },
            );
            return ("skipped", None, msg, started.elapsed().as_millis() as u64);
        }
        res = client
            .get(&download_url)
            .timeout(Duration::from_secs(300))
            .send() => match res {
                Ok(r) => r,
                Err(e) => {
                    cache::cleanup_item_dir(&item_dir);
                    let msg = format!("Lỗi tải file: {}", e);
                    emit_progress(
                        app,
                        emit_events,
                        InstallProgressEvent {
                            software_id: item.id,
                            status: "failed".to_string(),
                            progress: 0,
                            downloaded_bytes: 0,
                            total_bytes: None,
                            exit_code: None,
                            message: Some(msg.clone()),
                            duration_ms: Some(started.elapsed().as_millis() as u64),
                        },
                    );
                    return ("failed", None, msg, started.elapsed().as_millis() as u64);
                }
            }
    };

    if !response.status().is_success() {
        let status_code = response.status();
        cache::cleanup_item_dir(&item_dir);
        let msg = format!("Máy chủ tải file trả về HTTP {}.", status_code);
        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "failed".to_string(),
                progress: 0,
                downloaded_bytes: 0,
                total_bytes: None,
                exit_code: None,
                message: Some(msg.clone()),
                duration_ms: Some(started.elapsed().as_millis() as u64),
            },
        );
        return ("failed", None, msg, started.elapsed().as_millis() as u64);
    }

    let total_bytes = response.content_length();
    let mut downloaded_bytes: u64 = 0;
    let mut last_emit = Instant::now();
    let mut last_pct: u8 = 0;

    let mut file = match File::create(&file_path).await {
        Ok(f) => f,
        Err(e) => {
            cache::cleanup_item_dir(&item_dir);
            let msg = format!("Không thể ghi file tạm: {}", e);
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "failed".to_string(),
                    progress: 0,
                    downloaded_bytes: 0,
                    total_bytes,
                    exit_code: None,
                    message: Some(msg.clone()),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                },
            );
            return ("failed", None, msg, started.elapsed().as_millis() as u64);
        }
    };

    let mut stream = response.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        if cancel_requested.load(Ordering::SeqCst) {
            drop(file);
            cache::cleanup_item_dir(&item_dir);
            let msg = "Đã hủy hàng đợi khi đang tải file.".to_string();
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "skipped".to_string(),
                    progress: last_pct,
                    downloaded_bytes,
                    total_bytes,
                    exit_code: None,
                    message: Some(msg.clone()),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                },
            );
            return ("skipped", None, msg, started.elapsed().as_millis() as u64);
        }

        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                drop(file);
                cache::cleanup_item_dir(&item_dir);
                let msg = format!("Kết nối tải bị gián đoạn: {}", e);
                emit_progress(
                    app,
                    emit_events,
                    InstallProgressEvent {
                        software_id: item.id,
                        status: "failed".to_string(),
                        progress: last_pct,
                        downloaded_bytes,
                        total_bytes,
                        exit_code: None,
                        message: Some(msg.clone()),
                        duration_ms: Some(started.elapsed().as_millis() as u64),
                    },
                );
                return ("failed", None, msg, started.elapsed().as_millis() as u64);
            }
        };

        if let Err(e) = file.write_all(&chunk).await {
            drop(file);
            cache::cleanup_item_dir(&item_dir);
            let msg = format!("Lỗi ghi dữ liệu xuống đĩa: {}", e);
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "failed".to_string(),
                    progress: last_pct,
                    downloaded_bytes,
                    total_bytes,
                    exit_code: None,
                    message: Some(msg.clone()),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                },
            );
            return ("failed", None, msg, started.elapsed().as_millis() as u64);
        }

        downloaded_bytes += chunk.len() as u64;
        let pct = match total_bytes {
            Some(total) if total > 0 => {
                ((downloaded_bytes as f64 / total as f64) * 100.0).min(100.0) as u8
            }
            _ => 0,
        };

        if pct != last_pct || last_emit.elapsed() >= Duration::from_millis(150) {
            last_pct = pct;
            last_emit = Instant::now();
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "downloading".to_string(),
                    progress: pct,
                    downloaded_bytes,
                    total_bytes,
                    exit_code: None,
                    message: None,
                    duration_ms: None,
                },
            );
        }
    }

        if let Err(e) = file.flush().await {
            drop(file);
            cache::cleanup_item_dir(&item_dir);
            let msg = format!("Lỗi hoàn tất ghi file tạm: {}", e);
            return ("failed", None, msg, started.elapsed().as_millis() as u64);
        }
        drop(file);
        (downloaded_bytes, total_bytes)
    };

    // 3. Verify SHA-256 if provided
    if let Some(expected_raw) = item.sha256.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let expected = expected_raw.to_ascii_lowercase();
        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "verifying".to_string(),
                progress: 100,
                downloaded_bytes,
                total_bytes,
                exit_code: None,
                message: Some("Đang kiểm tra chữ ký SHA-256...".to_string()),
                duration_ms: None,
            },
        );

        let verify_path = file_path.clone();
        let actual_res = tauri::async_runtime::spawn_blocking(move || {
            hash::compute_sha256_hex(&verify_path)
        })
        .await;

        let actual = match actual_res {
            Ok(Ok(h)) => h,
            Ok(Err(e)) => {
                cache::cleanup_item_dir(&item_dir);
                emit_progress(
                    app,
                    emit_events,
                    InstallProgressEvent {
                        software_id: item.id,
                        status: "failed".to_string(),
                        progress: 100,
                        downloaded_bytes,
                        total_bytes,
                        exit_code: None,
                        message: Some(e.clone()),
                        duration_ms: Some(started.elapsed().as_millis() as u64),
                    },
                );
                return ("failed", None, e, started.elapsed().as_millis() as u64);
            }
            Err(e) => {
                cache::cleanup_item_dir(&item_dir);
                let msg = format!("Lỗi luồng kiểm tra SHA-256: {}", e);
                return ("failed", None, msg, started.elapsed().as_millis() as u64);
            }
        };

        if actual != expected {
            cache::cleanup_item_dir(&item_dir);
            let msg = format!(
                "Sai lệch SHA-256! Mong đợi {}..., thực tế {}... (đã xóa file tạm).",
                &expected[..expected.len().min(12)],
                &actual[..actual.len().min(12)]
            );
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "failed".to_string(),
                    progress: 100,
                    downloaded_bytes,
                    total_bytes,
                    exit_code: None,
                    message: Some(msg.clone()),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                },
            );
            return ("failed", None, msg, started.elapsed().as_millis() as u64);
        }
    }

    // Safe cancel check right before starting installer (never kill msiexec mid-commit)
    if cancel_requested.load(Ordering::SeqCst) {
        cache::cleanup_item_dir(&item_dir);
        let msg = "Đã hủy hàng đợi trước khi khởi chạy trình cài đặt.".to_string();
        emit_progress(
            app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "skipped".to_string(),
                progress: 100,
                downloaded_bytes,
                total_bytes,
                exit_code: None,
                message: Some(msg.clone()),
                duration_ms: Some(started.elapsed().as_millis() as u64),
            },
        );
        return ("skipped", None, msg, started.elapsed().as_millis() as u64);
    }

    // 4. Execute silent installer directly (no shell string concatenation)
    emit_progress(
        app,
        emit_events,
        InstallProgressEvent {
            software_id: item.id,
            status: "installing".to_string(),
            progress: 100,
            downloaded_bytes,
            total_bytes,
            exit_code: None,
            message: Some("Đang cài đặt ngầm...".to_string()),
            duration_ms: None,
        },
    );

    let file_path_str = file_path.to_string_lossy().to_string();
    let mut cmd = if installer_type == "msi" {
        let mut c = Command::new("msiexec.exe");
        let msi_args = args::build_msi_args(&file_path_str, &item.silent_args);
        c.args(msi_args);
        c
    } else if installer_type == "bat" {
        let mut c = Command::new("cmd.exe");
        c.args(["/C", &file_path_str]);
        let bat_args = args::parse_args(&item.silent_args);
        if !bat_args.is_empty() {
            c.args(bat_args);
        }
        c
    } else if installer_type == "clickonce" {
        // Launch ClickOnce (.application) manifest via Windows ClickOnce Deployment Host.
        // Prefer the original remote HTTPS URL when available so relative `Application Files\`
        // resolve cleanly; fall back to local downloaded manifest path.
        let target = if !item.is_private_repo && is_allowed_download_url(&item.download_url) {
            item.download_url.trim().to_string()
        } else {
            file_path_str.clone()
        };
        let mut c = Command::new("rundll32.exe");
        c.args(["dfshim.dll,ShOpenVerbApplication", &target]);
        c
    } else {
        let mut c = Command::new(&file_path);
        let exe_args = args::parse_args(&item.silent_args);
        if !exe_args.is_empty() {
            c.args(exe_args);
        }
        c
    };

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            cache::cleanup_item_dir(&item_dir);
            let msg = format!("Không thể khởi chạy trình cài đặt: {}", e);
            emit_progress(
                app,
                emit_events,
                InstallProgressEvent {
                    software_id: item.id,
                    status: "failed".to_string(),
                    progress: 100,
                    downloaded_bytes,
                    total_bytes,
                    exit_code: None,
                    message: Some(msg.clone()),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                },
            );
            return ("failed", None, msg, started.elapsed().as_millis() as u64);
        }
    };

    let pid = child.id();
    let timeout_secs = item.timeout_seconds.clamp(30, 3600);
    let can_kill_on_cancel = installer_type != "msi";

    let (final_status, exit_code, message) = tokio::select! {
        wait_res = child.wait() => match wait_res {
            Ok(status) => {
                let code = status.code();
                match code {
                    Some(0) => (
                        "success",
                        Some(0),
                        if installer_type == "clickonce" {
                            "Đã khởi chạy trình cài đặt ClickOnce (.application).".to_string()
                        } else {
                            "Cài đặt thành công.".to_string()
                        },
                    ),
                    Some(3010) => (
                        "reboot_required",
                        Some(3010),
                        "Cài đặt thành công — cần khởi động lại máy (exit code 3010).".to_string(),
                    ),
                    Some(1641) => (
                        "reboot_required",
                        Some(1641),
                        "Trình cài đặt đã yêu cầu/khởi động lại máy (exit code 1641).".to_string(),
                    ),
                    Some(c) => (
                        "failed",
                        Some(c),
                        format!("Cài đặt thất bại (exit code {}).", c),
                    ),
                    None => (
                        "failed",
                        None,
                        "Tiến trình cài đặt kết thúc bất thường không trả exit code.".to_string(),
                    ),
                }
            }
            Err(e) => (
                "failed",
                None,
                format!("Lỗi chờ tiến trình cài đặt: {}", e),
            ),
        },
        _ = wait_for_cancel(cancel_requested), if can_kill_on_cancel => {
            kill_process_tree(pid).await;
            (
                "skipped",
                None,
                "Đã hủy cài đặt theo yêu cầu.".to_string(),
            )
        }
        _ = tokio::time::sleep(Duration::from_secs(timeout_secs)) => {
            kill_process_tree(pid).await;
            (
                "timeout",
                None,
                format!("Quá thời gian cài đặt ({} giây) — đã dừng tiến trình.", timeout_secs),
            )
        }
    };

    // 5. Always clean up temp files
    cache::cleanup_item_dir(&item_dir);
    let duration_ms = started.elapsed().as_millis() as u64;

    // UI status maps "timeout" into "failed" badge with timeout message
    let ui_status = if final_status == "timeout" {
        "failed"
    } else {
        final_status
    };

    emit_progress(
        app,
        emit_events,
        InstallProgressEvent {
            software_id: item.id,
            status: ui_status.to_string(),
            progress: 100,
            downloaded_bytes,
            total_bytes,
            exit_code,
            message: Some(message.clone()),
            duration_ms: Some(duration_ms),
        },
    );

    // Log locally
    let local_level = match final_status {
        "success" => "success",
        "reboot_required" | "skipped" => "warning",
        _ => "error",
    };
    logger::write_log(
        local_level,
        "installer",
        &item.slug,
        &format!("{} ({}): {}", item.name, item.version, message),
    );

    // Best-effort remote log POST /api/v1/logs (API only accepts success/reboot_required/failed/timeout)
    if final_status != "skipped" {
        let error_message = if final_status == "success" {
            None
        } else {
            Some(message.chars().take(4000).collect())
        };
        send_remote_log(
            client,
            api_base_url,
            RemoteLogPayload {
                software_id: item.id,
                software_name: item.name.clone(),
                action_type: item.action_type.clone().unwrap_or_else(|| "install".to_string()),
                action_name: None,
                client_version: meta.client_version.clone(),
                hostname: meta.hostname.clone(),
                os_version: meta.os_version.clone(),
                ipv4: meta.ipv4.clone(),
                status: final_status.to_string(),
                exit_code,
                duration_ms,
                error_message,
            },
        )
        .await;
    }

    (final_status, exit_code, message, duration_ms)
}

#[tauri::command]
pub async fn start_install_queue(
    app: AppHandle,
    state: State<'_, InstallQueueState>,
    request: StartInstallQueueRequest,
) -> Result<(), String> {
    if request.items.is_empty() {
        return Err("Danh sách phần mềm cần cài đặt đang trống.".to_string());
    }

    let is_silent = request.silent;
    let (target_running, target_cancel) = if is_silent {
        (&state.silent_is_running, &state.silent_cancel_requested)
    } else {
        (&state.is_running, &state.cancel_requested)
    };

    if target_running
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(if is_silent {
            "Đang có tiến trình cập nhật Agent nền chạy.".to_string()
        } else {
            "Đang có một hàng đợi cài đặt khác chạy.".to_string()
        });
    }

    target_cancel.store(false, Ordering::SeqCst);

    let is_running = Arc::clone(target_running);
    let cancel_requested = Arc::clone(target_cancel);
    let emit_events = !is_silent;

    // Emit initial queued status for all selected items (user queue only)
    for item in &request.items {
        emit_progress(
            &app,
            emit_events,
            InstallProgressEvent {
                software_id: item.id,
                status: "queued".to_string(),
                progress: 0,
                downloaded_bytes: 0,
                total_bytes: None,
                exit_code: None,
                message: Some("Đang chờ trong hàng đợi...".to_string()),
                duration_ms: None,
            },
        );
    }

    tauri::async_runtime::spawn(async move {
        let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.error("Quá nhiều lần chuyển hướng (tối đa 5 lần).");
            }
            let url = attempt.url();
            let scheme = url.scheme();
            let host = url.host_str().unwrap_or("");
            let allowed = scheme == "https"
                || (scheme == "http" && (host == "localhost" || host == "127.0.0.1"));
            if !allowed {
                return attempt.error("Chặn redirect tới URL không phải HTTPS an toàn.");
            }
            attempt.follow()
        });

        let client = reqwest::Client::builder()
            .user_agent(format!("ITSupportTool/{}", request.client_version))
            .redirect(redirect_policy)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        let mut summary = InstallBatchSummary {
            total: request.items.len(),
            success: 0,
            reboot_required: 0,
            failed: 0,
            skipped: 0,
            cancelled: false,
        };

        for item in &request.items {
            let (status, _code, _msg, _dur) = process_single_item(
                &app,
                &client,
                &cancel_requested,
                item,
                &request.api_base_url,
                &request,
            )
            .await;

            match status {
                "success" => summary.success += 1,
                "reboot_required" => summary.reboot_required += 1,
                "skipped" => summary.skipped += 1,
                _ => summary.failed += 1,
            }
        }

        summary.cancelled = cancel_requested.load(Ordering::SeqCst);
        is_running.store(false, Ordering::SeqCst);
        cancel_requested.store(false, Ordering::SeqCst);

        if !request.silent {
            let title = if summary.cancelled {
                "Hàng đợi cài đặt đã dừng"
            } else {
                "Hoàn tất cài đặt phần mềm"
            };
            let mut parts = Vec::new();
            parts.push(format!("Thành công: {}", summary.success));
            if summary.reboot_required > 0 {
                parts.push(format!("Cần reboot: {}", summary.reboot_required));
            }
            if summary.failed > 0 {
                parts.push(format!("Lỗi: {}", summary.failed));
            }
            if summary.skipped > 0 {
                parts.push(format!("Bỏ qua: {}", summary.skipped));
            }
            let body = parts.join(" · ");

            toast::show_windows_toast(title, &body);
            let _ = app.emit("install-batch-complete", summary);
        }
    });

    Ok(())
}

/// Requests safe cancellation of the user install queue.
/// Non-MSI processes are terminated promptly; in-flight `msiexec` is allowed to finish safely.
#[tauri::command]
pub fn cancel_install_queue(state: State<'_, InstallQueueState>) -> bool {
    if state.is_running.load(Ordering::SeqCst) {
        state.cancel_requested.store(true, Ordering::SeqCst);
        return true;
    }
    false
}

#[tauri::command]
pub fn get_install_queue_running(state: State<'_, InstallQueueState>) -> bool {
    state.is_running.load(Ordering::SeqCst)
}
