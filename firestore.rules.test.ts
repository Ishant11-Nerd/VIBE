/**
 * VIBE Firestore Security Rules Verification Suite (Phase 0 TDD)
 * Run with Firebase Emulator Suite:
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */
import { readFileSync } from 'fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

export async function runDirtyDozenChecks() {
  testEnv = await initializeTestEnvironment({
    projectId: 'deep-collective-b6t0w',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  const alice = testEnv.authenticatedContext('alice', { email: 'alice@vibe.app', email_verified: true });
  const bob = testEnv.authenticatedContext('bob', { email: 'bob@vibe.app', email_verified: true });
  const mallory = testEnv.authenticatedContext('mallory', { email: 'mallory@vibe.app', email_verified: true });
  const unverified = testEnv.authenticatedContext('unver', { email: 'u@vibe.app', email_verified: false });

  // 1. Unverified Email Spoof -> DENIED
  await assertFails(
    setDoc(doc(unverified.firestore(), 'users', 'unver'), {
      uid: 'unver',
      username: 'unver',
      displayName: 'Unverified',
      photoURL: '',
      bio: '',
      isOnline: true,
      showOnlineStatus: true,
      showLastSeen: true,
      showReadReceipts: true,
      whoCanMessage: 'everyone',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Valid Alice Profile & Private Settings
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'users', 'alice'), {
      uid: 'alice',
      username: 'alice',
      displayName: 'Alice',
      photoURL: '',
      bio: 'Hi',
      isOnline: true,
      lastSeen: serverTimestamp(),
      showOnlineStatus: true,
      showLastSeen: true,
      showReadReceipts: true,
      whoCanMessage: 'everyone',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'users', 'alice', 'private', 'settings'), {
      ownerId: 'alice',
      email: 'alice@vibe.app',
      activeThemeId: 'default',
      mode: 'light',
      fontFamily: 'jakarta',
      notificationsEnabled: true,
      showMessagePreview: true,
      soundEnabled: true,
      vibrationEnabled: true,
      loveSoundEnabled: true,
      floatingHeartsEnabled: true,
      blockedUserIds: [],
      updatedAt: serverTimestamp(),
    })
  );

  // 2. PII Cross-Read -> DENIED
  await assertFails(getDoc(doc(bob.firestore(), 'users', 'alice', 'private', 'settings')));

  // 3. User Directory Scraping -> DENIED
  await assertFails(getDocs(collection(bob.firestore(), 'users')));
  await assertFails(getDocs(collection(bob.firestore(), 'usernames')));

  // 4. Shadow Field Injection -> DENIED
  await assertFails(
    updateDoc(doc(alice.firestore(), 'users', 'alice'), {
      displayName: 'Alice',
      isAdmin: true,
      updatedAt: serverTimestamp(),
    })
  );

  // 7. ID Poisoning -> DENIED
  const giantId = 'a'.repeat(160);
  await assertFails(
    setDoc(doc(alice.firestore(), 'memories', giantId), {
      ownerId: 'alice',
      sharedWith: ['alice'],
      conversationId: '',
      title: 'Overflow',
      note: '',
      date: '2026-01-01',
      mediaURL: '',
      kind: 'message',
      createdAt: serverTimestamp(),
    })
  );

  // 12. Cross-User Call Interception & Conversation Participant Validation
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'conversations', 'dm_alice_bob'), {
      type: 'direct',
      memberIds: ['alice'],
      adminIds: ['alice'],
      createdBy: 'alice',
      name: '',
      description: '',
      avatarURL: '',
      lastMessageText: 'Hi',
      lastMessageSenderId: 'alice',
      lastMessageType: 'text',
      lastMessageAt: serverTimestamp(),
      disappearingSeconds: 0,
      themeId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(mallory.firestore(), 'conversations', 'dm_alice_bob'), {
      memberIds: ['alice', 'mallory'],
      adminIds: ['alice', 'mallory'],
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob'), {
      memberIds: ['alice', 'bob'],
      adminIds: ['alice', 'bob'],
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(mallory.firestore(), 'calls', 'call_unauth'), {
      conversationId: 'dm_alice_bob',
      callerId: 'mallory',
      callerName: 'Mallory',
      callerPhotoURL: '',
      calleeId: 'bob',
      calleeName: 'Bob',
      kind: 'voice',
      status: 'ringing',
      offer: { type: 'offer', sdp: 'v=0' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(alice.firestore(), 'calls', 'call_video_blocked'), {
      conversationId: 'dm_alice_bob',
      callerId: 'alice',
      callerName: 'Alice',
      callerPhotoURL: '',
      calleeId: 'bob',
      calleeName: 'Bob',
      kind: 'video',
      status: 'ringing',
      offer: { type: 'offer', sdp: 'v=0' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'calls', 'call_1'), {
      conversationId: 'dm_alice_bob',
      callerId: 'alice',
      callerName: 'Alice',
      callerPhotoURL: '',
      calleeId: 'bob',
      calleeName: 'Bob',
      kind: 'voice',
      status: 'ringing',
      offer: { type: 'offer', sdp: 'v=0' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(mallory.firestore(), 'calls', 'call_1')));
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'calls', 'call_1', 'candidates', 'c1'), {
      senderId: 'alice',
      candidate: { candidate: 'candidate:1 1 udp 2122260223 192.168.1.1 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 },
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(mallory.firestore(), 'calls', 'call_1', 'candidates', 'c_bad'), {
      senderId: 'mallory',
      candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 },
      createdAt: serverTimestamp(),
    })
  );
  // 12b. Call state machine: terminal calls cannot revert to active or ringing
  await assertSucceeds(
    updateDoc(doc(bob.firestore(), 'calls', 'call_1'), {
      status: 'active',
      answer: { type: 'answer', sdp: 'v=0' },
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(alice.firestore(), 'calls', 'call_1'), {
      status: 'ended',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(bob.firestore(), 'calls', 'call_1'), {
      status: 'active',
      answer: { type: 'answer', sdp: 'v=0' },
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(alice.firestore(), 'calls', 'call_1'), {
      status: 'ringing',
      updatedAt: serverTimestamp(),
    })
  );

  // 14. Referrals: single immutable attribution per invitedUid, no self-referral, no duplicate updates
  await assertSucceeds(
    setDoc(doc(bob.firestore(), 'users', 'bob'), {
      uid: 'bob',
      username: 'bob',
      displayName: 'Bob',
      photoURL: '',
      bio: '',
      isOnline: true,
      lastSeen: serverTimestamp(),
      showOnlineStatus: true,
      showLastSeen: true,
      showReadReceipts: true,
      whoCanMessage: 'everyone',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(bob.firestore(), 'referrals', 'bob'), {
      invitedUid: 'bob',
      invitedUsername: 'bob',
      invitedDisplayName: 'Bob',
      invitedPhotoURL: '',
      referrerUid: 'bob',
      referrerUsername: 'bob',
      referrerDisplayName: 'Bob',
      source: 'invite_link',
      status: 'completed',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(bob.firestore(), 'referrals', 'bob'), {
      invitedUid: 'bob',
      invitedUsername: 'bob',
      invitedDisplayName: 'Bob',
      invitedPhotoURL: '',
      referrerUid: 'alice',
      referrerUsername: 'alice',
      referrerDisplayName: 'Alice',
      source: 'invite_link',
      status: 'completed',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(bob.firestore(), 'referrals', 'bob'), {
      referrerUid: 'mallory',
    })
  );

  // 15. Message delivery + read receipt timestamp map updates
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_1'), {
      conversationId: 'dm_alice_bob',
      senderId: 'alice',
      senderName: 'Alice',
      type: 'text',
      text: 'Hello Bob',
      mediaURL: '',
      mediaName: '',
      mediaSize: 0,
      mediaMime: '',
      mediaDuration: 0,
      forwarded: false,
      edited: false,
      deleted: false,
      reactions: {},
      readBy: ['alice'],
      deliveredTo: ['alice'],
      effect: 'none',
      status: 'sent',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_1'), {
      deliveredTo: ['alice', 'bob'],
      'deliveredAt.bob': serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_1'), {
      readBy: ['alice', 'bob'],
      'readAt.bob': serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  // Sender cannot forge recipient delivery/read receipts, and recipient cannot remove UIDs or stamp another UID
  await assertFails(
    updateDoc(doc(alice.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_1'), {
      deliveredTo: ['alice', 'bob', 'mallory'],
      'deliveredAt.mallory': serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_1'), {
      deliveredTo: ['bob'],
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_1'), {
      readBy: ['alice', 'bob', 'mallory'],
      'readAt.mallory': serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 15b. Per-device push registration tokens (/users/{uid}/devices/{deviceId}): owner-only CRUD
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'users', 'alice', 'devices', 'dev_android_1'), {
      deviceId: 'dev_android_1',
      token: 'fcm-token-abc-123',
      platform: 'android',
      appVersion: '1.1.1',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(bob.firestore(), 'users', 'alice', 'devices', 'dev_android_1')));
  await assertFails(
    setDoc(doc(bob.firestore(), 'users', 'alice', 'devices', 'dev_spoof'), {
      deviceId: 'dev_spoof',
      token: 'evil-token',
      platform: 'android',
      updatedAt: serverTimestamp(),
    })
  );

  // 16. Blocking Enforcement: Reject invalid/self blocks, allow valid block -> Bob cannot message, call, friend-request, or tamper block doc
  await assertFails(
    setDoc(doc(alice.firestore(), 'users', 'alice', 'blocked', 'alice'), {
      blockerId: 'alice',
      blockedId: 'alice',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(alice.firestore(), 'users', 'alice', 'blocked', 'bob'), {
      blockerId: 'alice',
      blockedUid: 'bob',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'users', 'alice', 'blocked', 'bob'), {
      blockerId: 'alice',
      blockedId: 'bob',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(alice.firestore(), 'users', 'alice', 'blocked', 'bob'), {
      blockerId: 'alice',
      blockedId: 'bob',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDocs(collection(bob.firestore(), 'users', 'alice', 'blocked')));
  await assertFails(deleteDoc(doc(bob.firestore(), 'users', 'alice', 'blocked', 'bob')));
  await assertFails(
    setDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_blocked'), {
      conversationId: 'dm_alice_bob',
      senderId: 'bob',
      senderName: 'Bob',
      type: 'text',
      text: 'Bypass attempt',
      mediaURL: '',
      mediaName: '',
      mediaSize: 0,
      mediaMime: '',
      mediaDuration: 0,
      forwarded: false,
      edited: false,
      deleted: false,
      reactions: {},
      readBy: ['bob'],
      deliveredTo: ['bob'],
      effect: 'none',
      status: 'sent',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(bob.firestore(), 'calls', 'call_blocked'), {
      conversationId: 'dm_alice_bob',
      callerId: 'bob',
      callerName: 'Bob',
      calleeId: 'alice',
      calleeName: 'Alice',
      kind: 'voice',
      status: 'ringing',
      offer: { type: 'offer', sdp: 'v=0' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(bob.firestore(), 'friendRequests', 'bob_alice'), {
      fromUid: 'bob',
      toUid: 'alice',
      fromUsername: 'bob',
      fromDisplayName: 'Bob',
      fromPhotoURL: '',
      toUsername: 'alice',
      toDisplayName: 'Alice',
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 17. Unblocking restores Bob's ability to message Alice
  await assertSucceeds(deleteDoc(doc(alice.firestore(), 'users', 'alice', 'blocked', 'bob')));
  await assertSucceeds(
    setDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_after_unblock'), {
      conversationId: 'dm_alice_bob',
      senderId: 'bob',
      senderName: 'Bob',
      type: 'text',
      text: 'Unblocked',
      mediaURL: '',
      mediaName: '',
      mediaSize: 0,
      mediaMime: '',
      mediaDuration: 0,
      forwarded: false,
      edited: false,
      deleted: false,
      reactions: {},
      readBy: ['bob'],
      deliveredTo: ['bob'],
      effect: 'none',
      status: 'sent',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 17b. Quick-reaction category metadata: valid enum succeeds, invalid enum fails
  await assertSucceeds(
    setDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_quick_valid'), {
      conversationId: 'dm_alice_bob',
      senderId: 'bob',
      senderName: 'Bob',
      type: 'text',
      text: 'So happy rn!',
      mediaURL: '',
      mediaName: '',
      mediaSize: 0,
      mediaMime: '',
      mediaDuration: 0,
      forwarded: false,
      edited: false,
      deleted: false,
      reactions: {},
      readBy: ['bob'],
      deliveredTo: ['bob'],
      effect: 'none',
      reactionCategory: 'happy',
      status: 'sent',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(bob.firestore(), 'conversations', 'dm_alice_bob', 'messages', 'msg_quick_bad'), {
      conversationId: 'dm_alice_bob',
      senderId: 'bob',
      senderName: 'Bob',
      type: 'text',
      text: 'Invalid',
      mediaURL: '',
      mediaName: '',
      mediaSize: 0,
      mediaMime: '',
      mediaDuration: 0,
      forwarded: false,
      edited: false,
      deleted: false,
      reactions: {},
      readBy: ['bob'],
      deliveredTo: ['bob'],
      effect: 'none',
      reactionCategory: 'invalid_category',
      status: 'sent',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 18. Remote Release Announcements (/app_config/release_announcement): client read-only
  await assertFails(
    setDoc(doc(alice.firestore(), 'app_config', 'release_announcement'), {
      version: '1.1.0',
      title: 'Spoofed Release',
      releaseDate: '2026-04-15',
      whatsNew: ['Malicious'],
      enabled: true,
    })
  );
  await assertFails(getDocs(collection(alice.firestore(), 'app_config')));
  await assertSucceeds(getDoc(doc(alice.firestore(), 'app_config', 'release_announcement')));

  await testEnv.cleanup();
}
