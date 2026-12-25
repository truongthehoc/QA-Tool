use std::fs;
use std::path::{Path, PathBuf};

/// Returns `%TEMP%\IT_Tool_Cache`.
pub fn cache_root() -> PathBuf {
    std::env::temp_dir().join("IT_Tool_Cache")
}

/// Sanitizes a software slug to prevent directory traversal.
pub fn sanitize_slug(slug: &str) -> String {
    let cleaned: String = slug
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "item".to_string()
    } else {
        cleaned.chars().take(64).collect()
    }
}

/// Prepares (recreates cleanly) `%TEMP%\IT_Tool_Cache\<slug>\`.
pub fn prepare_item_dir(slug: &str) -> Result<PathBuf, String> {
    let dir = cache_root().join(sanitize_slug(slug));
    if dir.exists() {
        let _ = fs::remove_dir_all(&dir);
    }
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Không thể tạo thư mục tạm {:?}: {}", dir, e))?;
    Ok(dir)
}

/// Removes `%TEMP%\IT_Tool_Cache\<slug>\` silently (best-effort cleanup).
pub fn cleanup_item_dir(dir: &Path) {
    if dir.exists() {
        let _ = fs::remove_dir_all(dir);
    }
}
