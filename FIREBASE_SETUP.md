# VIBE — Firebase Setup, Architecture, Deployment & Android PWA Guide

## 1. Provisioned Firebase Project
- **Project ID:** `deep-collective-b6t0w`
- **Firestore Database ID:** `ai-studio-b076d984-df4b-4677-aafa-529e1d2be6a4`
- **Storage Bucket:** `deep-collective-b6t0w.firebasestorage.app`
- Client config is loaded automatically from `firebase-applet-config.json`.

## 2. Optional Console Steps for Full Feature Coverage
Google Sign-In and Cloud Firestore are provisioned and ready immediately. To activate every optional feature:
1. **Email & Password Authentication**:
   - Open Firebase Console → Authentication → Sign-in method → Enable **Email/Password**.
2. **Firebase Storage (for photos, videos, files, voice notes, avatars)**:
   - Open Firebase Console → Storage → Get Started → Paste the contents of `storage.rules` into the Rules tab and click **Publish**.
3. **Composite Indexes (Firestore)**:
   - If Firestore prompts in browser console to create a composite index for `conversations` (`memberIds` + `lastMessageAt`), `memories` (`sharedWith` + `createdAt`), or `statuses` (`visibleTo` + `createdAt`), click the direct console link printed in the console message to create it in one click.
4. **Background Push Notifications (Firebase Cloud Messaging)**:
   - Foreground/browser notifications and custom Web Audio chimes work immediately once granted in **Settings → Notifications**.
   - For closed-app background push delivery, generate a Web Push certificate (VAPID key) under **Firebase Console → Project Settings → Cloud Messaging** and deploy a Firebase Cloud Function (`onDocumentCreated('conversations/{convId}/messages/{msgId}')`) using `firebase-admin/messaging` to send pushes to recipient `fcmToken`s.

## 3. Firestore Database Structure
- `/users/{userId}` — Public, PII-free user profile (`uid`, `username`, `displayName`, `photoURL`, `bio`, presence, privacy flags).
- `/users/{userId}/private/settings` — PII-isolated settings (`email`, active theme, custom colors, notification prefs, `blockedUserIds`, `fcmToken`).
- `/users/{userId}/starredMessages/{starId}` — User's starred/favorite messages.
- `/usernames/{username}` — Unique lowercase username lookup index (no list scraping).
- `/friendRequests/{requestId}` — Pending/accepted/declined friend invitations.
- `/friends/{friendshipId}` — Active bidirectional friendships.
- `/conversations/{conversationId}` — Direct, Group, and Notes-to-Self chats (`memberIds`, `adminIds`, `themeId`, `disappearingSeconds`, `loveMode`).
- `/conversations/{conversationId}/members/{memberId}` — Per-member pin/archive/mute/unread/typing state.
- `/conversations/{conversationId}/messages/{messageId}` — Real-time messages (text, media, voice, love bursts, replies, reactions, read receipts, scheduled & disappearing metadata).
- `/memories/{memoryId}` — Shared photo, note, and milestone memories.
- `/statuses/{statusId}` — 24-hour Daily Status stories with explicit viewer access control.
- `/calls/{callId}` + `callerCandidates` / `calleeCandidates` — Real WebRTC P2P signaling documents.
- `/reports/{reportId}` — User safety/abuse reports.

## 4. Build & Deployment
```bash
npm install
npm run build
```
Serve the built `dist/` bundle over HTTPS (required for PWA service workers, camera/microphone, and WebRTC).

## 5. Installing VIBE on Android Chrome (PWA)
1. Open the deployed HTTPS URL of **VIBE** in **Google Chrome** on Android.
2. Tap the in-app **Install** button (in the sidebar, onboarding header, or **Settings → Install VIBE App**), or tap Chrome's menu (**⋮**) → **Install app** / **Add to Home screen**.
3. Confirm **Install**. VIBE will appear on your Android home screen with its adaptive maskable icon and launch in standalone full-screen mode.
