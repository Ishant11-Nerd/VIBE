# VIBE Release & Packaging Guide

This guide explains how to configure the public GitHub repository, store your persistent Android release signing key safely, build VIBE locally for Android and Windows, and publish official updates (`v1.0.0`, `v1.1.0`, `v2.0.0`, etc.) to **GitHub Releases**.

---

## 1. Repository Configuration (GitHub)

Configure your public repository at `https://github.com/Ishant11-Nerd/VIBE`:

- **Description:**
  `VIBE — Modern real-time messaging app for Android, Windows Desktop, and Web with custom themes, WebRTC voice calls, shared Memories, and built-in auto-updates.`
- **Topics:**
  `messaging-app`, `react`, `typescript`, `firebase`, `capacitor`, `android-apk`, `tauri`, `windows-desktop`, `webrtc`, `pwa`
- **Never commit secrets:** Keep `.env`, `*.keystore`, `*.jks`, `google-services.json`, and Firebase service account keys strictly out of Git (already enforced in `.gitignore`).

---

## 2. Configure Persistent Android Signing Secrets (Required Once)

Android requires every update to `com.vibe.messaging` to be signed with the **same release certificate** so users can upgrade in place without uninstalling or losing login state.

### Generate a release keystore (only if you do not already have one)

```bash
keytool -genkeypair -v \
  -keystore vibe-release.jks \
  -alias vibe-release \
  -keyalg RSA -keysize 2048 -validity 10000
```

> Back up `vibe-release.jks` in a secure password manager or encrypted offline vault. Losing it means existing Android users cannot upgrade in place.

### Base64-encode the keystore

- **macOS / Linux:**
  ```bash
  base64 -w 0 vibe-release.jks > vibe-release.b64
  ```
- **Windows PowerShell:**
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("vibe-release.jks")) | Set-Content vibe-release.b64
  ```

### Add GitHub Actions Repository Secrets

Open **GitHub -> Repository -> Settings -> Secrets and variables -> Actions -> New repository secret** and add:

| Secret Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Contents of `vibe-release.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | Your keystore password |
| `ANDROID_KEY_ALIAS` | Key alias (e.g. `vibe-release`) |
| `ANDROID_KEY_PASSWORD` | Key password |
| `GOOGLE_SERVICES_JSON_BASE64` *(optional)* | Base64-encoded `google-services.json` if needed |

---

## 3. Publishing Releases (First Release & Future Updates)

Official multi-platform releases are automated by `.github/workflows/release.yml`. Every release preserves previous stable releases and publishes:

- `VIBE-v<version>-android.apk` (signed Android release APK)
- `VIBE-v<version>-windows-setup.exe` (Windows 10/11 64-bit NSIS installer)
- `SHA256SUMS.txt` (SHA-256 checksums for every asset)

### Step-by-step release checklist

1. **Bump version in one place** (`version.json` + synced manifests):
   ```bash
   node scripts/sync-version.mjs 1.1.0 10101
   ```
   For future updates, increment semantic version and `versionCode` monotonically without ever resetting `versionCode` (for example `1.1.0` -> `10101` with Android `versionName "1.1"`, `1.2.0` -> `10200`, `2.0.0` -> `20000`).
2. **Document changes in `CHANGELOG.md`** under a matching `## [1.1.0] - YYYY-MM-DD` heading with `### What's New`, `### New Features`, `### Improvements`, and `### Bug Fixes`. The release workflow automatically extracts this section for GitHub Release notes and the in-app **NEW UPDATE AVAILABLE** popup.
3. **Commit and push to `main`:**
   ```bash
   git add -A
   git commit -m "chore(release): prepare VIBE 1.1 (v1.1.0)"
   git push origin main
   ```
4. **Create and push the version tag:**
   ```bash
   git tag v1.1.0
   git push origin v1.1.0
   ```
5. Monitor **GitHub -> Actions -> Release VIBE (Android + Windows)**. Once green, the new release appears automatically at `https://github.com/Ishant11-Nerd/VIBE/releases/latest`, and existing Android and Windows users will see the **NEW UPDATE AVAILABLE** prompt on launch or from **Settings -> Application Updates**.

> You can also run **Actions -> Release VIBE (Android + Windows) -> Run workflow** manually (including publishing a pre-release by checking `prerelease`, which is automatically ignored by stable auto-updates).

---

## 4. Building Locally

### Prerequisites
- **Node.js 22+** and **npm**
- **Android local builds:** JDK 21 + Android SDK (`ANDROID_HOME`)
- **Windows Desktop local builds:** Windows 10/11 (64-bit), [Rust toolchain (`rustup`)](https://rustup.rs/), Visual Studio Build Tools (Desktop development with C++), and Microsoft Edge WebView2 Runtime (pre-installed on Windows 10/11)

### Local Android APK Build

```bash
npm install
npm run android:prepare
# Debug APK:
npm run android:apk
# Or Signed Release APK (set VIBE_KEYSTORE_FILE, VIBE_KEYSTORE_PASSWORD, VIBE_KEY_ALIAS, VIBE_KEY_PASSWORD):
cd android && ./gradlew assembleRelease
```

### Local Windows Desktop Installer Build (`.exe`)

```bash
npm install
npm run desktop:build
```

The NSIS installer is created under `src-tauri/target/release/bundle/nsis/`.

### Local Desktop Development Mode

```bash
npm run desktop:dev
```
