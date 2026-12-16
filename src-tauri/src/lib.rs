use futures_util::StreamExt;
use reqwest::redirect::Policy;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use tauri::{Emitter, Manager, WebviewWindow};
use reqwest::Url;

const TRUSTED_RELEASE_PREFIX: &str = "https://github.com/Ishant11-Nerd/VIBE/releases/download/";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopUpdateProgress {
    stage: String,
    progress: u8,
    bytes_downloaded: u64,
    total_bytes: u64,
    message: String,
}

fn emit_progress(window: &WebviewWindow, payload: &DesktopUpdateProgress) {
    let _ = window.emit("vibe-desktop-update-progress", payload);
}

fn is_allowed_github_host(url: &Url) -> bool {
    if url.scheme() != "https" {
        return false;
    }
    match url.host_str().map(|h| h.to_ascii_lowercase()) {
        Some(host) => {
            host == "github.com"
                || host == "objects.githubusercontent.com"
                || host == "release-assets.githubusercontent.com"
                || host == "github-releases.githubusercontent.com"
                || host.ends_with(".githubusercontent.com")
        }
        None => false,
    }
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn sanitize_installer_filename(raw: &str) -> Result<String, String> {
    let base = raw
        .rsplit(|c| c == '/' || c == '\\')
        .next()
        .unwrap_or("VIBE-setup.exe")
        .trim();
    let cleaned: String = base
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_' || *c == ' ')
        .collect();
    let lower = cleaned.to_ascii_lowercase();
    if cleaned.is_empty() || (!lower.ends_with(".exe") && !lower.ends_with(".msi")) {
        return Err("Invalid Windows installer file name.".to_string());
    }
    Ok(cleaned)
}

#[tauri::command]
fn get_windows_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
async fn download_and_install_windows_update(
    app: tauri::AppHandle,
    window: WebviewWindow,
    download_url: String,
    expected_sha256: String,
    file_name: String,
) -> Result<String, String> {
    let clean_url = download_url.trim().to_string();
    let clean_sha = expected_sha256.trim().to_ascii_lowercase();

    if !clean_url
        .to_ascii_lowercase()
        .starts_with(&TRUSTED_RELEASE_PREFIX.to_ascii_lowercase())
    {
        return Err("Blocked update download from an untrusted URL.".to_string());
    }
    if clean_sha.len() != 64 || !clean_sha.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("Invalid or missing SHA-256 checksum for this release.".to_string());
    }

    let safe_name = sanitize_installer_filename(&file_name)?;
    let parsed_initial = Url::parse(&clean_url).map_err(|_| "Malformed download URL.".to_string())?;
    if !is_allowed_github_host(&parsed_initial) {
        return Err("Blocked download from untrusted host.".to_string());
    }

    let redirect_policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 6 {
            attempt.error("Too many redirects while downloading update.")
        } else if !is_allowed_github_host(attempt.url()) {
            attempt.error("Blocked redirect to untrusted download host.")
        } else {
            attempt.follow()
        }
    });

    let client = reqwest::Client::builder()
        .redirect(redirect_policy)
        .user_agent("VIBE-Windows-Updater")
        .build()
        .map_err(|e| format!("Failed to initialize secure HTTP client: {}", e))?;

    emit_progress(
        &window,
        &DesktopUpdateProgress {
            stage: "downloading".to_string(),
            progress: 2,
            bytes_downloaded: 0,
            total_bytes: 0,
            message: "Connecting to GitHub Releases...".to_string(),
        },
    );

    let response = client
        .get(&clean_url)
        .send()
        .await
        .map_err(|e| format!("Network error while downloading update: {}", e))?;

    if !response.status().is_success() {
        return Err(format!(
            "GitHub Releases responded with HTTP {}.",
            response.status().as_u16()
        ));
    }

    let total_bytes = response.content_length().unwrap_or(0);
    let updates_dir: PathBuf = std::env::temp_dir().join("vibe-updates");
    fs::create_dir_all(&updates_dir)
        .map_err(|e| format!("Could not prepare temporary update directory: {}", e))?;

    let part_path = updates_dir.join(format!("{}.part", safe_name));
    let final_path = updates_dir.join(&safe_name);

    // Ensure resolved paths stay strictly inside updates_dir
    if part_path.parent() != Some(updates_dir.as_path())
        || final_path.parent() != Some(updates_dir.as_path())
    {
        return Err("Invalid installer path.".to_string());
    }

    let _ = fs::remove_file(&part_path);
    let _ = fs::remove_file(&final_path);

    let mut file = File::create(&part_path)
        .map_err(|e| format!("Could not create installer download file: {}", e))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 0;
    let mut header_bytes = [0u8; 2];
    let mut header_len: usize = 0;

    let mut stream = response.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                let _ = fs::remove_file(&part_path);
                return Err(format!("Download interrupted: {}", e));
            }
        };

        if header_len < 2 {
            let take = std::cmp::min(2 - header_len, chunk.len());
            header_bytes[header_len..header_len + take].copy_from_slice(&chunk[..take]);
            header_len += take;
        }

        if let Err(e) = file.write_all(&chunk) {
            let _ = fs::remove_file(&part_path);
            return Err(format!("Failed writing update file to disk: {}", e));
        }
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;

        let pct = if total_bytes > 0 {
            std::cmp::min(99, ((downloaded * 100) / total_bytes) as u8)
        } else {
            50
        };
        if pct != last_pct {
            last_pct = pct;
            emit_progress(
                &window,
                &DesktopUpdateProgress {
                    stage: "downloading".to_string(),
                    progress: pct,
                    bytes_downloaded: downloaded,
                    total_bytes,
                    message: "Downloading VIBE Windows installer...".to_string(),
                },
            );
        }
    }

    let _ = file.flush();
    drop(file);

    emit_progress(
        &window,
        &DesktopUpdateProgress {
            stage: "verifying".to_string(),
            progress: 100,
            bytes_downloaded: downloaded,
            total_bytes: if total_bytes > 0 { total_bytes } else { downloaded },
            message: "Verifying SHA-256 checksum...".to_string(),
        },
    );

    let actual_hex = hex::encode(hasher.finalize());
    if !constant_time_eq(actual_hex.as_bytes(), clean_sha.as_bytes()) {
        let _ = fs::remove_file(&part_path);
        return Err(
            "SHA-256 checksum verification failed. The downloaded installer may be corrupted or tampered with."
                .to_string(),
        );
    }

    // Verify Windows PE executable magic bytes ("MZ") for .exe installers
    if safe_name.to_ascii_lowercase().ends_with(".exe")
        && (header_len < 2 || header_bytes != [b'M', b'Z'])
    {
        let _ = fs::remove_file(&part_path);
        return Err("Downloaded file is not a valid Windows executable installer.".to_string());
    }

    fs::rename(&part_path, &final_path).map_err(|e| {
        let _ = fs::remove_file(&part_path);
        format!("Could not finalize installer file: {}", e)
    })?;

    // Launch the verified NSIS installer; WebView2 profile & Firebase Auth stay preserved in %LOCALAPPDATA%\com.vibe.messaging
    #[cfg(target_os = "windows")]
    {
        let launch_result = if safe_name.to_ascii_lowercase().ends_with(".msi") {
            Command::new("msiexec").arg("/i").arg(&final_path).spawn()
        } else {
            Command::new(&final_path).spawn()
        };
        launch_result.map_err(|e| format!("Could not launch Windows installer: {}", e))?;

        // Close the running VIBE.exe process shortly after spawning the setup wizard so Windows releases its file lock cleanly.
        let app_for_exit = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(900));
            app_for_exit.exit(0);
        });
    }

    Ok(final_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn fetch_trusted_release_text(download_url: String) -> Result<String, String> {
    let clean_url = download_url.trim().to_string();
    if !clean_url
        .to_ascii_lowercase()
        .starts_with(&TRUSTED_RELEASE_PREFIX.to_ascii_lowercase())
    {
        return Err("Blocked checksum fetch from an untrusted URL.".to_string());
    }

    let parsed_initial = Url::parse(&clean_url).map_err(|_| "Malformed checksum URL.".to_string())?;
    if !is_allowed_github_host(&parsed_initial) {
        return Err("Blocked checksum fetch from untrusted host.".to_string());
    }

    let redirect_policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 6 {
            attempt.error("Too many redirects while fetching checksum.")
        } else if !is_allowed_github_host(attempt.url()) {
            attempt.error("Blocked redirect to untrusted checksum host.")
        } else {
            attempt.follow()
        }
    });

    let client = reqwest::Client::builder()
        .redirect(redirect_policy)
        .user_agent("VIBE-Windows-Updater")
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {}", e))?;

    let response = client
        .get(&clean_url)
        .send()
        .await
        .map_err(|e| format!("Network error while fetching checksum: {}", e))?;

    if !response.status().is_success() {
        return Err(format!(
            "Checksum server responded with HTTP {}.",
            response.status().as_u16()
        ));
    }

    let mut bytes_buf: Vec<u8> = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Failed reading checksum response: {}", e))?;
        if bytes_buf.len() + chunk.len() > 65_536 {
            return Err("Checksum manifest exceeds maximum allowed size.".to_string());
        }
        bytes_buf.extend_from_slice(&chunk);
    }

    String::from_utf8(bytes_buf).map_err(|_| "Checksum file is not valid UTF-8.".to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 || trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("Invalid external URL.".to_string());
    }
    let parsed = Url::parse(trimmed).map_err(|_| "Malformed URL.".to_string())?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("Only http and https URLs can be opened externally.".to_string());
    }
    if parsed.host_str().is_none() || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Blocked invalid or credentialed external URL.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", parsed.as_str()])
            .spawn()
            .map_err(|e| format!("Could not launch default browser: {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(parsed.as_str())
            .spawn()
            .map_err(|e| format!("Could not launch default browser: {}", e))?;
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(parsed.as_str())
            .spawn()
            .map_err(|e| format!("Could not launch default browser: {}", e))?;
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            get_windows_app_version,
            download_and_install_windows_update,
            fetch_trusted_release_text,
            open_external_url
        ])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("VIBE");
                if let Some(icon) = app.default_window_icon().cloned() {
                    let _ = window.set_icon(icon);
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running VIBE desktop application");
}
