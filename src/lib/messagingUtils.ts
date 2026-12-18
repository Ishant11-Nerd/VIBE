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
  message: Pick<
    Message,
    '_optimistic' | '_pendingWrite' | 'senderId' | 'deliveredTo' | 'readBy' | 'type' | 'status'
  >,
  conversation: Pick<Conversation, 'type' | 'memberIds'>,
  myUid?: string | null
): MessageDeliveryState {
  if (message._optimistic || message._pendingWrite) return 'sending';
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
  messages: Pick<
    Message,
    'id' | 'senderId' | 'status' | 'deliveredTo' | 'readBy' | '_optimistic' | '_pendingWrite'
  >[],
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
    if (m._optimistic || m._pendingWrite || m.senderId === myUid || m.status !== 'sent') continue;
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

export function formatReplyPreviewText(
  rawText?: string | null,
  fallbackType?: string | null,
  maxLength = 200
): string {
  const normalized = (rawText || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (normalized) {
    return normalized.slice(0, Math.max(1, maxLength)).trimEnd();
  }

  switch (fallbackType) {
    case 'image':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'voice':
      return 'Voice message';
    case 'file':
      return 'Attachment';
    case 'love':
      return 'A little love';
    case 'system':
      return 'Chat update';
    default:
      return (fallbackType || '').slice(0, Math.max(1, maxLength));
  }
}

export function buildBlockedUserPayload(
  myUid: string,
  targetUid: string,
  createdAt: unknown
): { blockerId: string; blockedId: string; createdAt: unknown } {
  const cleanMyUid = (myUid || '').trim();
  const cleanTargetUid = (targetUid || '').trim();
  if (!cleanMyUid || !cleanTargetUid) {
    throw new Error('Invalid user specified for blocking.');
  }
  if (cleanMyUid === cleanTargetUid) {
    throw new Error('You cannot block yourself.');
  }
  return {
    blockerId: cleanMyUid,
    blockedId: cleanTargetUid,
    createdAt,
  };
}

export type ConversationListFilter = 'all' | 'pinned' | 'groups' | 'archived';

export function getArchivedSummary(
  conversations: Pick<Conversation, 'id' | 'type' | 'memberIds'>[],
  memberStates: Record<string, Pick<ConversationMember, 'archived' | 'unreadCount'> | undefined>,
  myUid?: string | null,
  blockedIds: string[] = []
): { archivedCount: number; archivedUnreadCount: number } {
  let archivedCount = 0;
  let archivedUnreadCount = 0;
  for (const conv of conversations) {
    const meta = memberStates[conv.id];
    if (!meta?.archived) continue;
    archivedCount += 1;
    if (conv.type === 'direct') {
      const peerUid = getDirectPeerUid(conv, myUid);
      if (peerUid && blockedIds.includes(peerUid)) continue;
    }
    const unread =
      typeof meta.unreadCount === 'number' && Number.isFinite(meta.unreadCount)
        ? Math.max(0, Math.floor(meta.unreadCount))
        : 0;
    archivedUnreadCount += unread;
  }
  return { archivedCount, archivedUnreadCount };
}

export function filterAndSortConversations<T extends Pick<Conversation, 'id' | 'type' | 'lastMessageText' | 'lastMessageAt'>>(
  params: {
    conversations: T[];
    memberStates: Record<string, Pick<ConversationMember, 'archived' | 'pinned'> | undefined>;
    filter: ConversationListFilter;
    search?: string;
    getTitle: (conv: T) => string;
  }
): T[] {
  const { conversations, memberStates, filter, search = '', getTitle } = params;
  const q = search.trim().toLowerCase();

  return conversations
    .filter((conv) => {
      const meta = memberStates[conv.id];
      const archived = !!meta?.archived;
      const pinned = !!meta?.pinned;

      if (filter === 'archived') {
        if (!archived) return false;
      } else {
        if (archived) return false;
        if (filter === 'pinned' && !pinned) return false;
        if (filter === 'groups' && conv.type !== 'group') return false;
      }

      if (q) {
        return (
          getTitle(conv).toLowerCase().includes(q) ||
          (conv.lastMessageText || '').toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      const aPin = memberStates[a.id]?.pinned ? 1 : 0;
      const bPin = memberStates[b.id]?.pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      const aTime = a.lastMessageAt?.toMillis?.() || 0;
      const bTime = b.lastMessageAt?.toMillis?.() || 0;
      return bTime - aTime;
    });
}

const ACK_STORAGE_PREFIX = 'vibe_acked_conv_keys_';
const MAX_PERSISTED_ACK_CONVS = 60;

export function loadPersistedAckKeys(uid: string): Record<string, string> {
  if (!uid || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${ACK_STORAGE_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === 'string' && typeof v === 'string' && k && v) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function savePersistedAckKey(uid: string, convId: string, dedupeKey: string): void {
  if (!uid || !convId || !dedupeKey || typeof localStorage === 'undefined') return;
  try {
    const existing = loadPersistedAckKeys(uid);
    // Delete & re-insert so recently updated conversations stay at the tail
    delete existing[convId];
    existing[convId] = dedupeKey;
    const entries = Object.entries(existing);
    const trimmed =
      entries.length > MAX_PERSISTED_ACK_CONVS
        ? Object.fromEntries(entries.slice(entries.length - MAX_PERSISTED_ACK_CONVS))
        : existing;
    localStorage.setItem(`${ACK_STORAGE_PREFIX}${uid}`, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearPersistedAckKeys(uid?: string | null): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${ACK_STORAGE_PREFIX}${uid}`);
  } catch {
    // Ignore storage errors
  }
}

export function shouldScheduleDeliveryAck(params: {
  msgMs: number;
  senderId?: string | null;
  myUid: string;
  isBlocked: boolean;
  isSelfChat: boolean;
  hasPendingWrites: boolean;
  isViewingThisChat: boolean;
  dedupeKey: string;
  lastAckedKey?: string;
  persistedAckKey?: string;
  isInFlight: boolean;
  memberUnreadCount?: number;
  memberLastReadMs?: number;
}): boolean {
  const {
    msgMs,
    senderId,
    myUid,
    isBlocked,
    isSelfChat,
    hasPendingWrites,
    isViewingThisChat,
    dedupeKey,
    lastAckedKey,
    persistedAckKey,
    isInFlight,
    memberUnreadCount,
    memberLastReadMs = 0,
  } = params;

  if (
    msgMs <= 0 ||
    !senderId ||
    senderId === myUid ||
    isBlocked ||
    isSelfChat ||
    hasPendingWrites ||
    isViewingThisChat ||
    isInFlight
  ) {
    return false;
  }

  if (lastAckedKey === dedupeKey || persistedAckKey === dedupeKey) {
    return false;
  }

  // If the member doc explicitly shows the user already read up to or past this message and unreadCount is 0,
  // historical delivery does not need to be re-scanned.
  if (typeof memberUnreadCount === 'number' && memberUnreadCount === 0 && memberLastReadMs >= msgMs) {
    return false;
  }

  return true;
}

export function diffSubscriptionKeys(
  prevKeys: Iterable<string>,
  nextKeys: Iterable<string>
): { toAdd: string[]; toRemove: string[] } {
  const prevSet = new Set<string>();
  for (const k of prevKeys) {
    if (k) prevSet.add(k);
  }
  const nextSet = new Set<string>();
  for (const k of nextKeys) {
    if (k) nextSet.add(k);
  }

  const toAdd: string[] = [];
  const toRemove: string[] = [];

  for (const k of nextSet) {
    if (!prevSet.has(k)) toAdd.push(k);
  }
  for (const k of prevSet) {
    if (!nextSet.has(k)) toRemove.push(k);
  }

  return { toAdd, toRemove };
}

export function shouldMarkConversationReadOnOpen(params: {
  memberUnreadCount?: number;
  memberLastReadMs?: number;
  convLastMessageMs?: number;
  lastMessageSenderId?: string | null;
  myUid?: string | null;
  alreadyClearedInSession?: boolean;
}): boolean {
  const {
    memberUnreadCount,
    memberLastReadMs = 0,
    convLastMessageMs = 0,
    lastMessageSenderId,
    myUid,
    alreadyClearedInSession = false,
  } = params;

  if (alreadyClearedInSession) return false;
  if (typeof memberUnreadCount === 'number' && memberUnreadCount > 0) return true;
  if (
    convLastMessageMs > 0 &&
    lastMessageSenderId &&
    myUid &&
    lastMessageSenderId !== myUid &&
    memberLastReadMs < convLastMessageMs
  ) {
    return true;
  }
  return false;
}



