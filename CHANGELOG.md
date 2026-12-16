# Changelog

All notable changes to **VIBE** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/). Official releases are published through [GitHub Releases](https://github.com/Ishant11-Nerd/VIBE/releases) with Android APK, Windows Desktop Installer (`.exe`), and verified `SHA256SUMS.txt`.

## [1.1.0] - 2026-12-15

### What's New
- Official **VIBE 1.1** (`v1.1.0`) release for **Android** (`1.1`, `versionCode 10101`), **Windows Desktop** (`1.1.0`), and **Web**.
- Major messaging reliability, identity, media viewing, status updates, and Love Mode upgrade across all platforms.
- **Note on Video Calling:** Video calling is temporarily unavailable in **VIBE 1.1** and has been postponed for a future update. Peer-to-peer WebRTC **voice calling**, voice messages, photos, and video chat attachments remain fully supported.

### New Features
- **3-State VIBE Chevron Delivery & Read Indicators:** Single tick when accepted by Firebase, double chevron when delivered to the recipient's device, and bold blue/red neon chevrons when read—driven by real backend delivery and read acknowledgements.
- **Multiple 24-Hour Statuses & Fullscreen Uncropped Viewer:** Upload multiple photo and text status updates in succession without overwriting previous updates, displayed chronologically in an aspect-ratio-preserving fullscreen status viewer.
- **Quick Reactions Drawer & Expanded Little Love Pool:** Instant 8-category quick emoji reaction drawer and an expanded anti-repeat Little Love prompt pool.
- **Rich External Link Sharing & Previews:** In-chat link cards (including YouTube and web previews) alongside native Android Share sheet handling.

### Improvements
- **Account Identity & Friend Resolution:** Strengthened stable Firebase Authentication UID mapping for friend lists and conversation participants, preventing "VIBE friend" fallback labels and unreachable conversation bugs.
- **Chat Layout & Keyboard Ergonomics:** Pinned chat header, smooth keyboard resize without shifting the header offscreen, smart auto-scroll preservation when reading history, and per-user Love Mode nicknames with in-chat system notifications.
- **Fullscreen Photo & Video Attachment Viewing:** Immersive aspect-ratio-preserving fullscreen image viewer and fixed fullscreen video attachment exit loop.
- **WebRTC Voice Calling & STUN/TURN Reliability:** Preserved and hardened audio-only WebRTC voice calling with ICE reconnection, Android audio routing, and microphone permission checks while removing video-call UI, camera permissions for calls, and video call signaling rules.
- **Cyber Neon Main Icon:** Set Cyber Neon as the default VIBE icon while keeping the classic option available in the icon chooser.

### Bug Fixes
- Fixed account-specific conversation access and missing profile display names caused by UID/email lookup mismatches.
- Fixed mobile keyboard shifting chat headers out of view during typing.
- Fixed video player re-entering fullscreen in a loop when exiting fullscreen.
- Fixed Love Mode nickname edits overwriting both participants instead of updating per-user partner nicknames.
- Hardened blocking, online presence accuracy, and push/local notification delivery.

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
