# VIBE — Firebase Setup, Architecture, Deployment & Android APK Guide

## 1. Provisioned Firebase Project
- **Project ID:** `deep-collective-b6t0w`
- **Firestore Database ID:** `ai-studio-b076d984-df4b-4677-aafa-529e1d2be6a4`
- **Storage Bucket:** `deep-collective-b6t0w.firebasestorage.app`
- **Web OAuth Client ID:** `734344454875-0072pdupgu3jaq8v61lce5ocisf2hh9g.apps.googleusercontent.com`
- **Android Application ID:** `com.vibe.messaging`
- Client config is loaded automatically from `firebase-applet-config.json`.

## 2. External Firebase & Google Cloud Configuration Steps
Firestore rules (`firestore.rules`) are deployed directly to `deep-collective-b6t0w`. To enable every native Android and background feature in production:

1. **Android APK Native Google Sign-In (Credential Manager)**:
   - Open **Firebase Console → Project Settings → Your apps → Add Android app** with package name `com.vibe.messaging`.
   - Register both **SHA-1** and **SHA-256** fingerprints of your Android signing keystore (use a consistent release keystore via GitHub Secrets so the fingerprint stays identical on every build).
   - In **Google Cloud Console → APIs & Services → Credentials**, verify that an **Android OAuth 2.0 Client ID** exists for `com.vibe.messaging` with your SHA-1 fingerprint, and that the **Web OAuth 2.0 Client ID** (`734344454875-0072pdupgu3jaq8v61lce5ocisf2hh9g.apps.googleusercontent.com`) is enabled under **Firebase Console → Authentication → Sign-in method → Google**.
   - Optionally store `google-services.json` (base64-encoded) in the GitHub Actions secret `GOOGLE_SERVICES_JSON_BASE64`.
2. **Firebase Storage (for photos, videos, files, voice notes, avatars)**:
   - Open **Firebase Console → Storage → Get Started** → Paste the contents of `storage.rules` into the Rules tab and click **Publish**.
3. **Composite Indexes (Firestore)**:
   - If Firestore prompts in browser console to create a composite index for `conversations` (`memberIds` + `lastMessageAt`), `memories` (`sharedWith` + `createdAt`), or `statuses` (`visibleTo` + `createdAt`), click the direct console link printed in the console message to create it in one click.
4. **Incoming Call & Message Push Notifications When App Process Is Killed (FCM)**:
   - While VIBE is open or backgrounded, incoming calls trigger native Android high-priority full-screen notifications on channel `vibe_calls` with caller photo, ringtone, vibration, and **Accept / Decline** actions.
   - To wake the phone even when the Android app process has been swiped away / force-killed, add Firebase Cloud Messaging (`google-services.json` + FCM token registration) and deploy a Firebase Cloud Function (`onDocumentCreated('calls/{callId}')` and `onDocumentCreated('conversations/{convId}/messages/{msgId}')`) using `firebase-admin/messaging` with `android.priority = 'high'` sending a data-only push payload to the recipient's `fcmToken`.

## 3. Firestore Database Structure
- `/users/{userId}` — Public, PII-free user profile (`uid`, `username`, `displayName`, `photoURL`, `bio`, presence, privacy flags).
- `/users/{userId}/private/settings` — PII-isolated settings (`email`, active theme, light/dark/system mode, font family & scale, homepage effects, custom colors, notification prefs, `blockedUserIds`, `fcmToken`).
- `/users/{userId}/starredMessages/{starId}` — User's starred/favorite messages.
- `/usernames/{username}` — Unique lowercase username lookup index (no list scraping).
- `/friendRequests/{requestId}` — Pending/accepted/declined friend invitations.
- `/friends/{friendshipId}` — Active bidirectional friendships.
- `/conversations/{conversationId}` — Direct, Group, and Notes-to-Self chats (`memberIds`, `adminIds`, `themeId`, `disappearingSeconds`, `loveMode`).
- `/conversations/{conversationId}/members/{memberId}` — Per-member pin/archive/mute/unread/typing state.
- `/conversations/{conversationId}/messages/{messageId}` — Real-time messages (text, media, voice, love bursts, replies, reactions, read receipts, scheduled & disappearing metadata).
- `/memories/{memoryId}` — Shared photo, note, and milestone memories.
- `/statuses/{statusId}` — 24-hour Daily Status stories with explicit viewer access control and non-owner deduplicated `viewedBy`.
- `/statuses/{statusId}/views/{viewerId}` — Per-viewer audit record (`viewerId`, `displayName`, `username`, `photoURL`, `viewedAt`); listable exclusively by the status owner.
- `/calls/{callId}` + `callerCandidates` / `calleeCandidates` — Real WebRTC P2P signaling documents.
- `/reports/{reportId}` — User safety/abuse reports.

## 4. Build & Deployment
```bash
npm install
npm run build
```
Serve the built `dist/` bundle over HTTPS (required for PWA service workers, camera/microphone, and WebRTC). For Android APK instructions, see `ANDROID_APK_BUILD.md`.
