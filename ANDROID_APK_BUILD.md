# Building & Downloading the VIBE Android APK on GitHub

This repository includes a dedicated Android **GitHub Actions** workflow (`.github/workflows/build-android-apk.yml`) powered by **Capacitor 7** with native **AndroidX Credential Manager** Google Sign-In, high-priority incoming call notifications (`vibe_calls`), predictive back navigation, and 15 selectable Chevron launcher icons.

## 1. Download Your Android APK

Every push to `main` / `master` or manual workflow run automatically builds `VIBE-debug.apk` (version `1.1.<run_number>`):

1. Push your latest code to GitHub.
2. Open the **Actions** tab and select **Build Android APK**.
3. Open the completed green run and scroll to **Artifacts** at the bottom.
4. Download `VIBE-Android-APK-<number>`, unzip it, and install `VIBE-debug.apk` on your Android phone (enable *Install unknown apps* when prompted).
5. Because `applicationId` remains `com.vibe.messaging` and `versionCode` increases automatically, installing the new APK upgrades VIBE in place without losing local state or account data.

## 2. Configure Native Google Sign-In for Android APK (Required Once in Firebase Console)

VIBE uses native **AndroidX Credential Manager** (`GetSignInWithGoogleOption`) so Google Sign-In completes directly inside Android without launching Chrome or hitting a `404` redirect. For Google Play Services to verify your APK signature, register your Android app and SHA fingerprints once in Firebase Console:

1. Open **Firebase Console** → Project `deep-collective-b6t0w` → **Project Settings** → **Your apps** → **Add app** → **Android**.
2. Enter Android package name: `com.vibe.messaging`.
3. Add the **SHA-1** and **SHA-256** signing certificate fingerprints for every keystore you install from:
   - **GitHub Debug APK** (generated during CI or your local debug keystore):
     ```bash
     keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
     ```
     *(Tip: In GitHub Actions, the debug keystore is ephemeral per run unless you provide a release keystore secret below. For consistent Google Sign-In across every CI build, configure the release keystore secrets in Section 3 and register that keystore's SHA-1 & SHA-256 in Firebase Console.)*
   - **Release Keystore** (recommended):
     ```bash
     keytool -list -v -keystore your-vibe-release.jks -alias your-key-alias
     ```
4. Download `google-services.json` from Firebase Console, base64-encode it (`base64 -w 0 google-services.json`), and add it as a GitHub Actions secret named `GOOGLE_SERVICES_JSON_BASE64`.
5. Verify in **Firebase Console → Authentication → Sign-in method → Google** that the **Web SDK configuration → Web client ID** matches `734344454875-0072pdupgu3jaq8v61lce5ocisf2hh9g.apps.googleusercontent.com` (the same Web OAuth Client ID embedded in `MainActivity.java`).

## 3. Signed Release APK (Recommended for Stable SHA-1 Google Sign-In)

To build `VIBE-release.apk` with a stable signing certificate across every GitHub Actions build, add these repository secrets under **Settings → Secrets and variables → Actions**:
- `ANDROID_KEYSTORE_BASE64` — Base64-encoded `.jks` / `.keystore` file
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `GOOGLE_SERVICES_JSON_BASE64` — Optional Base64-encoded `google-services.json` from Firebase Console

## 4. Publish Direct Download Link on GitHub Releases

- **From GitHub UI:** Go to **Actions → Build Android APK → Run workflow**, check **Publish a GitHub Release**, and click **Run workflow**.
- **From Git:** Push a version tag (`git tag v1.1.0 && git push origin v1.1.0`).
