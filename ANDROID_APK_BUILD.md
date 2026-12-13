# Building & Downloading the VIBE Android APK on GitHub

This repository includes a dedicated Android-only **GitHub Actions** workflow (`.github/workflows/build-android-apk.yml`) powered by **Capacitor 7**.

## 1. Download Your Android APK (Zero Setup)

Every push to `main` / `master` or manual workflow run automatically builds `VIBE-debug.apk`:

1. Push your latest code to GitHub.
2. Open the **Actions** tab and select **Build Android APK**.
3. Open the completed green run and scroll to **Artifacts** at the bottom.
4. Download `VIBE-Android-APK-<number>`, unzip it, and install `VIBE-debug.apk` on your Android phone (enable *Install unknown apps* when prompted).

## 2. Publish Direct Download Link on GitHub Releases

- **From GitHub UI:** Go to **Actions -> Build Android APK -> Run workflow**, check **Publish a GitHub Release**, and click **Run workflow**.
- **From Git:** Push a version tag (`git tag v1.0.0 && git push origin v1.0.0`).

## 3. Optional Signed Release APK

To also generate `VIBE-release.apk`, add these repository secrets under **Settings -> Secrets and variables -> Actions**:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
