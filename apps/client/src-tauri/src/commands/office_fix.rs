use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

fn finalize_result(
    action_name: &str,
    ok: bool,
    message: String,
    steps: Vec<StepResult>,
    started: Instant,
) -> ActionResult {
    let duration_ms = started.elapsed().as_millis() as u64;
    let level = if ok { "success" } else { "error" };
    logger::write_log(level, "office_fix", action_name, &message);

    ActionResult {
        ok,
        action_name: action_name.to_string(),
        message,
        steps,
        duration_ms,
        backup_path: None,
    }
}

fn dir_size_bytes(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total += dir_size_bytes(&p);
            } else if let Ok(meta) = entry.metadata() {
                total += meta.len();
            }
        }
    }
    total
}

fn clear_dir_contents(path: &Path) -> (u64, usize) {
    let mut freed = 0u64;
    let mut failed = 0usize;
    if !path.is_dir() {
        return (0, 0);
    }
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let sz = dir_size_bytes(&p);
                if fs::remove_dir_all(&p).is_ok() {
                    freed += sz;
                } else {
                    failed += 1;
                }
            } else if let Ok(meta) = entry.metadata() {
                let sz = meta.len();
                if fs::remove_file(&p).is_ok() {
                    freed += sz;
                } else {
                    failed += 1;
                }
            }
        }
    }
    (freed, failed)
}

#[tauri::command]
pub fn close_hung_office_processes() -> ActionResult {
    let started = Instant::now();
    let targets = [
        "WINWORD.EXE",
        "EXCEL.EXE",
        "POWERPNT.EXE",
        "OUTLOOK.EXE",
        "ONENOTE.EXE",
    ];
    let mut steps = Vec::new();
    let mut killed_any = false;

    for exe in targets {
        match shell::run_hidden("taskkill.exe", &["/F", "/IM", exe]) {
            Ok(out) if out.success => {
                killed_any = true;
                steps.push(StepResult {
                    label: format!("Đóng tiến trình {}", exe),
                    status: "success".to_string(),
                    detail: "Đã buộc đóng tiến trình đang chạy / treo.".to_string(),
                });
            }
            _ => {
                steps.push(StepResult {
                    label: format!("Kiểm tra {}", exe),
                    status: "skipped".to_string(),
                    detail: "Không có tiến trình đang chạy.".to_string(),
                });
            }
        }
    }

    finalize_result(
        "close_hung_office_processes",
        true,
        if killed_any {
            "Đã đóng các tiến trình Office đang treo.".to_string()
        } else {
            "Không phát hiện tiến trình Office nào đang chạy.".to_string()
        },
        steps,
        started,
    )
}

#[tauri::command]
pub fn clean_office_cache() -> ActionResult {
    let started = Instant::now();
    let mut steps = Vec::new();
    let mut total_freed = 0u64;

    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        let targets = [
            ("Office File Cache", local.join(r"Microsoft\Office\16.0\OfficeFileCache")),
            ("Office Add-in Cache (WEF)", local.join(r"Microsoft\Office\16.0\Wef")),
        ];
        for (label, dir) in targets {
            if !dir.is_dir() {
                steps.push(StepResult {
                    label: label.to_string(),
                    status: "skipped".to_string(),
                    detail: "Không tìm thấy thư mục cache.".to_string(),
                });
                continue;
            }
            let (freed, failed) = clear_dir_contents(&dir);
            total_freed += freed;
            let mb = freed as f64 / (1024.0 * 1024.0);
            steps.push(StepResult {
                label: label.to_string(),
                status: if failed > 0 { "warning" } else { "success" }.to_string(),
                detail: format!(
                    "Đã xoá {:.1} MB{}",
                    mb,
                    if failed > 0 {
                        format!(" ({} file đang bị khoá — hãy đóng Office trước)", failed)
                    } else {
                        String::new()
                    }
                ),
            });
        }
    }

    // Remove stale ~$* Office lock files in %TEMP% and %APPDATA%\Microsoft\Templates
    let mut lock_dirs = vec![std::env::temp_dir()];
    if let Some(appdata) = std::env::var_os("APPDATA").map(PathBuf::from) {
        lock_dirs.push(appdata.join(r"Microsoft\Templates"));
    }

    let mut removed_locks = 0usize;
    let mut locked_locks = 0usize;
    for dir in lock_dirs {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("~$") {
                    if fs::remove_file(entry.path()).is_ok() {
                        removed_locks += 1;
                    } else {
                        locked_locks += 1;
                    }
                }
            }
        }
    }

    steps.push(StepResult {
        label: "Dọn file lock tạm (~$*)".to_string(),
        status: if locked_locks > 0 { "warning" } else { "success" }.to_string(),
        detail: format!(
            "Đã xoá {} file lock tạm{}.",
            removed_locks,
            if locked_locks > 0 {
                format!(" ({} file đang được sử dụng)", locked_locks)
            } else {
                String::new()
            }
        ),
    });

    let total_mb = total_freed as f64 / (1024.0 * 1024.0);
    finalize_result(
        "clean_office_cache",
        true,
        format!("Đã dọn cache Office ({:.1} MB) & {} file lock tạm.", total_mb, removed_locks),
        steps,
        started,
    )
}

#[tauri::command]
pub fn check_folder_access(target_path: String) -> ActionResult {
    let started = Instant::now();
    let trimmed = target_path.trim().trim_matches('"');
    if trimmed.is_empty() {
        return finalize_result(
            "check_folder_access",
            false,
            "Vui lòng nhập đường dẫn thư mục hoặc SMB (vd: \\\\server\\share).".to_string(),
            vec![StepResult {
                label: "Kiểm tra đường dẫn".to_string(),
                status: "error".to_string(),
                detail: "Đường dẫn không được để trống.".to_string(),
            }],
            started,
        );
    }

    let path = Path::new(trimmed);
    let mut steps = Vec::new();

    if !path.exists() {
        steps.push(StepResult {
            label: "Truy cập thư mục / SMB".to_string(),
            status: "error".to_string(),
            detail: format!("Không thể truy cập `{}`. Kiểm tra đường dẫn, mạng LAN hoặc tài khoản chia sẻ.", trimmed),
        });
        return finalize_result(
            "check_folder_access",
            false,
            "Không thể truy cập đường dẫn đã nhập.".to_string(),
            steps,
            started,
        );
    }

    let mut can_read = false;
    match fs::read_dir(path) {
        Ok(entries) => {
            can_read = true;
            let count = entries.take(500).count();
            steps.push(StepResult {
                label: "Quyền đọc (Read)".to_string(),
                status: "success".to_string(),
                detail: format!("Đọc thành công (phát hiện {} mục đầu tiên).", count),
            });
        }
        Err(e) => {
            steps.push(StepResult {
                label: "Quyền đọc (Read)".to_string(),
                status: "error".to_string(),
                detail: format!("Không có quyền đọc: {}", e),
            });
        }
    }

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let probe_path = path.join(format!(".it_tool_probe_{}.tmp", ts));
    let mut can_write = false;

    match File::create(&probe_path) {
        Ok(mut f) => {
            let _ = f.write_all(b"ok");
            drop(f);
            let _ = fs::remove_file(&probe_path);
            can_write = true;
            steps.push(StepResult {
                label: "Quyền ghi / sửa (Write)".to_string(),
                status: "success".to_string(),
                detail: "Ghi & xoá file kiểm thử thành công.".to_string(),
            });
        }
        Err(e) => {
            steps.push(StepResult {
                label: "Quyền ghi / sửa (Write)".to_string(),
                status: "warning".to_string(),
                detail: format!("Chỉ đọc hoặc bị chặn quyền ghi: {}", e),
            });
        }
    }

    let ok = can_read && can_write;
    finalize_result(
        "check_folder_access",
        ok,
        if ok {
            "Đường dẫn truy cập tốt (đầy đủ quyền Đọc & Ghi).".to_string()
        } else if can_read {
            "Truy cập được nhưng thiếu quyền Ghi (Read-only).".to_string()
        } else {
            "Thiếu quyền Đọc/Ghi tại đường dẫn này.".to_string()
        },
        steps,
        started,
    )
}

#[tauri::command]
pub fn open_office_safe_mode(app: String) -> Result<(), String> {
    let exe = match app.as_str() {
        "word" => "winword.exe",
        "excel" => "excel.exe",
        "outlook" => "outlook.exe",
        _ => return Err("Chỉ hỗ trợ word, excel, outlook.".to_string()),
    };
    Command::new("cmd.exe")
        .args(["/C", "start", "", exe, "/safe"])
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở {} ở chế độ Safe Mode: {}", exe, e))
}
