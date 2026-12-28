# VIBE Push Relay (Free Cloudflare Workers Option for Firebase Spark)

This standalone worker sends high-priority **data-only** FCM HTTP v1 push notifications without requiring Firebase Cloud Functions or upgrading to the Blaze plan.

## Important Prerequisite Check (IAM Eligibility)

Before deploying this relay, verify whether your Firebase project (`deep-collective-b6t0w`) is:
- **User-owned Spark project:** You can enable the **Firebase Cloud Messaging API**, create a least-privilege Service Account (roles: `roles/datastore.user` or read+device-delete equivalent, plus `roles/firebasecloudmessaging.admin`), and generate a JSON key for **Worker Secrets ONLY**.
- **Google-hosted AI Studio Starter Tier project:** You cannot manage IAM or create service account keys on a Starter Tier project. If IAM is blocked in Google Cloud Console, this relay cannot authenticate to Firestore REST / FCM HTTP v1 until you use a user-owned Firebase Spark project. **Never** embed private keys in the frontend, APK, EXE, or git repository.

## Free Setup Steps (Do NOT commit secrets)

1. Install Wrangler locally (outside the app repo or via `npx`):
   `cp wrangler.toml.example wrangler.toml`
2. Set `ALLOWED_ORIGINS` in `wrangler.toml` to your exact web/Capacitor origins (no wildcard `*`).
3. Upload the Service Account JSON strictly as a Cloudflare encrypted secret:
   `npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON`
4. Deploy:
   `npx wrangler deploy`
5. Set the resulting HTTPS Worker URL in your frontend build environment as `VITE_PUSH_RELAY_URL` (leave empty to disable relay calls without affecting messaging).

## Security Safeguards

- Verifies Firebase ID tokens cryptographically using Google's public RS256 JWKS (`aud`, `iss`, `exp`, `iat`, `sub`).
- Derives `senderId` strictly from the verified token `sub` (ignores caller-supplied sender IDs).
- Verifies conversation membership, message ownership, `status === 'sent'`, non-deleted, non-system, and non-self chats before sending.
- Enforces bidirectional block checks, muted-chat suppression, `notificationsEnabled`, and `showMessagePreview` redaction.
- Sends across all registered device tokens (`devices` limit 20 + legacy `private/settings.fcmToken`) and prunes invalid tokens (`UNREGISTERED` / invalid registration token).
- Logs no message bodies, tokens, or account PII.
- Per-sender rate limiting + 5-minute duplicate event suppression window.
