# Building VIBE for Android (APK)

VIBE uses **Capacitor 7** to package the web application into a native Android APK (`com.vibe.messaging`) with native auto-updates, predictive back navigation, high-priority call notifications, and selectable launcher icons.

## 1. Official Release Builds (Recommended)

Official signed Android APKs are built and published automatically alongside the Windows Desktop installer by `.github/workflows/release.yml` whenever you push a semantic version tag (`v1.0.0`, `v1.1.0`, `v2.0.0`, etc.):

- Download the latest official APK from: `https://github.com/Ishant11-Nerd/VIBE/releases/latest`
- All official APKs are signed with your persistent release keystore stored in GitHub Actions Secrets so every future update upgrades VIBE in place without wiping user data or Firebase authentication.
- See [`RELEASE_GUIDE.md`](./RELEASE_GUIDE.md) for keystore setup and release tagging instructions.

## 2. Branch CI & Combined Workflow Artifacts

Every push to `main` / `master` or manual run of **Actions -> Build VIBE Installers (Android + Windows Artifacts)** (`.github/workflows/build-artifacts.yml`) builds both `VIBE-v<version>-android.apk` and `VIBE-v<version>-windows-setup.exe` alongside `SHA256SUMS.txt` and uploads them as downloadable workflow artifacts. You can also run **Actions -> Build Android APK** (`.github/workflows/build-android-apk.yml`) manually for an Android-only preview build.

## 3. Consistent Release Signing Secrets

Configure these secrets in **GitHub -> Settings -> Secrets and variables -> Actions**:

- `ANDROID_KEYSTORE_BASE64` — Base64-encoded `.jks` / `.keystore` file
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- *(Optional)* `GOOGLE_SERVICES_JSON_BASE64` — Base64-encoded `google-services.json`
- *(Optional for branch previews)* `ANDROID_DEBUG_KEYSTORE_BASE64` — Persistent `debug.keystore`

> Never generate a new release keystore once users have installed a release APK—Android blocks in-place upgrades if the signing certificate changes.

## 4. In-App Automatic Updates on Android

1. VIBE checks `https://api.github.com/repos/Ishant11-Nerd/VIBE/releases/latest` on launch, periodically, and when the user taps **Check for Updates** in **Settings -> Application Updates**.
2. When a newer stable semantic version is found, VIBE displays the **NEW UPDATE AVAILABLE** popup with version details and release notes.
3. Tapping **DOWNLOAD & UPDATE** downloads the APK natively with live progress, verifies its **SHA-256 checksum**, confirms package ID (`com.vibe.messaging`), version code, and signing certificate match, requests **Install unknown apps** permission if needed, and opens the Android system package installer via `FileProvider`.

## 5. Local Android Build

```bash
npm install
npm run android:prepare
npm run android:apk
```

For a signed release build locally, export `VIBE_KEYSTORE_FILE`, `VIBE_KEYSTORE_PASSWORD`, `VIBE_KEY_ALIAS`, and `VIBE_KEY_PASSWORD`, then run:

```bash
cd android && ./gradlew assembleRelease
```
