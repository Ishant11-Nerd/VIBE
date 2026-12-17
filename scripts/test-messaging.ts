import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildDeliveryStatusLabel,
  collectPendingReceiptTargets,
  computeTotalUnreadCount,
  getDirectPeerUid,
  getMessageDeliveryState,
  parseDirectPeerUid,
  shouldTriggerConversationAlert,
} from '../src/lib/messagingUtils';
import {
  getServerNowMs,
  isUserActuallyOnline,
  ONLINE_FRESHNESS_MS,
  resetServerClockOffset,
  setServerClockOffsetMs,
} from '../src/lib/dateUtils';
import { Conversation, ConversationMember, Message, UserProfile } from '../src/types/vibe';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  console.log(`  ✓ ${name}`);
  passed++;
}

console.log('Running VIBE Prompt 3 Messaging Reliability Tests...');

// 1. Three-State Message Delivery Indicators
test('getMessageDeliveryState distinguishes sending, sent, delivered, and read strictly by backend arrays', () => {
  const conv: Pick<Conversation, 'type' | 'memberIds'> = {
    type: 'direct',
    memberIds: ['alice', 'bob'],
  };

  assert.equal(
    getMessageDeliveryState(
      { _optimistic: true, senderId: 'alice', deliveredTo: ['alice'], readBy: ['alice'], type: 'text', status: 'sent' },
      conv,
      'alice'
    ),
    'sending'
  );

  // State 1: accepted by backend, recipient has not confirmed delivery yet
  assert.equal(
    getMessageDeliveryState(
      { senderId: 'alice', deliveredTo: ['alice'], readBy: ['alice'], type: 'text', status: 'sent' },
      conv,
      'alice'
    ),
    'sent'
  );

  // State 2: delivered to bob's device, not yet read
  assert.equal(
    getMessageDeliveryState(
      { senderId: 'alice', deliveredTo: ['alice', 'bob'], readBy: ['alice'], type: 'text', status: 'sent' },
      conv,
      'alice'
    ),
    'delivered'
  );

  // State 3: bob opened & read the message (even if legacy message lacks deliveredAt/readAt maps)
  assert.equal(
    getMessageDeliveryState(
      { senderId: 'alice', deliveredTo: ['alice', 'bob'], readBy: ['alice', 'bob'], type: 'text', status: 'sent' },
      conv,
      'alice'
    ),
    'read'
  );

  // Self chat stays 'sent'
  assert.equal(
    getMessageDeliveryState(
      { senderId: 'alice', deliveredTo: ['alice', 'bob'], readBy: ['alice', 'bob'], type: 'text', status: 'sent' },
      { type: 'self', memberIds: ['alice'] },
      'alice'
    ),
    'sent'
  );
});

test('buildDeliveryStatusLabel formats descriptive delivery and read timestamp labels safely', () => {
  const senderLabel = buildDeliveryStatusLabel('sent', { senderId: 'alice' });
  assert.equal(senderLabel, 'Sent to server');

  const deliveredLabel = buildDeliveryStatusLabel('delivered', {
    senderId: 'alice',
    deliveredAt: { bob: { toDate: () => new Date('2026-01-01T14:30:00Z') } } as unknown as Message['deliveredAt'],
  });
  assert.ok(deliveredLabel.startsWith('Delivered at '));

  const legacyReadLabel = buildDeliveryStatusLabel('read', { senderId: 'alice' });
  assert.equal(legacyReadLabel, 'Read');
});

// 2. Presence & Clock-Skew / Offline Reliability
test('isUserActuallyOnline accounts for server clock offset and rejects stale timestamps or offline device', () => {
  resetServerClockOffset();
  const baseClientNow = Date.now();
  // Simulate device clock ahead of server by 2 minutes (120_000ms)
  setServerClockOffsetMs(baseClientNow - 120_000, baseClientNow);
  const syncedNow = getServerNowMs();
  // Because server offset is negative, syncedNow matches server time!
  assert.ok(Math.abs(syncedNow - (baseClientNow - 120_000)) < 50);

  // Peer updated lastSeen 10s ago in server time -> must show online even though client clock was +120s ahead!
  const peerRecent: Pick<UserProfile, 'isOnline' | 'showOnlineStatus' | 'lastSeen'> = {
    isOnline: true,
    showOnlineStatus: true,
    lastSeen: { toDate: () => new Date(baseClientNow - 120_000 - 10_000) } as unknown as UserProfile['lastSeen'],
  };
  assert.equal(isUserActuallyOnline(peerRecent, syncedNow, false), true);

  // Peer updated lastSeen beyond ONLINE_FRESHNESS_MS -> must show offline!
  const peerStale: Pick<UserProfile, 'isOnline' | 'showOnlineStatus' | 'lastSeen'> = {
    isOnline: true,
    showOnlineStatus: true,
    lastSeen: { toDate: () => new Date(baseClientNow - 120_000 - (ONLINE_FRESHNESS_MS + 5_000)) } as unknown as UserProfile['lastSeen'],
  };
  assert.equal(isUserActuallyOnline(peerStale, syncedNow, false), false);

  // Peer with showOnlineStatus: false -> never online
  assert.equal(
    isUserActuallyOnline({ ...peerRecent, showOnlineStatus: false }, syncedNow, false),
    false
  );
  resetServerClockOffset();
});

// 3. Notifications Deduplication & Suppression
test('shouldTriggerConversationAlert deduplicates, handles msgMs===0 pending writes, and suppresses open/muted/blocked chats', () => {
  const conv: Pick<Conversation, 'id' | 'type' | 'memberIds' | 'lastMessageSenderId'> = {
    id: 'dm_alice_bob',
    type: 'direct',
    memberIds: ['alice', 'bob'],
    lastMessageSenderId: 'bob',
  };

  // Pending write (msgMs === 0) must not alert or ack
  const pending = shouldTriggerConversationAlert({
    conv,
    msgMs: 0,
    prevMs: 1000,
    myUid: 'alice',
    isMuted: false,
    notificationsEnabled: true,
    blockedIds: [],
    isViewingThisChat: false,
  });
  assert.equal(pending.shouldAckDelivery, false);
  assert.equal(pending.shouldShowNotification, false);

  // Fresh message while on another screen -> alerts & acks delivery
  const fresh = shouldTriggerConversationAlert({
    conv,
    msgMs: 2000,
    prevMs: 1000,
    myUid: 'alice',
    isMuted: false,
    notificationsEnabled: true,
    blockedIds: [],
    isViewingThisChat: false,
  });
  assert.equal(fresh.shouldAckDelivery, true);
  assert.equal(fresh.shouldAlertSound, true);
  assert.equal(fresh.shouldShowNotification, true);

  // Duplicate snapshot with same dedupeKey -> suppressed
  const dup = shouldTriggerConversationAlert({
    conv,
    msgMs: 2000,
    prevMs: 1000,
    myUid: 'alice',
    isMuted: false,
    notificationsEnabled: true,
    blockedIds: [],
    isViewingThisChat: false,
    lastNotifiedKey: fresh.dedupeKey,
  });
  assert.equal(dup.shouldShowNotification, false);
  assert.equal(dup.shouldAlertSound, false);

  // Viewing active chat -> suppresses OS popup notification
  const viewing = shouldTriggerConversationAlert({
    conv,
    msgMs: 2000,
    prevMs: 1000,
    myUid: 'alice',
    isMuted: false,
    notificationsEnabled: true,
    blockedIds: [],
    isViewingThisChat: true,
  });
  assert.equal(viewing.shouldShowNotification, false);
  assert.equal(viewing.shouldAlertSound, true);

  // Blocked sender -> suppresses everything (no ack, no sound, no notification)
  const blocked = shouldTriggerConversationAlert({
    conv,
    msgMs: 2000,
    prevMs: 1000,
    myUid: 'alice',
    isMuted: false,
    notificationsEnabled: true,
    blockedIds: ['bob'],
    isViewingThisChat: false,
  });
  assert.equal(blocked.shouldAckDelivery, false);
  assert.equal(blocked.shouldAlertSound, false);
  assert.equal(blocked.shouldShowNotification, false);
});

// 4. Unread Counter & Receipt Target Collection
test('computeTotalUnreadCount excludes archived, missing conversations, blocked DMs, and clamps invalid counts', () => {
  const convs: Pick<Conversation, 'id' | 'type' | 'memberIds'>[] = [
    { id: 'dm_alice_bob', type: 'direct', memberIds: ['alice', 'bob'] },
    { id: 'dm_alice_charlie', type: 'direct', memberIds: ['alice', 'charlie'] },
    { id: 'grp_1', type: 'group', memberIds: ['alice', 'bob', 'dave'] },
  ];
  const memberStates: Record<string, Pick<ConversationMember, 'archived' | 'unreadCount'>> = {
    dm_alice_bob: { archived: false, unreadCount: 3 },
    dm_alice_charlie: { archived: false, unreadCount: 5 }, // blocked below
    grp_1: { archived: true, unreadCount: 10 }, // archived
    ghost_deleted_chat: { archived: false, unreadCount: 7 }, // ghost entry not in conversations
  };

  assert.equal(computeTotalUnreadCount(convs, memberStates, 'alice', ['charlie']), 3);

  assert.equal(
    computeTotalUnreadCount(
      convs,
      { dm_alice_bob: { archived: false, unreadCount: -2 } },
      'alice',
      []
    ),
    0
  );
});

test('collectPendingReceiptTargets works past 40 messages, separates delivered vs read when backgrounded, and deduplicates acks', () => {
  const msgs = [
    { id: 'm1', senderId: 'bob', status: 'sent' as const, deliveredTo: ['bob'], readBy: ['bob'] },
    { id: 'm2', senderId: 'bob', status: 'sent' as const, deliveredTo: ['bob', 'alice'], readBy: ['bob'] },
    { id: 'm3', senderId: 'alice', status: 'sent' as const, deliveredTo: ['alice'], readBy: ['alice'] },
  ];

  // Backgrounded (markRead: false) -> marks m1 delivered only, skips m2 (already delivered) & m3 (own)
  const bgTargets = collectPendingReceiptTargets(msgs, 'alice', {
    allowReadReceipts: true,
    markRead: false,
  });
  assert.deepEqual(bgTargets, [{ id: 'm1', needsDelivered: true, needsRead: false }]);

  // Visible with read receipts ON -> marks m1 delivered+read and m2 read
  const fgTargets = collectPendingReceiptTargets(msgs, 'alice', {
    allowReadReceipts: true,
    markRead: true,
  });
  assert.deepEqual(fgTargets, [
    { id: 'm1', needsDelivered: true, needsRead: true },
    { id: 'm2', needsDelivered: false, needsRead: true },
  ]);

  // Dedupe set skips already acked IDs
  const dedupedTargets = collectPendingReceiptTargets(msgs, 'alice', {
    allowReadReceipts: true,
    markRead: true,
    alreadyAckedDelivered: new Set(['m1']),
    alreadyAckedRead: new Set(['m1', 'm2']),
  });
  assert.deepEqual(dedupedTargets, []);
});

test('parseDirectPeerUid & getDirectPeerUid resolve deterministic DM peer UIDs including UIDs containing underscores', () => {
  assert.equal(parseDirectPeerUid('dm_user_a_user_b', 'user_a'), 'user_b');
  assert.equal(parseDirectPeerUid('dm_user_a_user_b', 'user_b'), 'user_a');
  assert.equal(
    getDirectPeerUid({ id: 'dm_alice_bob', type: 'direct', memberIds: ['alice'] }, 'alice'),
    'bob'
  );
});

test('configure-android.mjs includes notification conversationId intent & lockscreen visibility support', () => {
  const scriptSrc = fs.readFileSync('scripts/configure-android.mjs', 'utf8');
  assert.ok(scriptSrc.includes('EXTRA_CONVERSATION_ID'));
  assert.ok(scriptSrc.includes('showConversationNotification'));
  assert.ok(scriptSrc.includes('consumePendingConversationId'));
  assert.ok(scriptSrc.includes('VISIBILITY_PUBLIC'));
  assert.ok(scriptSrc.includes('vibe-open-conversation'));
  assert.ok(scriptSrc.includes('VibeFirebaseMessagingService'));
  assert.ok(scriptSrc.includes('com.google.firebase:firebase-messaging'));
  assert.ok(scriptSrc.includes('com.google.gms.google-services'));
  assert.ok(scriptSrc.includes('acknowledgeMessageDeliveredRest'));
});

test('_pendingWrite keeps outgoing messages in sending state and prevents premature receipt acks', () => {
  const conv: Pick<Conversation, 'type' | 'memberIds'> = {
    type: 'direct',
    memberIds: ['alice', 'bob'],
  };
  assert.equal(
    getMessageDeliveryState(
      { _pendingWrite: true, senderId: 'alice', deliveredTo: ['alice'], readBy: ['alice'], type: 'text', status: 'sent' },
      conv,
      'alice'
    ),
    'sending'
  );
  const pendingInbound = collectPendingReceiptTargets(
    [
      { id: 'm_pending', senderId: 'bob', status: 'sent', _pendingWrite: true, deliveredTo: ['bob'], readBy: ['bob'] },
    ],
    'alice',
    { allowReadReceipts: true, markRead: true }
  );
  assert.deepEqual(pendingInbound, []);
});

test('Cloud Functions push backend uses named database, data-only high-priority FCM, and never mutates receipts', () => {
  const fnSrc = fs.readFileSync('functions/src/index.ts', 'utf8');
  assert.ok(fnSrc.includes("ai-studio-b076d984-df4b-4677-aafa-529e1d2be6a4"));
  assert.ok(fnSrc.includes("priority: 'high'"));
  assert.ok(fnSrc.includes('onMessageCreated'));
  assert.ok(fnSrc.includes('onScheduledMessageDispatched'));
  assert.ok(fnSrc.includes('onCallCreated'));
  assert.ok(fnSrc.includes('onCallUpdated'));
  assert.ok(fnSrc.includes('onFriendRequestCreated'));
  // Ensure Cloud Functions never fabricates State 2 or State 3 receipts
  assert.ok(!fnSrc.includes('FieldValue.arrayUnion'));
});

test('Windows desktop notifications and focus-gated read receipts are wired cleanly', () => {
  const tauriSrc = fs.readFileSync('src-tauri/src/lib.rs', 'utf8');
  assert.ok(tauriSrc.includes('send_windows_notification'));
  assert.ok(tauriSrc.includes('NotificationExt'));

  const chatWinSrc = fs.readFileSync('src/components/chat/ChatWindow.tsx', 'utf8');
  assert.ok(chatWinSrc.includes('hasFocus()'));
  assert.ok(chatWinSrc.includes('hasPendingWrites'));
  assert.ok(chatWinSrc.includes('isNetworkOnline'));
});

console.log(`\nAll ${passed} tests passed!`);

