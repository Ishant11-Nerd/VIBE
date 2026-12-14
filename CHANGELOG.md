# Changelog

All notable changes to **VIBE** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/). Official releases are published through [GitHub Releases](https://github.com/Ishant11-Nerd/VIBE/releases) with Android APK, Windows Desktop Installer (`.exe`), and verified `SHA256SUMS.txt`.

## [1.0.0] - 2026-12-14

### What's New
- Official public release of **VIBE V1** (`v1.0.0`) for **Android**, **Windows Desktop**, and **Web**.
- Built-in automatic update system powered by GitHub Releases with SHA-256 verification and in-app changelog previews.

### New Features
- **Native Android Automatic Updater:** Checks GitHub Releases on launch, periodically, and on demand from **Settings -> Application Updates**, downloads signed APKs with live progress, verifies SHA-256 checksums and package signing certificates, and launches the native Android installer without wiping user data.
- **Windows Desktop Application (Tauri v2):** Standalone Windows 10/11 desktop app with native window chrome, persistent login session, native notifications, and built-in GitHub Releases auto-updater.
- **Automated Multi-Platform Release Pipeline:** Pushing a semantic version tag (`v*`) builds the signed Android APK, Windows NSIS `.exe` installer, and `SHA256SUMS.txt` automatically.
- **Full Custom Theme Engine:** Granular color, wallpaper, bubble, typography, and layout customization alongside built-in curated themes.
- **Messaging, Calls, Spaces & Memories:** Real-time direct & group chat, voice notes, WebRTC voice/video calling, invite links, shared spaces, and Polaroid/scrapbook Memories.

### Improvements
- Centralized version management (`version.json` + `scripts/sync-version.mjs`) keeping Web, Android (`versionName` & `versionCode`), and Windows versions synchronized automatically.
- Improved mobile keyboard ergonomics: Enter inserts a new line and expands the composer vertically, with full Gboard autocorrect, emoji, and sticker/GIF keyboard support.
- Streamlined email/password authentication with persistent cross-platform Firebase sessions.

### Bug Fixes
- Fixed photo upload handling in Memories and custom theme wallpapers.
- Fixed scrapbook paper card layout and theme editor contrast handling.
- Fixed friend invite link resolution and deep-link handling.
