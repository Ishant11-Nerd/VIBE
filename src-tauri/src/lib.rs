use futures_util::StreamExt;
use reqwest::redirect::Policy;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{Emitter, Manager, UserAttentionType, WebviewWindow};
use tauri_plugin_notification::NotificationExt;

const TRUSTED_RELEASE_PREFIX: &str = "https://github.com/Ishant11-Nerd/VIBE/releases/download/";
const PENDING_STATE_FILENAME: &str = "pending-update-state.json";
const RESET_MIC_FLAG_FILENAME: &str = "reset-webview-mic-perm.flag";
static WINDOWS_MIC_CONSENT: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopUpdateProgress {
    stage: String,
    progress: u8,
    bytes_downloaded: u64,
    total_bytes: u64,
    message: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PendingWindowsUpdateState {
    from_version: String,
    target_version: String,
    expected_sha256: String,
    installer_path: String,
    target_exe_path: String,
    status: String,
    error_message: Option<String>,
    updated_at_ms: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowsUpdateReconciliation {
    outcome: String,
    installed_version: String,
    target_version: Option<String>,
    previous_version: Option<String>,
    error_message: Option<String>,
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn parse_semver_triplet(raw: &str) -> Option<(u64, u64, u64)> {
    let cleaned = raw.trim().trim_start_matches(['v', 'V']);
    let core = cleaned.split(['-', '+']).next()?.trim();
    if core.is_empty() {
        return None;
    }
    let mut parts = core.split('.');
    let major: u64 = parts.next()?.parse().ok()?;
    let minor: u64 = parts.next().unwrap_or("0").parse().ok()?;
    let patch: u64 = parts.next().unwrap_or("0").parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

fn compare_semver_triplets(a: &str, b: &str) -> Option<std::cmp::Ordering> {
    let pa = parse_semver_triplet(a)?;
    let pb = parse_semver_triplet(b)?;
    Some(pa.cmp(&pb))
}

fn pending_update_state_path(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(local_dir) = app.path().app_local_data_dir() {
        let _ = fs::create_dir_all(&local_dir);
        return local_dir.join(PENDING_STATE_FILENAME);
    }
    std::env::temp_dir()
        .join("vibe-updates")
        .join(PENDING_STATE_FILENAME)
}

fn cleanup_temp_updates_dir(keep_installer_for_in_progress: bool) {
    let updates_dir = std::env::temp_dir().join("vibe-updates");
    if !updates_dir.exists() {
        return;
    }
    if !keep_installer_for_in_progress {
        if let Ok(entries) = fs::read_dir(&updates_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    let _ = fs::remove_file(path);
                }
            }
        }
    }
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

#[cfg(target_os = "windows")]
fn write_windows_apply_script(script_path: &Path) -> Result<(), String> {
    // Reads parameters strictly from pending-update-state.json so paths containing spaces or special characters are never interpolated into script code.
    let ps_script = r#"param(
  [Parameter(Mandatory=$true)][string]$StateFile,
  [Parameter(Mandatory=$true)][int]$AppPid
)

$ErrorActionPreference = 'Stop'

function Read-UpdateState([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
  return $raw | ConvertFrom-Json
}

function Write-UpdateState([string]$Path, $StateObj) {
  $json = $StateObj | ConvertTo-Json -Depth 6
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $json, $utf8NoBom)
}

function Parse-VersionTriplet([string]$Raw) {
  if ([string]::IsNullOrWhiteSpace($Raw)) { return $null }
  $clean = ($Raw.Trim() -replace '^[vV]', '')
  $core = ($clean -split '[-+ ]')[0].Trim()
  if ($core -match '^(\d+)\.(\d+)(?:\.(\d+))?(?:\.\d+)?$') {
    $maj = [int]$Matches[1]
    $min = [int]$Matches[2]
    $pat = if ($Matches[3]) { [int]$Matches[3] } else { 0 }
    return @($maj, $min, $pat)
  }
  return $null
}

function Compare-VersionTriplet($A, $B) {
  if ($null -eq $A -or $null -eq $B) { return $null }
  for ($i = 0; $i -lt 3; $i++) {
    if ($A[$i] -gt $B[$i]) { return 1 }
    if ($A[$i] -lt $B[$i]) { return -1 }
  }
  return 0
}

function Resolve-InstalledExePath([string]$PreferredPath) {
  $candidates = New-Object System.Collections.Generic.List[string]
  if (-not [string]::IsNullOrWhiteSpace($PreferredPath)) {
    $candidates.Add($PreferredPath)
  }
  if ($env:LOCALAPPDATA) {
    $candidates.Add((Join-Path $env:LOCALAPPDATA 'VIBE\VIBE.exe'))
  }
  foreach ($regPath in @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\VIBE',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\com.vibe.messaging',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\VIBE',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\com.vibe.messaging'
  )) {
    try {
      if (Test-Path $regPath) {
        $props = Get-ItemProperty -Path $regPath -ErrorAction SilentlyContinue
        if ($props.InstallLocation) {
          $candidates.Add((Join-Path $props.InstallLocation 'VIBE.exe'))
        }
        if ($props.DisplayIcon) {
          $iconExe = ($props.DisplayIcon -split ',')[0].Trim('"').Trim()
          if ($iconExe.ToLowerInvariant().EndsWith('.exe')) {
            $candidates.Add($iconExe)
          }
        }
      }
    } catch {}
  }

  foreach ($c in $candidates) {
    if (-not [string]::IsNullOrWhiteSpace($c) -and (Test-Path -LiteralPath $c)) {
      return $c
    }
  }
  return $PreferredPath
}

$state = $null
try {
  $state = Read-UpdateState -Path $StateFile
  if ($null -eq $state) { exit 1 }

  $installerPath = [string]$state.installerPath
  $preferredExe = [string]$state.targetExePath
  $targetVersion = [string]$state.targetVersion

  # 1. Wait for current VIBE.exe PID and any residual VIBE processes holding locks to exit completely
  $deadline = (Get-Date).AddSeconds(25)
  while ((Get-Date) -lt $deadline) {
    $stillRunning = $false
    try {
      $p = Get-Process -Id $AppPid -ErrorAction SilentlyContinue
      if ($p -and -not $p.HasExited) { $stillRunning = $true }
    } catch {}
    if (-not $stillRunning -and -not [string]::IsNullOrWhiteSpace($preferredExe)) {
      try {
        $samePathProcs = Get-Process -Name 'VIBE' -ErrorAction SilentlyContinue | Where-Object {
          $_.Path -and ($_.Path -ieq $preferredExe)
        }
        if ($samePathProcs) { $stillRunning = $true }
      } catch {}
    }
    if (-not $stillRunning) { break }
    Start-Sleep -Milliseconds 250
  }

  # Allow Windows filesystem & child msedgewebview2.exe handles to flush cleanly
  Start-Sleep -Milliseconds 900

  if (-not (Test-Path -LiteralPath $installerPath)) {
    $state.status = 'failed'
    $state.errorMessage = 'Verified installer file disappeared before installation could begin.'
    $state.updatedAtMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    Write-UpdateState -Path $StateFile -StateObj $state
    if (Test-Path -LiteralPath $preferredExe) { Start-Process -FilePath $preferredExe }
    exit 1
  }

  # 2. Run the verified Windows installer cleanly after VIBE.exe locks are gone
  $ext = [System.IO.Path]::GetExtension($installerPath).ToLowerInvariant()
  $exitCode = -1

  if ($ext -eq '.msi') {
    $proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', $installerPath, '/passive', '/norestart') -Wait -PassThru
    $exitCode = $proc.ExitCode
  } else {
    $proc = Start-Process -FilePath $installerPath -ArgumentList @('/S') -Wait -PassThru
    $exitCode = $proc.ExitCode
    if ($exitCode -ne 0) {
      # Retry interactively once if elevation/UAC or a prompt is required
      $procInteractive = Start-Process -FilePath $installerPath -Wait -PassThru
      $exitCode = $procInteractive.ExitCode
    }
  }

  Start-Sleep -Milliseconds 600
  $resolvedExe = Resolve-InstalledExePath -PreferredPath $preferredExe

  if ($exitCode -ne 0) {
    $state.status = 'failed'
    $state.errorMessage = "Windows installer did not complete (exit code $exitCode). Your previous VIBE installation was preserved."
    $state.updatedAtMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    Write-UpdateState -Path $StateFile -StateObj $state
    if ($resolvedExe -and (Test-Path -LiteralPath $resolvedExe)) {
      Start-Process -FilePath $resolvedExe
    }
    exit 1
  }

  # 3. Verify the installed VIBE.exe binary on disk actually carries the target version
  $targetTriplet = Parse-VersionTriplet -Raw $targetVersion
  $diskTriplet = $null
  $diskVersionText = ''
  if ($resolvedExe -and (Test-Path -LiteralPath $resolvedExe)) {
    try {
      $vi = (Get-Item -LiteralPath $resolvedExe).VersionInfo
      $diskVersionText = if ($vi.ProductVersion) { $vi.ProductVersion } else { $vi.FileVersion }
      $diskTriplet = Parse-VersionTriplet -Raw $diskVersionText
    } catch {}
  }

  $versionConfirmed = $false
  if ($null -ne $targetTriplet -and $null -ne $diskTriplet) {
    $cmp = Compare-VersionTriplet $diskTriplet $targetTriplet
    if ($cmp -ge 0) { $versionConfirmed = $true }
  } elseif (-not $resolvedExe -or -not (Test-Path -LiteralPath $resolvedExe)) {
    $versionConfirmed = $false
  }

  if (-not $versionConfirmed) {
    $foundLabel = if ($diskVersionText) { $diskVersionText } else { 'unknown version' }
    $state.status = 'failed'
    $state.errorMessage = "Installer finished, but VIBE on disk is still $foundLabel instead of v$targetVersion. Please close VIBE completely and run the installer manually."
    $state.updatedAtMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    Write-UpdateState -Path $StateFile -StateObj $state
    if ($resolvedExe -and (Test-Path -LiteralPath $resolvedExe)) {
      Start-Process -FilePath $resolvedExe
    }
    exit 1
  }

  # 4. Mark update as installed only after exit code == 0 and on-disk binary version matches, then clean temp installer and relaunch updated VIBE.exe
  $state.status = 'installed'
  $state.errorMessage = $null
  $state.targetExePath = $resolvedExe
  $state.updatedAtMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  Write-UpdateState -Path $StateFile -StateObj $state

  try { Remove-Item -LiteralPath $installerPath -Force -ErrorAction SilentlyContinue } catch {}
  Start-Process -FilePath $resolvedExe
  exit 0
} catch {
  $errMsg = $_.Exception.Message
  if ($state) {
    try {
      $state.status = 'failed'
      $state.errorMessage = "Windows update helper failed: $errMsg"
      $state.updatedAtMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      Write-UpdateState -Path $StateFile -StateObj $state
    } catch {}
  }
  try {
    $fallbackExe = if ($state -and $state.targetExePath) { [string]$state.targetExePath } else { '' }
    if ($fallbackExe -and (Test-Path -LiteralPath $fallbackExe)) {
      Start-Process -FilePath $fallbackExe
    }
  } catch {}
  exit 1
}
"#;

    fs::write(script_path, ps_script.as_bytes())
        .map_err(|e| format!("Could not write Windows update supervisor script: {}", e))
}

#[tauri::command]
fn get_windows_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn reconcile_windows_update_state(app: tauri::AppHandle) -> Result<WindowsUpdateReconciliation, String> {
    let installed_version = app.package_info().version.to_string();
    let state_path = pending_update_state_path(&app);

    if !state_path.exists() {
        return Ok(WindowsUpdateReconciliation {
            outcome: "none".to_string(),
            installed_version,
            target_version: None,
            previous_version: None,
            error_message: None,
        });
    }

    let raw = match fs::read_to_string(&state_path) {
        Ok(s) => s,
        Err(_) => {
            let _ = fs::remove_file(&state_path);
            cleanup_temp_updates_dir(false);
            return Ok(WindowsUpdateReconciliation {
                outcome: "none".to_string(),
                installed_version,
                target_version: None,
                previous_version: None,
                error_message: None,
            });
        }
    };

    let state: PendingWindowsUpdateState = match serde_json::from_str(&raw) {
        Ok(parsed) => parsed,
        Err(_) => {
            let _ = fs::remove_file(&state_path);
            cleanup_temp_updates_dir(false);
            return Ok(WindowsUpdateReconciliation {
                outcome: "none".to_string(),
                installed_version,
                target_version: None,
                previous_version: None,
                error_message: None,
            });
        }
    };

    let reached_target = compare_semver_triplets(&installed_version, &state.target_version)
        .map(|ord| ord != std::cmp::Ordering::Less)
        .unwrap_or(false);

    if reached_target {
        let _ = fs::remove_file(&state_path);
        cleanup_temp_updates_dir(false);
        return Ok(WindowsUpdateReconciliation {
            outcome: "succeeded".to_string(),
            installed_version,
            target_version: Some(state.target_version),
            previous_version: Some(state.from_version),
            error_message: None,
        });
    }

    // Check if an installer failure was recorded OR if the user reopened the old binary after launching an update > 2s ago
    let age_ms = now_epoch_ms().saturating_sub(state.updated_at_ms);
    if state.status == "failed" || state.status == "installed" || age_ms > 2_000 {
        let _ = fs::remove_file(&state_path);
        cleanup_temp_updates_dir(false);
        let msg = state.error_message.unwrap_or_else(|| {
            format!(
                "Update to v{} did not complete (installed version is still v{}). Please try again or download the installer from GitHub Releases.",
                state.target_version, installed_version
            )
        });
        return Ok(WindowsUpdateReconciliation {
            outcome: "failed".to_string(),
            installed_version,
            target_version: Some(state.target_version),
            previous_version: Some(state.from_version),
            error_message: Some(msg),
        });
    }

    Ok(WindowsUpdateReconciliation {
        outcome: "in_progress".to_string(),
        installed_version,
        target_version: Some(state.target_version),
        previous_version: Some(state.from_version),
        error_message: None,
    })
}

#[tauri::command]
async fn download_and_install_windows_update(
    app: tauri::AppHandle,
    window: WebviewWindow,
    download_url: String,
    expected_sha256: String,
    file_name: String,
    target_version: Option<String>,
) -> Result<String, String> {
    let installed_version = app.package_info().version.to_string();
    let clean_target = target_version
        .unwrap_or_default()
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();

    if !clean_target.is_empty() {
        if let Some(ord) = compare_semver_triplets(&clean_target, &installed_version) {
            if ord != std::cmp::Ordering::Greater {
                return Err(format!(
                    "VIBE v{} is already installed and up to date.",
                    installed_version
                ));
            }
        }
    }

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

    if downloaded == 0 {
        let _ = fs::remove_file(&part_path);
        return Err("Downloaded Windows installer was empty.".to_string());
    }

    emit_progress(
        &window,
        &DesktopUpdateProgress {
            stage: "verifying".to_string(),
            progress: 100,
            bytes_downloaded: downloaded,
            total_bytes: if total_bytes > 0 { total_bytes } else { downloaded },
            message: "Verifying SHA-256 checksum & package integrity...".to_string(),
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

    #[cfg(target_os = "windows")]
    {
        let current_exe = std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        let state_path = pending_update_state_path(&app);
        let script_path = updates_dir.join("vibe-apply-update.ps1");

        let pending_state = PendingWindowsUpdateState {
            from_version: installed_version.clone(),
            target_version: if clean_target.is_empty() {
                installed_version.clone()
            } else {
                clean_target
            },
            expected_sha256: clean_sha,
            installer_path: final_path.to_string_lossy().to_string(),
            target_exe_path: current_exe,
            status: "installing".to_string(),
            error_message: None,
            updated_at_ms: now_epoch_ms(),
        };

        let serialized_state = serde_json::to_string_pretty(&pending_state)
            .map_err(|e| format!("Failed preparing update state: {}", e))?;
        fs::write(&state_path, serialized_state)
            .map_err(|e| format!("Failed saving pending update state: {}", e))?;

        if let Err(e) = write_windows_apply_script(&script_path) {
            let _ = fs::remove_file(&state_path);
            return Err(e);
        }

        let current_pid = std::process::id().to_string();
        let spawn_res = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                &script_path.to_string_lossy(),
                "-StateFile",
                &state_path.to_string_lossy(),
                "-AppPid",
                &current_pid,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();

        if let Err(e) = spawn_res {
            let _ = fs::remove_file(&state_path);
            return Err(format!("Could not start Windows update supervisor: {}", e));
        }

        emit_progress(
            &window,
            &DesktopUpdateProgress {
                stage: "installing".to_string(),
                progress: 100,
                bytes_downloaded: downloaded,
                total_bytes: if total_bytes > 0 { total_bytes } else { downloaded },
                message: "Closing VIBE to install the verified update and restart cleanly..."
                    .to_string(),
            },
        );

        // Exit VIBE cleanly after IPC resolves so all Windows file locks release before NSIS overwrites VIBE.exe
        let app_for_exit = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(650));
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
    if trimmed.is_empty()
        || trimmed.len() > 2048
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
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

#[tauri::command]
fn get_windows_notification_status() -> String {
    "granted".to_string()
}

#[tauri::command]
fn request_windows_notification_permission() -> String {
    "granted".to_string()
}

#[tauri::command]
fn send_windows_notification(
    app: tauri::AppHandle,
    title: String,
    body: String,
    is_call: Option<bool>,
) -> Result<(), String> {
    let clean_title = if title.trim().is_empty() {
        "VIBE".to_string()
    } else {
        title.trim().chars().take(120).collect()
    };
    let clean_body = if body.trim().is_empty() {
        "New activity on VIBE".to_string()
    } else {
        body.trim().chars().take(360).collect()
    };

    if is_call.unwrap_or(false) {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.request_user_attention(Some(UserAttentionType::Informational));
        }
    }

    app.notification()
        .builder()
        .title(&clean_title)
        .body(&clean_body)
        .show()
        .map_err(|e| format!("Failed showing Windows notification: {}", e))
}

#[tauri::command]
fn clear_windows_attention(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.request_user_attention(None);
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowsMicPermissionDiagnostics {
    os_mic_allowed: bool,
    os_privacy_status: String,
    os_deny_source: Option<String>,
    webview_setting: String,
    webview_blocked: bool,
    app_consented: bool,
}

fn resolve_early_local_data_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        return std::env::var_os("LOCALAPPDATA")
            .map(|dir| PathBuf::from(dir).join("com.vibe.messaging"));
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

fn webview_preferences_path(local_dir: &Path) -> PathBuf {
    local_dir
        .join("EBWebView")
        .join("Default")
        .join("Preferences")
}

#[cfg(target_os = "windows")]
fn query_windows_mic_reg_value(key: &str) -> Option<String> {
    let output = Command::new("reg")
        .args(["query", key, "/v", "Value"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.contains("value") && lower.contains("reg_sz") {
            if let Some(val) = line.split_whitespace().last() {
                let normalized = val.trim().to_ascii_lowercase();
                if normalized == "allow" || normalized == "deny" {
                    return Some(normalized);
                }
            }
        }
    }
    None
}

fn check_windows_os_mic_privacy() -> (bool, String, Option<String>) {
    #[cfg(target_os = "windows")]
    {
        let mut saw_allow = false;
        let candidates = [
            (
                r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone",
                "hklm_microphone",
            ),
            (
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone",
                "hkcu_microphone",
            ),
            (
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone\NonPackaged",
                "hkcu_non_packaged",
            ),
        ];

        for (key, source) in candidates {
            if let Some(val) = query_windows_mic_reg_value(key) {
                if val == "deny" {
                    return (false, "deny".to_string(), Some(source.to_string()));
                }
                if val == "allow" {
                    saw_allow = true;
                }
            }
        }

        if let Ok(exe_path) = std::env::current_exe() {
            let encoded = exe_path.to_string_lossy().replace('\\', "#");
            let per_app_key = format!(
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone\NonPackaged\{}",
                encoded
            );
            if let Some(val) = query_windows_mic_reg_value(&per_app_key) {
                if val == "deny" {
                    return (
                        false,
                        "deny".to_string(),
                        Some("hkcu_non_packaged_app".to_string()),
                    );
                }
                if val == "allow" {
                    saw_allow = true;
                }
            }
        }

        if saw_allow {
            return (true, "allow".to_string(), None);
        }
        return (true, "unknown".to_string(), None);
    }

    #[cfg(not(target_os = "windows"))]
    {
        (true, "unknown".to_string(), None)
    }
}

fn inspect_webview_mic_setting(prefs_path: &Path) -> (String, bool) {
    let raw = match fs::read_to_string(prefs_path) {
        Ok(s) => s,
        Err(_) => return ("unknown".to_string(), false),
    };
    let parsed: serde_json::Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return ("unknown".to_string(), false),
    };

    let Some(exceptions) = parsed
        .get("profile")
        .and_then(|p| p.get("content_settings"))
        .and_then(|c| c.get("exceptions"))
        .and_then(|e| e.get("media_stream_mic"))
        .and_then(|m| m.as_object())
    else {
        return ("default".to_string(), false);
    };

    let mut matched_allow = false;
    for (origin, entry) in exceptions {
        let lower_origin = origin.to_ascii_lowercase();
        if lower_origin.contains("tauri.localhost") || lower_origin.contains("localhost:3000") {
            let setting = entry.get("setting").and_then(|s| s.as_i64()).unwrap_or(0);
            if setting == 2 {
                return ("deny".to_string(), true);
            }
            if setting == 1 {
                matched_allow = true;
            }
        }
    }

    if matched_allow {
        ("allow".to_string(), false)
    } else {
        ("default".to_string(), false)
    }
}

fn apply_pending_webview_mic_reset() {
    let Some(local_dir) = resolve_early_local_data_dir() else {
        return;
    };
    let flag_path = local_dir.join(RESET_MIC_FLAG_FILENAME);
    if !flag_path.exists() {
        return;
    }
    let _ = fs::remove_file(&flag_path);

    let prefs_path = webview_preferences_path(&local_dir);
    let Ok(raw) = fs::read_to_string(&prefs_path) else {
        return;
    };
    let Ok(mut root) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return;
    };

    let changed = if let Some(exceptions) = root
        .get_mut("profile")
        .and_then(|p| p.get_mut("content_settings"))
        .and_then(|c| c.get_mut("exceptions"))
        .and_then(|e| e.get_mut("media_stream_mic"))
        .and_then(|m| m.as_object_mut())
    {
        let keys_to_remove: Vec<String> = exceptions
            .keys()
            .filter(|k| {
                let low = k.to_ascii_lowercase();
                low.contains("tauri.localhost") || low.contains("localhost:3000")
            })
            .cloned()
            .collect();
        for k in &keys_to_remove {
            exceptions.remove(k);
        }
        !keys_to_remove.is_empty()
    } else {
        false
    };

    if changed {
        if let Ok(updated) = serde_json::to_string(&root) {
            let _ = fs::write(&prefs_path, updated.as_bytes());
        }
    }
}

#[tauri::command]
fn open_windows_mic_settings() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", "ms-settings:privacy-microphone"])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Could not open Windows Microphone privacy settings: {}", e))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Windows Microphone privacy settings are only available on Windows.".to_string())
    }
}

#[tauri::command]
fn confirm_windows_mic_consent(granted: bool) {
    WINDOWS_MIC_CONSENT.store(granted, Ordering::Release);
}

#[tauri::command]
fn get_windows_mic_permission_diagnostics(
    app: tauri::AppHandle,
) -> WindowsMicPermissionDiagnostics {
    let (os_mic_allowed, os_privacy_status, os_deny_source) = check_windows_os_mic_privacy();
    let local_dir = app
        .path()
        .app_local_data_dir()
        .ok()
        .or_else(resolve_early_local_data_dir);
    let (webview_setting, webview_blocked) = match local_dir {
        Some(dir) => inspect_webview_mic_setting(&webview_preferences_path(&dir)),
        None => ("unknown".to_string(), false),
    };

    WindowsMicPermissionDiagnostics {
        os_mic_allowed,
        os_privacy_status,
        os_deny_source,
        webview_setting,
        webview_blocked,
        app_consented: WINDOWS_MIC_CONSENT.load(Ordering::Acquire),
    }
}

#[tauri::command]
fn reset_windows_webview_mic_permission(app: tauri::AppHandle) -> Result<(), String> {
    let local_dir = app
        .path()
        .app_local_data_dir()
        .ok()
        .or_else(resolve_early_local_data_dir)
        .ok_or_else(|| "Could not locate Windows app data directory.".to_string())?;
    fs::create_dir_all(&local_dir)
        .map_err(|e| format!("Could not prepare reset flag directory: {}", e))?;
    let flag_path = local_dir.join(RESET_MIC_FLAG_FILENAME);
    fs::write(&flag_path, b"1")
        .map_err(|e| format!("Could not write WebView mic reset flag: {}", e))?;
    WINDOWS_MIC_CONSENT.store(false, Ordering::Release);

    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        app_handle.restart();
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    apply_pending_webview_mic_reset();

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .on_permission_request(|_webview, kind| match kind {
            PermissionKind::Microphone => {
                let (os_allowed, _, _) = check_windows_os_mic_privacy();
                if !os_allowed {
                    PermissionResponse::Deny
                } else if WINDOWS_MIC_CONSENT.load(Ordering::Acquire) {
                    PermissionResponse::Allow
                } else {
                    PermissionResponse::Default
                }
            }
            _ => PermissionResponse::Default,
        })
        .invoke_handler(tauri::generate_handler![
            get_windows_app_version,
            reconcile_windows_update_state,
            download_and_install_windows_update,
            fetch_trusted_release_text,
            open_external_url,
            get_windows_notification_status,
            request_windows_notification_permission,
            send_windows_notification,
            clear_windows_attention,
            open_windows_mic_settings,
            confirm_windows_mic_consent,
            get_windows_mic_permission_diagnostics,
            reset_windows_webview_mic_permission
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
