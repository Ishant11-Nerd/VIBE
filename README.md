<p align="center">
  <img src="public/pwa-512x512.png" alt="VIBE App Logo" width="112" height="112" />
</p>

<h1 align="center">VIBE</h1>

<p align="center">
  <strong>Real-time messaging, WebRTC voice calls, shared Memories, and full custom theming — natively packaged for Android, Windows Desktop, and Web.</strong>
</p>

<p align="center">
  <a href="https://github.com/Ishant11-Nerd/VIBE/releases/latest">
    <img src="https://img.shields.io/github/v/release/Ishant11-Nerd/VIBE?label=Latest%20Stable&color=6366f1" alt="Latest Stable Release" />
  </a>
  <a href="https://github.com/Ishant11-Nerd/VIBE/releases/latest">
    <img src="https://img.shields.io/badge/Android-APK%20Download-3ddc84?logo=android&logoColor=white" alt="Android APK Download" />
  </a>
  <a href="https://github.com/Ishant11-Nerd/VIBE/releases/latest">
    <img src="https://img.shields.io/badge/Windows-Desktop%20Installer-0078d4?logo=windows&logoColor=white" alt="Windows Installer Download" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" />
  </a>
</p>

---

## Introduction

**VIBE** is a fast, personal, real-time messaging application built on React, TypeScript, and Firebase, distributed natively as an **Android APK** (Capacitor 7) and a **Windows Desktop application** (Tauri v2). Every platform connects to the exact same real-time Firebase backend so your messages, friends, spaces, themes, and memories stay continuously synchronized across your phone and PC.

---

## Main Features

- **Real-Time Messaging & Media:** Instant direct and group conversations with 3-state VIBE chevron delivery & read receipts, typing indicators, Quick Reactions, replies, voice notes, photo & video attachment sharing, link previews, and mobile-optimized multi-line typing.
- **WebRTC Voice Calls:** Peer-to-peer WebRTC voice calling with native incoming call notifications. *(Video calling is temporarily unavailable and postponed for a future update.)*
- **Multiple 24-Hour Statuses:** Upload multiple photo and text status updates in sequence with a fullscreen uncropped viewer.
- **Complete Custom Theme Engine:** Customize application backgrounds, headers, navigation, bubbles, fonts, icons, wallpapers, and accents — or switch between curated presets.
- **Shared Memories & Scrapbook:** Capture and revisit shared photo memories with Polaroid and scrapbook card layouts.
- **Friend Invite Links & Spaces:** Add friends effortlessly with invite links and organize conversations into Spaces.
- **Native Android & Windows Apps:** Standalone native packaging with persistent login sessions, Cyber Neon default icon & selectable launcher icons, and desktop notifications.
- **Built-In Automatic Updates:** Automatically checks official [GitHub Releases](https://github.com/Ishant11-Nerd/VIBE/releases), previews what's new, verifies **SHA-256 checksums** (and Android package signatures), and upgrades smoothly without wiping your account or local preferences.

---

## Downloads

**Latest Stable Version:** `v1.1.1` (*VIBE 1.1*)

| Platform | Package | Download |
| --- | --- | --- |
| **Android** (Android 8.0+, App Version `1.1.1`) | Signed APK (`VIBE-v1.1.1-android.apk`) | **[Download Latest Android APK](https://github.com/Ishant11-Nerd/VIBE/releases/latest)** |
| **Windows Desktop** (Windows 10 / 11 64-bit, Version `1.1.1`) | NSIS Installer (`VIBE-v1.1.1-windows-setup.exe`) | **[Download Latest Windows Installer](https://github.com/Ishant11-Nerd/VIBE/releases/latest)** |
| **Checksums** | Integrity Manifest (`SHA256SUMS.txt`) | **[Verify Release Checksums](https://github.com/Ishant11-Nerd/VIBE/releases/latest)** |
| **All Versions** | Archive of Previous Releases | **[Browse Previous Releases](https://github.com/Ishant11-Nerd/VIBE/releases)** |

> Previous stable versions remain permanently available in [GitHub Releases](https://github.com/Ishant11-Nerd/VIBE/releases) and are never deleted or overwritten when new updates ship.

---

## Installation Instructions

### Android APK Installation
1. Open **[Latest Release](https://github.com/Ishant11-Nerd/VIBE/releases/latest)** on your Android device and download `VIBE-v<version>-android.apk`.
2. Tap the downloaded APK file. If prompted, enable **Install unknown apps** for your browser or file manager.
3. Tap **Install**, then launch **VIBE** from your home screen and sign in with your email and password.
4. **Automatic Updates:** Once installed, VIBE checks for newer stable versions automatically on launch and in **Settings -> Application Updates**. Tap **DOWNLOAD & UPDATE** to download, verify SHA-256 + signing certificate compatibility, and install updates in place without losing your login or data.

### Windows Desktop Installation
1. Open **[Latest Release](https://github.com/Ishant11-Nerd/VIBE/releases/latest)** on your Windows 10 or Windows 11 PC and download `VIBE-v<version>-windows-setup.exe`.
2. Run the installer and follow the setup wizard (VIBE uses the built-in Windows WebView2 runtime—no browser tab or address bar).
3. Launch **VIBE** from the Start Menu or Desktop shortcut and sign in with the same account used on Android or Web.
4. **Automatic Updates:** VIBE checks GitHub Releases automatically and offers **UPDATE NOW** inside the app. Updates download with live progress, verify SHA-256 checksums, and launch the verified installer while preserving your saved session.

---

## Branding & Screenshots

| App Icon (Standard) | App Icon (Adaptive / Maskable) |
| :---: | :---: |
| <img src="public/pwa-192x192.png" alt="VIBE Icon" width="128" /> | <img src="public/pwa-maskable-512x512.png" alt="VIBE Maskable Icon" width="128" /> |

> Want to showcase live UI captures from your latest release? Add PNG screenshots under `docs/screenshots/` (for example `chat-mobile.png`, `desktop-window.png`, `custom-themes.png`, and `update-popup.png`) and embed them here.

---

## Version History

| Version | Release Label | Platforms | Highlights | Release Link |
| --- | --- | --- | --- | --- |
| `v1.1.1` | **VIBE 1.1** | Android (`1.1.1`), Windows (`1.1.1`), Web | Fixed Windows auto-update loop (exit-before-install supervisor, on-disk version verification, Service Worker cache purge), fixed external GitHub Release links, and refined post-update What's New state reconciliation. | [View v1.1.1](https://github.com/Ishant11-Nerd/VIBE/releases/tag/v1.1.1) |
| `v1.1.0` | **VIBE 1.1** | Android (`1.1`), Windows (`1.1.0`), Web | 3-state chevron delivery & read receipts, multiple statuses & uncropped fullscreen viewer, Quick Reactions, reliable UID identity, mobile keyboard & media viewer fixes, WebRTC voice calling (video calling postponed). | [View v1.1.0](https://github.com/Ishant11-Nerd/VIBE/releases/tag/v1.1.0) |
| `v1.0.0` | **VIBE V1** | Android, Windows, Web | Initial public multi-platform release with native Android/Windows auto-updater, Tauri v2 desktop app, full custom theme engine, and automated release pipeline. | [View v1.0.0](https://github.com/Ishant11-Nerd/VIBE/releases/tag/v1.0.0) |

See the full history in [`CHANGELOG.md`](./CHANGELOG.md).

---

## Security & Distribution Integrity

- **Public GitHub Releases API:** Update checks use public read-only GitHub Releases endpoints—no personal access tokens or secrets are embedded in client builds.
- **Trusted Download Origins:** Both the native Android downloader and the Windows Rust updater enforce HTTPS and restrict downloads and redirects strictly to trusted GitHub release hosts.
- **Cryptographic Verification:** Every official release publishes `SHA256SUMS.txt`. Both Android and Windows verify downloaded binaries against expected SHA-256 digests before launching installation. Android additionally verifies package ID (`com.vibe.messaging`), version code progression, and signing certificate continuity.
- **No Secrets in Source:** Keystores, `.env` files, `google-services.json`, and Firebase service account credentials are excluded via `.gitignore` and injected only inside GitHub Actions Secrets during builds.

---

## Development & Building from Source

```bash
# Install dependencies
npm install

# Run web development server (port 3000)
npm run dev

# Run updater unit tests & TypeScript typecheck
npm run test:updater
npm run lint

# Sync version.json across package.json, Android, and Tauri manifests
npm run version:sync

# Prepare & build local Android Debug APK (requires JDK 21 + Android SDK)
npm run android:apk

# Build local Windows Desktop NSIS Installer (requires Windows + Rust + WebView2)
npm run desktop:build
```

For full release automation, keystore setup, and publishing workflows, read [`RELEASE_GUIDE.md`](./RELEASE_GUIDE.md) and [`ANDROID_APK_BUILD.md`](./ANDROID_APK_BUILD.md).

---

## Repository Discoverability

Recommended GitHub repository settings for `Ishant11-Nerd/VIBE`:

- **Description:** `VIBE — Real-time messaging app for Android, Windows Desktop, and Web with custom themes, WebRTC voice calls, shared Memories, and built-in GitHub Releases auto-updates.`
- **Topics:** `messaging-app` `react` `typescript` `firebase` `capacitor` `android-apk` `tauri` `windows-desktop` `webrtc` `pwa`

---

## License

VIBE is open-source software licensed under the **[MIT License](./LICENSE)**.

**Why MIT?** The MIT License is permissive, concise, and widely recognized across the open-source ecosystem. It allows users, reviewers, and contributors to freely inspect, verify, build, modify, and redistribute VIBE across Android, Windows, and Web while preserving clear attribution and standard warranty protection.
