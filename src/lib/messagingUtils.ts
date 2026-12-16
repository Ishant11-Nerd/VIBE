import { formatMessageTime, toDateSafe } from './dateUtils';
import { Conversation, ConversationMember, Message } from '../types/vibe';

export type MessageDeliveryState = 'sending' | 'sent' | 'delivered' | 'read';

export function parseDirectPeerUid(convId: string, myUid?: string | null): string {
  if (!convId || !convId.startsWith('dm_') || !myUid) return '';
  const rest = convId.slice(3);
  if (rest.startsWith(`${myUid}_`)) {
    return rest.slice(myUid.length + 1);
  }
  if (rest.endsWith(`_${myUid}`)) {
    return rest.slice(0, rest.length - myUid.length - 1);
  }
  const parts = rest.split('_').filter(Boolean);
  if (parts.length === 2) {
    return parts[0] === myUid ? parts[1] : parts[1] === myUid ? parts[0] : '';
  }
  return '';
}

export function getDirectPeerUid(
  conv: Pick<Conversation, 'id' | 'type' | 'memberIds'>,
  myUid?: string | null
): string {
  if (conv.type !== 'direct') return '';
  return (
    conv.memberIds.find((id) => id !== myUid) ||
    parseDirectPeerUid(conv.id, myUid) ||
    ''
  );
}

/**
 * Computes strict backend-backed delivery state for an outgoing message:
 * - 'sending': local optimistic commit still in flight
 * - 'sent': accepted by Firestore, no peer device acknowledgement yet (State 1)
 * - 'delivered': acknowledged as delivered by >=1 non-sender device (State 2)
 * - 'read': acknowledged as read by >=1 non-sender device (State 3)
 * Never inferred from recipient online presence or push dispatch.
 */
export function getMessageDeliveryState(
  message: Pick<Message, '_optimistic' | 'senderId' | 'deliveredTo' | 'readBy' | 'type' | 'status'>,
  conversation: Pick<Conversation, 'type' | 'memberIds'>,
  myUid?: string | null
): MessageDeliveryState {
  if (message._optimistic) return 'sending';
  if (conversation.type === 'self' || message.type === 'system' || message.status !== 'sent') {
    return 'sent';
  }
  const senderId = message.senderId || myUid || '';
  const readByPeers = (message.readBy || []).filter((id) => id && id !== senderId);
  if (readByPeers.length > 0) {
    return 'read';
  }
  const deliveredToPeers = (message.deliveredTo || []).filter((id) => id && id !== senderId);
  if (deliveredToPeers.length > 0) {
    return 'delivered';
  }
  return 'sent';
}

export function getReceiptTimestampText(
  map: Message['deliveredAt'] | Message['readAt'] | undefined,
  senderId: string
): string {
  if (!map || typeof map !== 'object') return '';
  let latestMs = 0;
  let latestDate: Date | null = null;
  for (const [uid, ts] of Object.entries(map)) {
    if (!uid || uid === senderId || !ts) continue;
    const d = toDateSafe(ts);
    if (d && d.getTime() > latestMs) {
      latestMs = d.getTime();
      latestDate = d;
    }
  }
  return latestDate ? formatMessageTime(latestDate) : '';
}

export function buildDeliveryStatusLabel(
  state: MessageDeliveryState,
  message: Pick<Message, 'senderId' | 'deliveredAt' | 'readAt'>
): string {
  const senderId = message.senderId || '';
  if (state === 'sending') return 'Sending message';
  if (state === 'sent') return 'Sent to server';
  if (state === 'delivered') {
    const at = getReceiptTimestampText(message.deliveredAt, senderId);
    return at ? `Delivered at ${at}` : 'Delivered to device';
  }
  const at = getReceiptTimestampText(message.readAt, senderId);
  return at ? `Read at ${at}` : 'Read';
}

export function computeTotalUnreadCount(
  conversations: Pick<Conversation, 'id' | 'type' | 'memberIds'>[],
  memberStates: Record<string, Pick<ConversationMember, 'archived' | 'unreadCount'> | undefined>,
  myUid?: string | null,
  blockedIds: string[] = []
): number {
  let total = 0;
  for (const conv of conversations) {
    const meta = memberStates[conv.id];
    if (!meta || meta.archived) continue;
    if (conv.type === 'direct') {
      const peerUid = getDirectPeerUid(conv, myUid);
      if (peerUid && blockedIds.includes(peerUid)) continue;
    }
    const count = typeof meta.unreadCount === 'number' && Number.isFinite(meta.unreadCount)
      ? Math.max(0, Math.floor(meta.unreadCount))
      : 0;
    total += count;
  }
  return total;
}

export function shouldTriggerConversationAlert(params: {
  conv: Pick<Conversation, 'id' | 'type' | 'memberIds' | 'lastMessageSenderId'>;
  msgMs: number;
  prevMs: number | undefined;
  myUid: string;
  isMuted: boolean;
  notificationsEnabled: boolean;
  blockedIds: string[];
  isViewingThisChat: boolean;
  lastNotifiedKey?: string;
}): {
  shouldAlertSound: boolean;
  shouldShowNotification: boolean;
  shouldAckDelivery: boolean;
  dedupeKey: string;
} {
  const {
    conv,
    msgMs,
    prevMs,
    myUid,
    isMuted,
    notificationsEnabled,
    blockedIds,
    isViewingThisChat,
    lastNotifiedKey,
  } = params;

  const senderId = conv.lastMessageSenderId || '';
  const peerUid = conv.type === 'direct' ? getDirectPeerUid(conv, myUid) : '';
  const isBlocked =
    (senderId && blockedIds.includes(senderId)) ||
    (peerUid && blockedIds.includes(peerUid));

  const dedupeKey = `${conv.id}_${msgMs}_${senderId}`;

  // Ignore pending local writes (msgMs === 0), own messages, and blocked contacts
  if (msgMs <= 0 || !senderId || senderId === myUid || isBlocked) {
    return {
      shouldAlertSound: false,
      shouldShowNotification: false,
      shouldAckDelivery: false,
      dedupeKey,
    };
  }

  const isFreshUpdate = prevMs !== undefined && msgMs > prevMs;
  const notYetNotified = lastNotifiedKey !== dedupeKey;

  return {
    shouldAckDelivery: true,
    shouldAlertSound: isFreshUpdate && !isMuted && notificationsEnabled && notYetNotified,
    shouldShowNotification:
      isFreshUpdate && !isMuted && notificationsEnabled && !isViewingThisChat && notYetNotified,
    dedupeKey,
  };
}

export interface PendingReceiptTarget {
  id: string;
  needsDelivered: boolean;
  needsRead: boolean;
}

export function collectPendingReceiptTargets(
  messages: Pick<Message, 'id' | 'senderId' | 'status' | 'deliveredTo' | 'readBy' | '_optimistic'>[],
  myUid: string,
  options: {
    allowReadReceipts: boolean;
    markRead: boolean;
    alreadyAckedDelivered?: Set<string>;
    alreadyAckedRead?: Set<string>;
  }
): PendingReceiptTarget[] {
  const result: PendingReceiptTarget[] = [];
  for (const m of messages) {
    if (m._optimistic || m.senderId === myUid || m.status !== 'sent') continue;
    const needsDelivered =
      !m.deliveredTo?.includes(myUid) && !options.alreadyAckedDelivered?.has(m.id);
    const needsRead =
      options.markRead &&
      options.allowReadReceipts &&
      !m.readBy?.includes(myUid) &&
      !options.alreadyAckedRead?.has(m.id);
    if (needsDelivered || needsRead) {
      result.push({ id: m.id, needsDelivered, needsRead });
    }
  }
  return result;
}
