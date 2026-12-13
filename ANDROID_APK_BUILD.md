# Building the VIBE Android APK with GitHub Actions

This repository includes an automated **GitHub Actions** workflow (`.github/workflows/build-android-apk.yml`) powered by **Capacitor** to compile VIBE into an installable Android `.apk` automatically.

## 1. Automatic Debug APK (Zero Setup)

Every push to `main` / `master`, pull request, or manual run from the **Actions** tab builds `VIBE-debug.apk` with no extra secrets required:

1. Push this project to a GitHub repository.
2. Open the **Actions** tab → select **Build Android APK**.
3. Wait for the workflow to complete (or click **Run workflow** manually).
4. Scroll to **Artifacts** at the bottom of the run summary and download `VIBE-Android-APK-<number>`.
5. Unzip and install `VIBE-debug.apk` on your Android device (enable *Install unknown apps* when prompted).

## 2. Signed Release APK (Optional, for Distribution / Play Store)

To also generate a signed `VIBE-release.apk` automatically in GitHub Actions:

1. Generate a signing keystore locally:
   ```bash
   keytool -genkey -v -keystore vibe-release.keystore -alias vibe -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Base64-encode the keystore:
   ```bash
   base64 -w 0 vibe-release.keystore
   ```
3. In GitHub, open **Settings → Secrets and variables → Actions** and add:
   - `ANDROID_KEYSTORE_BASE64`: the base64 output from step 2
   - `ANDROID_KEYSTORE_PASSWORD`: your keystore password
   - `ANDROID_KEY_ALIAS`: your key alias (e.g. `vibe`)
   - `ANDROID_KEY_PASSWORD`: your key password
4. Push a git tag like `v1.0.0` (`git tag v1.0.0 && git push origin v1.0.0`) to automatically attach the APK(s) to a **GitHub Release**.

## 3. Local Build Commands

If you have Android Studio and JDK 21 installed locally:

```bash
npm install
npm run android:prepare
npm run android:apk
```

The generated APK will be output to `android/app/build/outputs/apk/debug/app-debug.apk`.

## Notes for Android APK Usage

- **Permissions included:** Internet, Camera, Microphone (for WebRTC voice/video calls and voice messages), Media access, Vibration, and Notifications.
- **Keyboard & Theme:** Configured with `adjustResize` and `#0b0f19` dark system bars to match VIBE's dark opening interface.
- **Sign-In inside WebView:** Email/Password sign-in works directly inside the APK WebView once enabled in Firebase Console → Authentication → Sign-in method. (Google's OAuth security policy restricts embedded WebView popups; for Google Sign-In on mobile, use the installed PWA or configure native Google Sign-In credentials in Firebase Console.)
