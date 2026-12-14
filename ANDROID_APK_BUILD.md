# Building & Downloading the VIBE Android APK on GitHub

This repository includes a dedicated Android **GitHub Actions** workflow (`.github/workflows/build-android-apk.yml`) powered by **Capacitor 7** with native **AndroidX Credential Manager** Google Sign-In, high-priority incoming call notifications (`vibe_calls`), predictive back navigation, and 15 selectable Chevron launcher icons.

## 1. Download Your Android APK

Every push to `main` / `master` or manual workflow run automatically builds `VIBE-debug.apk` (version `1.1.<run_number>`):

1. Push your latest code to GitHub.
2. Open the **Actions** tab and select **Build Android APK**.
3. Open the completed green run and scroll to **Artifacts** at the bottom.
4. Download `VIBE-Android-APK-<number>`, unzip it, and install `VIBE-debug.apk` on your Android phone (enable *Install unknown apps* when prompted).
5. Because `applicationId` remains `com.vibe.messaging` and `versionCode` increases automatically, installing the new APK upgrades VIBE in place without losing local state or account data.

## 2. Configure Google Sign-In & Email/Password for Android APK (Required Once in Firebase Console)

VIBE uses native **AndroidX Credential Manager** (`GetSignInWithGoogleOption`) so Google Sign-In completes directly inside Android without launching Chrome or hitting a `404` redirect.

> **Why `[16] Account reauth failed.` happens:** Google Play Services checks that the installed APK's package name (`com.vibe.messaging`) AND signing certificate **SHA-1 / SHA-256** match an Android app registered in Firebase project `deep-collective-b6t0w`. If you install `VIBE-debug.apk` built on GitHub Actions without a persistent keystore secret, GitHub generates a brand-new random debug keystore (and new SHA-1) on every run.

1. Open **Firebase Console** → Project `deep-collective-b6t0w` → **Project Settings** → **Your apps** → **Add app** → **Android** (if `com.vibe.messaging` is not already listed).
2. Enter Android package name: `com.vibe.messaging`.
3. Add the **exact SHA-1 and SHA-256** fingerprints of the APK you actually install (never substitute debug fingerprints for release fingerprints):
   - **From GitHub Actions:** Open the completed **Build Android APK** run summary—it prints the exact `Owner`, `SHA-1`, and `SHA-256` of every built APK (`VIBE-debug.apk` and `VIBE-release.apk`).
   - **From the installed APK itself:** If Play Services rejects the certificate, VIBE reads the live installed APK certificate from Android `PackageManager` and displays its exact `SHA-1` & `SHA-256` with Copy buttons directly in the error card.
   - **From a local keystore:**
     ```bash
     keytool -list -v -keystore your-vibe-release.jks -alias your-key-alias
     ```
4. Download the updated `google-services.json` from Firebase Console, base64-encode it (`base64 -w 0 google-services.json`), and save it as GitHub Actions secret `GOOGLE_SERVICES_JSON_BASE64`.
5. In **Firebase Console → Authentication → Sign-in method**:
   - Click **Google** → verify it is **Enabled** and Web SDK Client ID is `734344454875-0072pdupgu3jaq8v61lce5ocisf2hh9g.apps.googleusercontent.com`.
   - Click **Email/Password** → toggle **Enable** ON → click **Save**.

## 3. Consistent Release Signing (Required for Permanent Google Sign-In Across Updates)

To preserve the same signing certificate across every future APK release (so Google Sign-In never breaks on updates and Android upgrades VIBE in place without reinstalling), configure your existing release keystore under **GitHub → Settings → Secrets and variables → Actions**:
- `ANDROID_KEYSTORE_BASE64` — Base64-encoded `.jks` / `.keystore` file
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `GOOGLE_SERVICES_JSON_BASE64` — Base64-encoded `google-services.json` from Firebase project `deep-collective-b6t0w`
- *(Optional for consistent debug builds)* `ANDROID_DEBUG_KEYSTORE_BASE64` — Base64-encoded persistent `debug.keystore`

> Never generate a new release keystore if you already distribute VIBE with an existing one; changing the signing key changes the SHA-1/SHA-256 and breaks in-place APK upgrades.

## 4. Publish Direct Download Link on GitHub Releases

- **From GitHub UI:** Go to **Actions → Build Android APK → Run workflow**, check **Publish a GitHub Release**, and click **Run workflow**.
- **From Git:** Push a version tag (`git tag v1.1.0 && git push origin v1.1.0`).

