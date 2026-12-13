# Downloading VIBE for Android (APK) & iOS (IPA) from GitHub

This repository includes an automated **GitHub Actions** workflow (`.github/workflows/build-mobile-apps.yml`) powered by **Capacitor 7** that builds installable mobile packages for **both Android (`.apk`) and iOS (`.ipa`)** automatically.

*(Note: Android uses `.apk` packages, while iOS uses `.ipa` packages.)*

---

## 1. Zero-Setup Download from GitHub Actions

Every push to `main` / `master`, pull request, or manual workflow run automatically builds both packages with **no signing secrets required**:

1. Push this project to your GitHub repository.
2. Open the **Actions** tab → select **Build Android APK & iOS IPA**.
3. Wait for both jobs to finish (or click **Run workflow** manually).
4. Scroll down to **Artifacts** at the bottom of the workflow summary and download:
   - **`VIBE-Android-APK-<number>`** → contains `VIBE-android-debug.apk`
   - **`VIBE-iOS-IPA-<number>`** → contains `VIBE-ios-unsigned.ipa`

### Installing on Android
- Unzip and transfer `VIBE-android-debug.apk` to your Android phone.
- Tap the file to install (allow *Install unknown apps* when prompted).

### Installing on iOS (iPhone / iPad)
- Apple requires `.ipa` files to be signed before iOS will open them.
- Install `VIBE-ios-unsigned.ipa` using any free sideloading tool such as **AltStore**, **SideStore**, or **Sideloadly** (which signs it automatically with your regular Apple ID), or configure Apple Developer signing secrets below to produce a ready-to-install `VIBE-ios-signed.ipa`.
- You can also install VIBE directly from Safari on iPhone via **Share → Add to Home Screen** (PWA mode) with zero sideloading.

---

## 2. One-Click Downloads on the GitHub Releases Page

To publish both `VIBE-android-debug.apk` and `VIBE-ios-unsigned.ipa` (plus signed builds if configured) directly to your repository's **Releases** page:

- **Option A (Git Tag):**
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
- **Option B (No Terminal):** Go to **Actions → Build Android APK & iOS IPA → Run workflow**, check **Publish a GitHub Release**, and click **Run workflow**.

---

## 3. Optional Signed Release Builds (Play Store / TestFlight / Ad-Hoc)

### Android Release Signing Secrets
Generate a keystore (`keytool -genkey -v -keystore vibe-release.keystore -alias vibe -keyalg RSA -keysize 2048 -validity 10000`) and add these under **Settings → Secrets and variables → Actions**:
- `ANDROID_KEYSTORE_BASE64`: `base64 -w 0 vibe-release.keystore`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

When present, the workflow also outputs `VIBE-android-release.apk`.

### iOS Signed IPA Secrets (Apple Developer Account)
Add these under **Settings → Secrets and variables → Actions**:
- `IOS_CERT_P12_BASE64`: base64-encoded Apple Distribution `.p12` certificate
- `IOS_CERT_PASSWORD`: password for the `.p12` certificate
- `IOS_PROVISION_PROFILE_BASE64`: base64-encoded `.mobileprovision` profile for `com.vibe.messaging`
- `IOS_TEAM_ID`: 10-character Apple Developer Team ID
- `IOS_EXPORT_METHOD` *(optional)*: `ad-hoc` (default) or `app-store`

When present, the workflow also outputs `VIBE-ios-signed.ipa`.

---

## 4. Local Build Commands

```bash
npm install
npm run android:prepare   # Prepares configured Android Studio project
npm run ios:prepare       # Prepares configured Xcode project (macOS for final Xcode build)
```
