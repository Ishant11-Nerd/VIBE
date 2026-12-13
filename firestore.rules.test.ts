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
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';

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

  // 12. Cross-User Call Interception -> DENIED
  await assertSucceeds(
    setDoc(doc(alice.firestore(), 'calls', 'call_1'), {
      conversationId: 'dm_alice_bob',
      callerId: 'alice',
      calleeId: 'bob',
      callerName: 'Alice',
      callerPhotoURL: '',
      kind: 'voice',
      status: 'ringing',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(mallory.firestore(), 'calls', 'call_1')));

  await testEnv.cleanup();
}
