import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging, MulticastMessage } from 'firebase-admin/messaging';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';

const DATABASE_ID = 'ai-studio-b076d984-df4b-4677-aafa-529e1d2be6a4';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore(DATABASE_ID);
const messaging = getMessaging();

interface ResolvedToken {
  uid: string;
  deviceId: string | null; // null indicates legacy private/settings.fcmToken fallback
  token: string;
}

const INVALID_TOKEN_ERRORS = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function str(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function formatMessagePreview(msg: Record<string, unknown>, showPreview: boolean): string {
  if (!showPreview) {
    return 'Sent you a message';
  }
  const type = str(msg.type);
  if (type === 'image') return 'Sent a photo';
  if (type === 'video') return 'Sent a video';
  if (type === 'voice') return 'Sent a voice message';
  if (type === 'file') {
    const name = str(msg.mediaName);
    return name ? `Sent a file: ${name.slice(0, 60)}` : 'Sent a file';
  }
  if (type === 'love') return 'Sent a Heart Note';
  const rawText = str(msg.text);
  if (!rawText) return 'Sent a message';
  return rawText.length > 140 ? `${rawText.slice(0, 137)}...` : rawText;
}

async function resolveRecipientTokens(
  recipientUid: string,
  senderId: string,
  conversationId?: string
): Promise<{ tokens: ResolvedToken[]; showPreview: boolean }> {
  if (!recipientUid || recipientUid === senderId) {
    return { tokens: [], showPreview: true };
  }

  const [blockSnap, reverseBlockSnap, settingsSnap, devicesSnap, memberSnap] = await Promise.all([
    senderId
      ? db.doc(`users/${recipientUid}/blocked/${senderId}`).get()
      : Promise.resolve(null),
    senderId
      ? db.doc(`users/${senderId}/blocked/${recipientUid}`).get()
      : Promise.resolve(null),
    db.doc(`users/${recipientUid}/private/settings`).get(),
    db.collection(`users/${recipientUid}/devices`).limit(20).get(),
    conversationId
      ? db.doc(`conversations/${conversationId}/members/${recipientUid}`).get()
      : Promise.resolve(null),
  ]);

  if (blockSnap?.exists || reverseBlockSnap?.exists) {
    return { tokens: [], showPreview: false };
  }

  if (memberSnap?.exists && memberSnap.data()?.muted === true) {
    return { tokens: [], showPreview: false };
  }

  const settingsData = settingsSnap.data() || {};
  if (settingsData.notificationsEnabled === false) {
    return { tokens: [], showPreview: false };
  }

  const showPreview = settingsData.showMessagePreview !== false;
  const seenTokens = new Set<string>();
  const resolved: ResolvedToken[] = [];

  for (const deviceDoc of devicesSnap.docs) {
    const token = str(deviceDoc.data()?.token);
    if (token && !seenTokens.has(token)) {
      seenTokens.add(token);
      resolved.push({ uid: recipientUid, deviceId: deviceDoc.id, token });
    }
  }

  const legacyToken = str(settingsData.fcmToken);
  if (legacyToken && !seenTokens.has(legacyToken)) {
    seenTokens.add(legacyToken);
    resolved.push({ uid: recipientUid, deviceId: null, token: legacyToken });
  }

  return { tokens: resolved, showPreview };
}

async function sendAndPrune(
  targets: ResolvedToken[],
  data: Record<string, string>,
  options: { ttlSeconds?: number; url?: string } = {}
): Promise<void> {
  if (targets.length === 0) return;

  const ttlSeconds = options.ttlSeconds ?? 604800;
  const url = options.url || (data.conversationId ? `/?chat=${encodeURIComponent(data.conversationId)}` : '/');

  // Chunk in groups of 500 (FCM sendEachForMulticast max batch size)
  for (let i = 0; i < targets.length; i += 500) {
    const batch = targets.slice(i, i + 500);
    // Data-only high-priority payload so Android always invokes VibeFirebaseMessagingService.onMessageReceived
    // even when backgrounded or force-closed (allowing device-level State 2 deliveredTo confirmation + custom channel UI),
    // and Web Push goes through firebase-messaging-sw.js for focused-window deduplication.
    const message: MulticastMessage = {
      tokens: batch.map((t) => t.token),
      data: {
        ...data,
        url,
      },
      android: {
        priority: 'high',
        ttl: ttlSeconds * 1000,
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: String(ttlSeconds),
        },
      },
    };

    const response = await messaging.sendEachForMulticast(message);
    if (response.failureCount === 0) continue;

    const cleanupWrites: Promise<unknown>[] = [];
    response.responses.forEach((res, idx) => {
      if (res.success || !res.error) return;
      if (!INVALID_TOKEN_ERRORS.has(res.error.code)) return;
      const bad = batch[idx];
      if (!bad) return;
      if (bad.deviceId) {
        cleanupWrites.push(
          db.doc(`users/${bad.uid}/devices/${bad.deviceId}`).delete().catch(() => undefined)
        );
      } else {
        cleanupWrites.push(
          db
            .doc(`users/${bad.uid}/private/settings`)
            .update({ fcmToken: '', updatedAt: FieldValue.serverTimestamp() })
            .catch(() => undefined)
        );
      }
    });
    if (cleanupWrites.length > 0) {
      await Promise.all(cleanupWrites);
    }
  }
}

async function dispatchMessagePush(
  conversationId: string,
  messageId: string,
  msg: Record<string, unknown>
): Promise<void> {
  if (str(msg.status) !== 'sent' || msg.deleted === true) {
    return;
  }

  const senderId = str(msg.senderId);
  if (!senderId || str(msg.type) === 'system') {
    return;
  }

  const convSnap = await db.doc(`conversations/${conversationId}`).get();
  if (!convSnap.exists) return;

  const conv = convSnap.data() || {};
  if (str(conv.type) === 'self') return;

  const memberIds = Array.isArray(conv.memberIds)
    ? conv.memberIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  const recipientIds = memberIds.filter((uid) => uid !== senderId);
  if (recipientIds.length === 0) return;

  const senderName = str(msg.senderName) || 'VIBE';
  const groupName = str(conv.type) === 'group' ? str(conv.name) : '';
  const title = groupName ? `${senderName} in ${groupName}` : senderName;

  const perRecipient = await Promise.all(
    recipientIds.map((uid) => resolveRecipientTokens(uid, senderId, conversationId))
  );

  const previewTokens: ResolvedToken[] = [];
  const redactedTokens: ResolvedToken[] = [];

  for (const res of perRecipient) {
    if (res.tokens.length === 0) continue;
    if (res.showPreview) {
      previewTokens.push(...res.tokens);
    } else {
      redactedTokens.push(...res.tokens);
    }
  }

  // Note: Cloud Functions NEVER mutates deliveredTo or readBy.
  // State 2 ('delivered') is recorded strictly by the recipient's own VIBE client/service.
  const baseData = {
    type: 'message',
    conversationId,
    messageId,
    senderId,
    tag: `msg_${conversationId}`,
  };

  await Promise.all([
    sendAndPrune(previewTokens, {
      ...baseData,
      title,
      body: formatMessagePreview(msg, true),
    }),
    sendAndPrune(redactedTokens, {
      ...baseData,
      title: groupName || senderName,
      body: formatMessagePreview(msg, false),
    }),
  ]);
}

export const onMessageCreated = onDocumentCreated(
  {
    document: 'conversations/{conversationId}/messages/{messageId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    await dispatchMessagePush(
      event.params.conversationId,
      event.params.messageId,
      snap.data() as Record<string, unknown>
    );
  }
);

export const onScheduledMessageDispatched = onDocumentUpdated(
  {
    document: 'conversations/{conversationId}/messages/{messageId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const before = event.data?.before.data() as Record<string, unknown> | undefined;
    const after = event.data?.after.data() as Record<string, unknown> | undefined;
    if (!before || !after) return;
    if (str(before.status) !== 'scheduled' || str(after.status) !== 'sent') {
      return;
    }
    await dispatchMessagePush(event.params.conversationId, event.params.messageId, after);
  }
);

export const onCallCreated = onDocumentCreated(
  {
    document: 'calls/{callId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const call = snap.data() as Record<string, unknown>;
    if (str(call.status) !== 'ringing') return;

    const callerId = str(call.callerId);
    const calleeId = str(call.calleeId);
    const conversationId = str(call.conversationId);
    if (!callerId || !calleeId || callerId === calleeId) return;

    const { tokens } = await resolveRecipientTokens(calleeId, callerId, conversationId || undefined);
    if (tokens.length === 0) return;

    const callerName = str(call.callerName) || 'VIBE Caller';
    const callerPhotoUrl = str(call.callerPhotoURL);

    await sendAndPrune(
      tokens,
      {
        type: 'call',
        callId: event.params.callId,
        conversationId,
        senderId: callerId,
        callerName,
        callerPhotoUrl,
        createdAtMs: String(Date.now()),
        title: callerName,
        body: 'Incoming voice call',
        tag: `call_${event.params.callId}`,
      },
      { ttlSeconds: 75 }
    );
  }
);

export const onCallUpdated = onDocumentUpdated(
  {
    document: 'calls/{callId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const before = event.data?.before.data() as Record<string, unknown> | undefined;
    const after = event.data?.after.data() as Record<string, unknown> | undefined;
    if (!before || !after) return;
    if (str(before.status) !== 'ringing' || str(after.status) === 'ringing') {
      return;
    }

    const calleeId = str(after.calleeId);
    const callerId = str(after.callerId);
    if (!calleeId) return;

    const { tokens } = await resolveRecipientTokens(calleeId, callerId);
    await sendAndPrune(
      tokens,
      {
        type: 'call_ended',
        callId: event.params.callId,
        conversationId: str(after.conversationId),
        senderId: callerId,
      },
      { ttlSeconds: 60 }
    );
  }
);

export const onFriendRequestCreated = onDocumentCreated(
  {
    document: 'friendRequests/{requestId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const req = snap.data() as Record<string, unknown>;
    if (str(req.status) !== 'pending') return;

    const fromUid = str(req.fromUid);
    const toUid = str(req.toUid);
    if (!fromUid || !toUid || fromUid === toUid) return;

    const { tokens } = await resolveRecipientTokens(toUid, fromUid);
    if (tokens.length === 0) return;

    const senderLabel = str(req.fromDisplayName) || str(req.fromUsername) || 'Someone';
    await sendAndPrune(
      tokens,
      {
        type: 'friend_request',
        senderId: fromUid,
        title: senderLabel,
        body: 'Sent you a friend request on VIBE',
        tag: `req_${event.params.requestId}`,
      },
      { url: '/' }
    );
  }
);
