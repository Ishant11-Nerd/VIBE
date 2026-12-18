import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  shouldInitCallSession,
  shouldRunAndroidCallFgs,
} from '../src/lib/callUtils';
import {
  isUserActuallyOnline,
  ONLINE_FRESHNESS_MS,
} from '../src/lib/dateUtils';
import {
  getFirestoreDiagnosticsSnapshot,
  resetFirestoreDiagnostics,
  trackFirestoreRead,
  trackListenerCreated,
  trackListenerRemoved,
  trackPresenceWrite,
} from '../src/lib/firestoreDiagnostics';
import {
  clearPersistedAckKeys,
  diffSubscriptionKeys,
  loadPersistedAckKeys,
  savePersistedAckKey,
  shouldMarkConversationReadOnOpen,
  shouldScheduleDeliveryAck,
} from '../src/lib/messagingUtils';

const rootDir = process.cwd();
let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  console.log(`  ✓ ${name}`);
  passed += 1;
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

console.log('Running VIBE Firestore Read Optimization & Lifecycle Tests...');

test('shouldScheduleDeliveryAck prevents startup/reconnect/historical ack storms', () => {
  const base = {
    msgMs: 2_000,
    senderId: 'bob',
    myUid: 'alice',
    isBlocked: false,
    isSelfChat: false,
    hasPendingWrites: false,
    isViewingThisChat: false,
    dedupeKey: '2000:bob:Hello',
    lastAckedKey: undefined,
    persistedAckKey: undefined,
    isInFlight: false,
    memberUnreadCount: 1,
    memberLastReadMs: 1_000,
  };

  assert.equal(shouldScheduleDeliveryAck(base), true, 'New unread inbound message must schedule ack');

  // Reconnect/restart with matching persisted ack key must skip
  assert.equal(
    shouldScheduleDeliveryAck({
      ...base,
      persistedAckKey: '2000:bob:Hello',
    }),
    false
  );

  // Already read historical message (unreadCount===0 && lastReadAt >= msgMs) must skip
  assert.equal(
    shouldScheduleDeliveryAck({
      ...base,
      memberUnreadCount: 0,
      memberLastReadMs: 2_000,
    }),
    false
  );

  // In-flight ack must skip
  assert.equal(
    shouldScheduleDeliveryAck({
      ...base,
      isInFlight: true,
    }),
    false
  );

  // Viewing active chat, own messages, pending writes, blocked, or self chats must skip
  assert.equal(shouldScheduleDeliveryAck({ ...base, isViewingThisChat: true }), false);
  assert.equal(shouldScheduleDeliveryAck({ ...base, senderId: 'alice' }), false);
  assert.equal(shouldScheduleDeliveryAck({ ...base, hasPendingWrites: true }), false);
  assert.equal(shouldScheduleDeliveryAck({ ...base, isBlocked: true }), false);
  assert.equal(shouldScheduleDeliveryAck({ ...base, isSelfChat: true }), false);
});

test('persisted delivery ack cache survives simulated reloads and caps stored keys', () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();
  try {
    savePersistedAckKey('alice', 'conv_1', '100:bob:hi');
    assert.deepEqual(loadPersistedAckKeys('alice'), { conv_1: '100:bob:hi' });

    // Fill past 60 conversations to verify LRU eviction keeps newest entries
    for (let i = 0; i < 70; i++) {
      savePersistedAckKey('alice', `conv_extra_${i}`, `${200 + i}:bob:m`);
    }
    const loaded = loadPersistedAckKeys('alice');
    assert.equal(Object.keys(loaded).length, 60);
    assert.equal(loaded['conv_extra_69'], '269:bob:m');
    assert.equal(loaded['conv_1'], undefined);

    clearPersistedAckKeys('alice');
    assert.deepEqual(loadPersistedAckKeys('alice'), {});
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    }
  }
});

test('diffSubscriptionKeys avoids churn on reorder and produces minimal add/remove diffs', () => {
  // Reordering identical keys must produce empty add/remove sets
  const reorder = diffSubscriptionKeys(['c3', 'c1', 'c2'], ['c1', 'c2', 'c3']);
  assert.deepEqual(reorder, { toAdd: [], toRemove: [] });

  // Adding 1 and removing 1 leaves remaining key untouched
  const diff = diffSubscriptionKeys(['c1', 'c2', ''], ['c2', 'c3']);
  assert.deepEqual(diff, { toAdd: ['c3'], toRemove: ['c1'] });
});

test('shouldMarkConversationReadOnOpen skips redundant writes when already read', () => {
  assert.equal(
    shouldMarkConversationReadOnOpen({
      memberUnreadCount: 0,
      memberLastReadMs: 5_000,
      convLastMessageMs: 5_000,
      lastMessageSenderId: 'bob',
      myUid: 'alice',
      alreadyClearedInSession: false,
    }),
    false
  );

  // Own message never triggers unread mark-read
  assert.equal(
    shouldMarkConversationReadOnOpen({
      memberUnreadCount: 0,
      memberLastReadMs: 1_000,
      convLastMessageMs: 5_000,
      lastMessageSenderId: 'alice',
      myUid: 'alice',
      alreadyClearedInSession: false,
    }),
    false
  );

  // Non-zero unread count or unread inbound timestamp triggers mark-read once
  assert.equal(
    shouldMarkConversationReadOnOpen({
      memberUnreadCount: 2,
      memberLastReadMs: 1_000,
      convLastMessageMs: 5_000,
      lastMessageSenderId: 'bob',
      myUid: 'alice',
      alreadyClearedInSession: false,
    }),
    true
  );

  assert.equal(
    shouldMarkConversationReadOnOpen({
      memberUnreadCount: 2,
      alreadyClearedInSession: true,
    }),
    false
  );
});

test('ONLINE_FRESHNESS_MS matches 35s heartbeat without false offline flapping', () => {
  assert.equal(ONLINE_FRESHNESS_MS, 75_000);
  const now = 1_750_000_000_000;
  const recentPeer = {
    isOnline: true,
    showOnlineStatus: true,
    lastSeen: { toDate: () => new Date(now - 40_000) } as never,
  };
  const expiredPeer = {
    isOnline: true,
    showOnlineStatus: true,
    lastSeen: { toDate: () => new Date(now - 76_000) } as never,
  };
  assert.equal(isUserActuallyOnline(recentPeer, now, false), true);
  assert.equal(isUserActuallyOnline(expiredPeer, now, false), false);
});

test('calling lifecycle helpers isolate FGS transitions and session init keys', () => {
  assert.equal(
    shouldRunAndroidCallFgs({
      isNativeAndroid: true,
      micPermissionReady: true,
      callAudioActive: true,
      stage: 'connected',
    }),
    true
  );
  assert.equal(
    shouldRunAndroidCallFgs({
      isNativeAndroid: false,
      micPermissionReady: true,
      callAudioActive: true,
      stage: 'connected',
    }),
    false
  );
  assert.equal(shouldInitCallSession(null, 'call_1:incoming:0'), true);
  assert.equal(shouldInitCallSession('call_1:incoming:0', 'call_1:incoming:0'), false);
  assert.equal(shouldInitCallSession('call_1:incoming:0', 'call_1:incoming:1'), true);
});

test('firestoreDiagnostics tracks active listeners, duplicate paths, repeated queries, and presence writes', () => {
  const prevFlag = process.env.VIBE_DEV_DIAGNOSTICS;
  process.env.VIBE_DEV_DIAGNOSTICS = '1';
  resetFirestoreDiagnostics();

  try {
    const l1 = trackListenerCreated('messages', 'conversations/c1/messages');
    const l2 = trackListenerCreated('messages', 'conversations/c1/messages');
    const l3 = trackListenerCreated('peer_presence', 'users/abcdefghijklmnopqrstuvwxyz');

    trackFirestoreRead('messages', 40, 'conversations/c1/messages');
    trackFirestoreRead('peer_presence', 1, 'users/abcdefghijklmnopqrstuvwxyz');
    trackFirestoreRead('peer_presence', 1, 'users/abcdefghijklmnopqrstuvwxyz');
    trackPresenceWrite('heartbeat');

    const snap = getFirestoreDiagnosticsSnapshot();
    assert.equal(snap.enabled, true);
    assert.equal(snap.activeListeners, 3);
    assert.equal(snap.listenersCreated, 3);
    assert.equal(snap.totalDocsRead, 42);
    assert.equal(snap.totalReadCalls, 3);
    assert.equal(snap.presenceWrites, 1);
    assert.equal(snap.presenceSnapshotUpdates, 2);
    assert.equal(snap.duplicateListenerPaths['conversations/c1/messages'], 2);
    assert.equal(snap.repeatedIdenticalQueries['users/abcdef…'], 2);

    trackListenerRemoved(l1);
    trackListenerRemoved(l2);
    trackListenerRemoved(l3);

    const after = getFirestoreDiagnosticsSnapshot();
    assert.equal(after.activeListeners, 0);
    assert.equal(after.listenersRemoved, 3);
    assert.deepEqual(after.duplicateListenerPaths, {});
  } finally {
    resetFirestoreDiagnostics();
    if (prevFlag === undefined) delete process.env.VIBE_DEV_DIAGNOSTICS;
    else process.env.VIBE_DEV_DIAGNOSTICS = prevFlag;
  }
});

test('source files preserve read-optimization and calling-lifecycle invariants', () => {
  const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

  const firebaseSrc = read('src/lib/firebase.ts');
  assert.ok(!firebaseSrc.includes('void testConnection()'), 'Must not run testConnection() on startup');
  assert.ok(!firebaseSrc.includes('persistentLocalCache'), 'Must not enable persistentLocalCache');

  const vibeCtxSrc = read('src/context/VibeContext.tsx');
  assert.ok(
    vibeCtxSrc.includes('PresenceNowProvider') && vibeCtxSrc.includes('PresenceNowContext'),
    'Must isolate presence ticks in PresenceNowProvider'
  );
  assert.ok(vibeCtxSrc.includes('export function usePresenceNow()'), 'Must export usePresenceNow');
  const reconnectStart = vibeCtxSrc.indexOf('const handleReconnectSync =');
  const reconnectEnd = vibeCtxSrc.indexOf('const markOnline =', reconnectStart);
  assert.ok(reconnectStart !== -1 && reconnectEnd > reconnectStart, 'Expected handleReconnectSync in VibeContext');
  const reconnectBody = vibeCtxSrc.slice(reconnectStart, reconnectEnd);
  assert.ok(!reconnectBody.includes('lastAckedConvKeyRef.current = {}'), 'Reconnect sync must not clear delivery ack cache');
  assert.ok(reconnectBody.includes('shouldScheduleDeliveryAck'), 'Reconnect sync must gate delivery acks');
  assert.ok(vibeCtxSrc.includes('diffSubscriptionKeys'), 'Must incrementally diff conversation & peer subscriptions');
  assert.ok(vibeCtxSrc.includes('35_000'), 'Presence heartbeat must be 35_000ms');
  assert.ok(vibeCtxSrc.includes('15_000'), 'markOnline must have 15s cooldown');
  assert.ok(vibeCtxSrc.includes('ensureMemoriesLoaded') && vibeCtxSrc.includes('ensureStarredLoaded') && vibeCtxSrc.includes('ensureReferralsLoaded'));
  assert.ok(vibeCtxSrc.includes('limit(40)'), 'Statuses subscription must be bounded');

  const chatWinSrc = read('src/components/chat/ChatWindow.tsx');
  assert.ok(chatWinSrc.includes('ChatHeaderAvatar') && chatWinSrc.includes('ChatHeaderSubline'));
  assert.ok(chatWinSrc.includes('shouldMarkConversationReadOnOpen'));
  assert.ok(chatWinSrc.includes('knownMemberIds'));
  assert.ok(chatWinSrc.includes('limit(50)'), 'Group members listener must be bounded');

  const callOverlaySrc = read('src/components/calls/CallOverlay.tsx');
  assert.ok(callOverlaySrc.includes('hasCachedProfile'), 'useLivePeerPhoto must check hasOwnProperty to avoid repeated missing-avatar reads');
  assert.ok(callOverlaySrc.includes('configRef') && callOverlaySrc.includes('onEndedRef'));

  const friendsSrc = read('src/components/friends/FriendsView.tsx');
  assert.ok(friendsSrc.includes('ensureReferralsLoaded') && !friendsSrc.includes('getDoc('));

  const lightboxSrc = read('src/components/memories/MemoryDetailLightbox.tsx');
  assert.ok(lightboxSrc.includes('limit(50)'), 'Memory comments listener must be bounded');

  const statusModalsSrc = read('src/components/status/StatusModals.tsx');
  assert.ok(statusModalsSrc.includes('ensureProfilesLoaded') && !statusModalsSrc.includes('fetchUserProfilesBatch'));

  const webrtcSrc = read('src/lib/webrtc.ts');
  assert.ok(webrtcSrc.includes('limit(100)'), 'WebRTC candidate listeners/cleanups must be bounded');

  const vibeServiceSrc = read('src/lib/vibeService.ts');
  assert.ok(vibeServiceSrc.includes('confirmedMemberIdsCache') && vibeServiceSrc.includes('knownMemberIds'));
});

console.log(`\nAll ${passed} read-optimization & lifecycle tests passed!`);
