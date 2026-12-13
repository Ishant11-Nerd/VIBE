# VIBE Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Core Data Invariants
1. **PII Isolation**: User email, FCM tokens, theme configs, and blocked user lists live exclusively under `/users/{userId}/private/settings` and are readable/writable ONLY by `request.auth.uid == userId`. `/users/{userId}` contains zero PII and disables `list` queries completely.
2. **Verified Identity Gate**: Every read and write operation requires an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
3. **Conversation Master Gate**: Every subcollection under `/conversations/{conversationId}` (`members`, `messages`) strictly checks membership on the parent conversation document via `get()` (or `getAfter()` for atomic batch creation). Non-members receive `PERMISSION_DENIED`.
4. **Terminal State Locking**: Friend requests (`accepted`, `declined`) and calls (`ended`, `declined`, `missed`) cannot be reopened or mutated after reaching a terminal status.
5. **Temporal & Volumetric Integrity**: All `createdAt` / `updatedAt` timestamps must match `request.time`. Every string and array is strictly bounded to prevent Denial-of-Wallet attacks.
6. **Strict Action-Based Updates**: Every `update` path wraps an `isValid[Entity](incoming())` check AND strictly allowlists `affectedKeys().hasOnly(...)` per action.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempts to create `/users/{uid}`.
2. **PII Cross-Read**: Authenticated user `bob` attempts `get` on `/users/alice/private/settings`.
3. **User Directory Scraping**: Authenticated user attempts `list` on `/users` or `/usernames`.
4. **Shadow Field Injection (Ghost Field)**: User updates `/users/{uid}` adding `{ isAdmin: true }` or `{ isVerified: true }`.
5. **Identity Spoofing on Message**: User `bob` (member of conv `c1`) creates a message in `/conversations/c1/messages/m1` with `senderId: "alice"`.
6. **Unauthorized Chat Eavesdropping**: User `mallory` (not in `memberIds`) attempts `get` or `list` on `/conversations/c1/messages`.
7. **ID Poisoning**: Attacker creates `/conversations/../../admin$bad` or a 200-char document ID.
8. **Value Poisoning on Whitelisted Update**: User updates `text` on their own message to a 5,000-character payload (exceeding `4000` limit) or a boolean.
9. **Terminal State Resurrection**: User attempts to update a `friendRequests` doc from `status: "declined"` back to `status: "pending"`.
10. **Immutable Field Tampering**: User updates a conversation changing `createdBy` or `createdAt`.
11. **Non-Admin Group Hijack**: Regular group member attempts to remove an admin or overwrite `adminIds`.
12. **Cross-User Call Interception**: User `mallory` attempts to read or answer `/calls/call_1` between `alice` and `bob`.
