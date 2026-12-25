use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tokio::fs::File;
use tokio::io::AsyncWriteExt;
use futures_util::StreamExt;

use crate::utils::{cache, logger, shell};

#[cfg(target_os = "windows")]
use crate::utils::shell::CREATE_NO_WINDOW;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetFxVersionStatus {
    pub id: String,       // "net35" | "net48" | "net481"
    pub name: String,
    pub description: String,
    pub installed: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolActionResult {
    pub ok: bool,
    pub message: String,
    pub detail: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
struct NetFxRaw {
    net35: bool,
    net4x_release: Option<u32>,
    net4x_version: Option<String>,
}

#[tauri::command]
pub async fn get_netfx_status() -> Result<Vec<NetFxVersionStatus>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$n35 = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v3.5' -Name 'Install' -ErrorAction SilentlyContinue).Install
$n4 = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full' -ErrorAction SilentlyContinue
[PSCustomObject]@{
  net35 = [bool]($n35 -eq 1)
  net4x_release = if ($n4 -and $null -ne $n4.Release) { [uint32]$n4.Release } else { $null }
  net4x_version = if ($n4 -and $n4.Version) { [string]$n4.Version } else { $null }
} | ConvertTo-Json -Compress
"#;

        let raw = shell::run_powershell(script)
            .ok()
            .filter(|o| o.success && !o.stdout.is_empty())
            .and_then(|o| serde_json::from_str::<NetFxRaw>(&o.stdout).ok())
            .unwrap_or_default();

        let rel = raw.net4x_release.unwrap_or(0);
        let ver_str = raw.net4x_version.unwrap_or_else(|| "Chưa cài".to_string());

        let has_48 = rel >= 528040;
        let has_481 = rel >= 533320;

        Ok(vec![
            NetFxVersionStatus {
                id: "net35".to_string(),
                name: ".NET Framework 3.5".to_string(),
                description: "Bao gồm 2.0 & 3.0 — cài trực tiếp qua Windows Feature (DISM)".to_string(),
                installed: raw.net35,
                detail: if raw.net35 {
                    "Đã bật trên hệ thống".to_string()
                } else {
                    "Chưa kích hoạt".to_string()
                },
            },
            NetFxVersionStatus {
                id: "net48".to_string(),
                name: ".NET Framework 4.8".to_string(),
                description: "Tương thích rộng cho phần mềm doanh nghiệp & HIS".to_string(),
                installed: has_48,
                detail: if has_48 {
                    format!("Đã cài (v{}, Release {})", ver_str, rel)
                } else if rel > 0 {
                    format!("Bản cũ hơn (v{}, Release {})", ver_str, rel)
                } else {
                    "Chưa cài đặt".to_string()
                },
            },
            NetFxVersionStatus {
                id: "net481".to_string(),
                name: ".NET Framework 4.8.1".to_string(),
                description: "Phiên bản .NET Framework mới nhất của Microsoft".to_string(),
                installed: has_481,
                detail: if has_481 {
                    format!("Đã cài (v{}, Release {})", ver_str, rel)
                } else if rel > 0 {
                    format!("Hiện tại: v{} (Release {})", ver_str, rel)
                } else {
                    "Chưa cài đặt".to_string()
                },
            },
        ])
    })
    .await
    .map_err(|e| format!("Lỗi kiểm tra .NET Framework: {}", e))?
}

#[tauri::command]
pub async fn install_netfx(id: String) -> Result<ToolActionResult, String> {
    if !shell::is_elevated() {
        return Ok(ToolActionResult {
            ok: false,
            message: "Cần chạy ứng dụng với quyền Administrator để cài đặt .NET Framework.".to_string(),
            detail: None,
        });
    }

    if id == "net35" {
        return tauri::async_runtime::spawn_blocking(|| {
            let out = shell::run_hidden(
                "dism.exe",
                &[
                    "/online",
                    "/enable-feature",
                    "/featurename:NetFx3",
                    "/all",
                    "/norestart",
                ],
            )?;
            let code = out.code.unwrap_or(-1);
            let ok = out.success || code == 3010;
            let msg = if code == 3010 {
                "Đã bật .NET Framework 3.5 — cần khởi động lại máy.".to_string()
            } else if ok {
                "Đã cài đặt / kích hoạt thành công .NET Framework 3.5.".to_string()
            } else {
                format!("Cài đặt .NET Framework 3.5 thất bại (exit code {}).", code)
            };
            logger::write_log(if ok { "success" } else { "error" }, "netfx", "net35", &msg);
            Ok(ToolActionResult {
                ok,
                message: msg,
                detail: if ok {
                    None
                } else {
                    Some(format!("{} {}", out.stdout, out.stderr).trim().to_string())
                },
            })
        })
        .await
        .map_err(|e| format!("Lỗi luồng cài .NET 3.5: {}", e))?;
    }

    let (label, url) = match id.as_str() {
        "net48" => (".NET Framework 4.8", "https://go.microsoft.com/fwlink/?LinkId=2085155"),
        "net481" => (".NET Framework 4.8.1", "https://go.microsoft.com/fwlink/?LinkId=2203304"),
        _ => {
            return Ok(ToolActionResult {
                ok: false,
                message: format!("Phiên bản không được hỗ trợ: {}", id),
                detail: None,
            })
        }
    };

    let item_dir = cache::prepare_item_dir(&id)?;
    let exe_path: PathBuf = item_dir.join(format!("{}_web_installer.exe", id));

    let client = reqwest::Client::builder()
        .user_agent("QA-AIO-Tool/1.0")
        .build()
        .map_err(|e| format!("Không thể khởi tạo HTTP client: {}", e))?;

    let resp = client.get(url).send().await.map_err(|e| {
        cache::cleanup_item_dir(&item_dir);
        format!("Không thể tải {}: {}", label, e)
    })?;

    if !resp.status().is_success() {
        cache::cleanup_item_dir(&item_dir);
        return Ok(ToolActionResult {
            ok: false,
            message: format!("Máy chủ Microsoft trả về HTTP {} khi tải {}.", resp.status(), label),
            detail: None,
        });
    }

    let mut file = File::create(&exe_path).await.map_err(|e| {
        cache::cleanup_item_dir(&item_dir);
        format!("Không thể tạo file tạm: {}", e)
    })?;

    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| {
            cache::cleanup_item_dir(&item_dir);
            format!("Lỗi tải bộ cài {}: {}", label, e)
        })?;
        file.write_all(&bytes).await.map_err(|e| {
            cache::cleanup_item_dir(&item_dir);
            format!("Lỗi ghi file tạm: {}", e)
        })?;
    }
    let _ = file.flush().await;
    drop(file);

    let mut cmd = tokio::process::Command::new(&exe_path);
    cmd.args(["/q", "/norestart"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let status = cmd.status().await.map_err(|e| {
        cache::cleanup_item_dir(&item_dir);
        format!("Không thể khởi chạy bộ cài {}: {}", label, e)
    })?;

    cache::cleanup_item_dir(&item_dir);
    let code = status.code().unwrap_or(-1);
    let ok = code == 0 || code == 3010 || code == 1641;
    let msg = match code {
        0 => format!("Đã cài đặt thành công {}.", label),
        3010 | 1641 => format!("Đã cài đặt {} — cần khởi động lại máy (exit code {}).", label, code),
        5100 => format!("{} không tương thích hoặc đã có bản mới hơn trên hệ thống (exit code 5100).", label),
        _ => format!("Cài đặt {} thất bại (exit code {}).", label, code),
    };
    logger::write_log(if ok { "success" } else { "error" }, "netfx", &id, &msg);

    Ok(ToolActionResult {
        ok,
        message: msg,
        detail: Some(format!("Exit code: {}", code)),
    })
}
