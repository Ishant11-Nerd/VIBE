import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  documentId,
  DocumentSnapshot,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, firebaseProjectConfig, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_CUSTOM_THEME } from './themes';
import {
  ColorMode,
  Conversation,
  DailyStatus,
  FriendRequest,
  LoveModeConfig,
  MemoryItem,
  Message,
  MessageEffect,
  MessageReplyPreview,
  MessageType,
  StarredMessage,
  StatusViewRecord,
  UserPrivateSettings,
  UserProfile,
  VIBE_LIMITS,
  VIBE_PATTERNS,
} from '../types/vibe';

export function sanitizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, VIBE_LIMITS.USERNAME_MAX);
}

export function makeDirectConversationId(uidA: string, uidB: string): string {
  return uidA < uidB ? `dm_${uidA}_${uidB}` : `dm_${uidB}_${uidA}`;
}

export function makeFriendshipId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const clean = sanitizeUsername(username);
  if (!VIBE_PATTERNS.USERNAME.test(clean)) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    return !snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
    return false;
  }
}

export async function completeUserOnboarding(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  photoURL: string;
  bio: string;
  initialMode?: ColorMode;
}): Promise<void> {
  const cleanUsername = sanitizeUsername(params.username);
  if (!VIBE_PATTERNS.USERNAME.test(cleanUsername)) {
    throw new Error('Username must be 3–24 lowercase letters, numbers, or underscores.');
  }
  const available = await isUsernameAvailable(cleanUsername);
  if (!available) {
    throw new Error('That username is already taken. Try another one.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'usernames', cleanUsername), {
    uid: params.uid,
    username: cleanUsername,
    createdAt: now,
  });

  batch.set(doc(db, 'users', params.uid), {
    uid: params.uid,
    username: cleanUsername,
    displayName: params.displayName.trim().slice(0, VIBE_LIMITS.DISPLAY_NAME_MAX) || cleanUsername,
    photoURL: params.photoURL.slice(0, VIBE_LIMITS.URL_MAX),
    bio: params.bio.trim().slice(0, VIBE_LIMITS.BIO_MAX),
    isOnline: true,
    lastSeen: now,
    showOnlineStatus: true,
    showLastSeen: true,
    showReadReceipts: true,
    whoCanMessage: 'everyone',
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'users', params.uid, 'private', 'settings'), {
    ownerId: params.uid,
    email: params.email.slice(0, 254),
    activeThemeId: 'default',
    mode: params.initialMode || 'dark',
    fontFamily: 'jakarta',
    fontSize: 'md',
    homeEffectsEnabled: true,
    customTheme: DEFAULT_CUSTOM_THEME,
    notificationsEnabled: true,
    showMessagePreview: true,
    soundEnabled: true,
    vibrationEnabled: true,
    loveSoundEnabled: true,
    floatingHeartsEnabled: true,
    fcmToken: '',
    blockedUserIds: [],
    updatedAt: now,
  });

  // Create personal "Notes to Self" private chat automatically
  const selfChatId = `self_${params.uid}`;
  batch.set(doc(db, 'conversations', selfChatId), {
    type: 'self',
    memberIds: [params.uid],
    adminIds: [params.uid],
    createdBy: params.uid,
    name: 'Notes to Self',
    description: 'Your private space for links, ideas, files, and saved reminders.',
    avatarURL: '',
    lastMessageText: 'Save notes, links, voice memos & files here.',
    lastMessageSenderId: params.uid,
    lastMessageType: 'text',
    lastMessageAt: now,
    disappearingSeconds: 0,
    themeId: '',
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'conversations', selfChatId, 'members', params.uid), {
    uid: params.uid,
    role: 'admin',
    pinned: false,
    archived: false,
    muted: false,
    unreadCount: 0,
    isTyping: false,
    typingUpdatedAt: now,
    lastReadAt: now,
    joinedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserProfileFields(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'photoURL'
      | 'bio'
      | 'showOnlineStatus'
      | 'showLastSeen'
      | 'showReadReceipts'
      | 'whoCanMessage'
    >
  >
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) {
    payload.displayName = updates.displayName.trim().slice(0, VIBE_LIMITS.DISPLAY_NAME_MAX);
  }
  if (updates.photoURL !== undefined) {
    payload.photoURL = updates.photoURL.slice(0, VIBE_LIMITS.URL_MAX);
  }
  if (updates.bio !== undefined) {
    payload.bio = updates.bio.trim().slice(0, VIBE_LIMITS.BIO_MAX);
  }
  if (updates.showOnlineStatus !== undefined) payload.showOnlineStatus = updates.showOnlineStatus;
  if (updates.showLastSeen !== undefined) payload.showLastSeen = updates.showLastSeen;
  if (updates.showReadReceipts !== undefined) payload.showReadReceipts = updates.showReadReceipts;
  if (updates.whoCanMessage !== undefined) payload.whoCanMessage = updates.whoCanMessage;

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updatePresence(uid: string, isOnline: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      isOnline,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`, false);
  }
}

export function sendPresenceKeepalive(uid: string, isOnline: boolean, idToken: string | null): void {
  if (!uid || !idToken || typeof fetch === 'undefined') return;
  const projectId = firebaseProjectConfig.projectId;
  const databaseId = firebaseProjectConfig.firestoreDatabaseId || '(default)';
  if (!projectId) return;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents:commit`;
  const docName = `projects/${projectId}/databases/${databaseId}/documents/users/${uid}`;

  try {
    void fetch(url, {
      method: 'POST',
      keepalive: true,
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: {
                isOnline: { booleanValue: isOnline },
              },
            },
            updateMask: { fieldPaths: ['isOnline'] },
            updateTransforms: [
              { fieldPath: 'lastSeen', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    }).catch(() => {
      // Ignore network errors during unload
    });
  } catch {
    // Ignore keepalive errors
  }
}

export async function updatePrivateSettings(
  uid: string,
  updates: Partial<Omit<UserPrivateSettings, 'ownerId' | 'email' | 'updatedAt'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'settings'), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/settings`);
  }
}

export async function lookupUserByUsername(username: string): Promise<UserProfile | null> {
  const clean = sanitizeUsername(username);
  if (!VIBE_PATTERNS.USERNAME.test(clean)) return null;
  try {
    const idxSnap = await getDoc(doc(db, 'usernames', clean));
    if (!idxSnap.exists()) return null;
    const targetUid = idxSnap.data().uid as string;
    const userSnap = await getDoc(doc(db, 'users', targetUid));
    if (!userSnap.exists()) return null;
    return userSnap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
    return null;
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`, false);
    return null;
  }
}

export async function sendFriendRequest(
  fromProfile: UserProfile,
  toProfile: UserProfile
): Promise<void> {
  if (fromProfile.uid === toProfile.uid) {
    throw new Error('You cannot send a friend request to yourself.');
  }
  const friendshipId = makeFriendshipId(fromProfile.uid, toProfile.uid);
  const existingFriend = await getDoc(doc(db, 'friends', friendshipId));
  if (existingFriend.exists()) {
    throw new Error(`You and @${toProfile.username} are already friends.`);
  }
  const reqId = `${fromProfile.uid}_${toProfile.uid}`;
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'friendRequests', reqId), {
      fromUid: fromProfile.uid,
      toUid: toProfile.uid,
      fromUsername: fromProfile.username.slice(0, 24),
      fromDisplayName: fromProfile.displayName.slice(0, 50),
      fromPhotoURL: fromProfile.photoURL.slice(0, 1000),
      toUsername: toProfile.username.slice(0, 24),
      toDisplayName: toProfile.displayName.slice(0, 50),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
  }
}

export async function respondToFriendRequest(
  request: FriendRequest,
  decision: 'accepted' | 'declined'
): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'friendRequests', request.id), {
    status: decision,
    updatedAt: now,
  });

  if (decision === 'accepted') {
    const friendshipId = makeFriendshipId(request.fromUid, request.toUid);
    const [userA, userB] =
      request.fromUid < request.toUid
        ? [request.fromUid, request.toUid]
        : [request.toUid, request.fromUid];
    batch.set(doc(db, 'friends', friendshipId), {
      uids: [userA, userB],
      userA,
      userB,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${request.id}`);
  }
}

export async function removeFriend(uidA: string, uidB: string): Promise<void> {
  const friendshipId = makeFriendshipId(uidA, uidB);
  try {
    await deleteDoc(doc(db, 'friends', friendshipId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friends/${friendshipId}`);
  }
}

export async function openOrCreateDirectConversation(
  me: UserProfile,
  other: UserProfile
): Promise<string> {
  const convId = makeDirectConversationId(me.uid, other.uid);
  const convRef = doc(db, 'conversations', convId);
  try {
    const snap = await getDoc(convRef);
    if (snap.exists()) {
      return convId;
    }
  } catch {
    // Non-existent document on restricted read falls through to creation
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();
  batch.set(convRef, {
    type: 'direct',
    memberIds: [me.uid, other.uid],
    adminIds: [me.uid, other.uid],
    createdBy: me.uid,
    name: '',
    description: '',
    avatarURL: '',
    lastMessageText: 'Started a conversation on VIBE',
    lastMessageSenderId: me.uid,
    lastMessageType: 'text',
    lastMessageAt: now,
    disappearingSeconds: 0,
    themeId: '',
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'conversations', convId, 'members', me.uid), {
    uid: me.uid,
    role: 'admin',
    pinned: false,
    archived: false,
    muted: false,
    unreadCount: 0,
    isTyping: false,
    typingUpdatedAt: now,
    lastReadAt: now,
    joinedAt: now,
  });

  batch.set(doc(db, 'conversations', convId, 'members', other.uid), {
    uid: other.uid,
    role: 'admin',
    pinned: false,
    archived: false,
    muted: false,
    unreadCount: 0,
    isTyping: false,
    typingUpdatedAt: now,
    lastReadAt: now,
    joinedAt: now,
  });

  try {
    await batch.commit();
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}`);
    return convId;
  }
}

export async function createGroupConversation(params: {
  creatorUid: string;
  memberUids: string[];
  name: string;
  description: string;
  avatarURL?: string;
}): Promise<string> {
  const uniqueMembers = Array.from(new Set([params.creatorUid, ...params.memberUids])).slice(
    0,
    VIBE_LIMITS.MAX_GROUP_MEMBERS
  );
  const convRef = doc(collection(db, 'conversations'));
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(convRef, {
    type: 'group',
    memberIds: uniqueMembers,
    adminIds: [params.creatorUid],
    createdBy: params.creatorUid,
    name: params.name.trim().slice(0, VIBE_LIMITS.CHAT_NAME_MAX) || 'New Group',
    description: params.description.trim().slice(0, VIBE_LIMITS.CHAT_DESC_MAX),
    avatarURL: (params.avatarURL || '').slice(0, VIBE_LIMITS.URL_MAX),
    lastMessageText: 'Group created',
    lastMessageSenderId: params.creatorUid,
    lastMessageType: 'text',
    lastMessageAt: now,
    disappearingSeconds: 0,
    themeId: '',
    createdAt: now,
    updatedAt: now,
  });

  for (const uid of uniqueMembers) {
    batch.set(doc(db, 'conversations', convRef.id, 'members', uid), {
      uid,
      role: uid === params.creatorUid ? 'admin' : 'member',
      pinned: false,
      archived: false,
      muted: false,
      unreadCount: 0,
      isTyping: false,
      typingUpdatedAt: now,
      lastReadAt: now,
      joinedAt: now,
    });
  }

  try {
    await batch.commit();
    return convRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convRef.id}`);
    return convRef.id;
  }
}

export async function updateConversationSettings(
  conversationId: string,
  updates: Partial<
    Pick<
      Conversation,
      'name' | 'description' | 'avatarURL' | 'themeId' | 'disappearingSeconds' | 'loveMode'
    >
  >
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = updates.name.slice(0, VIBE_LIMITS.CHAT_NAME_MAX);
  if (updates.description !== undefined)
    payload.description = updates.description.slice(0, VIBE_LIMITS.CHAT_DESC_MAX);
  if (updates.avatarURL !== undefined)
    payload.avatarURL = updates.avatarURL.slice(0, VIBE_LIMITS.URL_MAX);
  if (updates.themeId !== undefined) payload.themeId = updates.themeId.slice(0, 40);
  if (updates.disappearingSeconds !== undefined)
    payload.disappearingSeconds = updates.disappearingSeconds;
  if (updates.loveMode !== undefined) payload.loveMode = updates.loveMode as LoveModeConfig;

  try {
    await updateDoc(doc(db, 'conversations', conversationId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function addGroupMember(conversationId: string, newUid: string): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();
  batch.update(doc(db, 'conversations', conversationId), {
    memberIds: arrayUnion(newUid),
    updatedAt: now,
  });
  batch.set(doc(db, 'conversations', conversationId, 'members', newUid), {
    uid: newUid,
    role: 'member',
    pinned: false,
    archived: false,
    muted: false,
    unreadCount: 0,
    isTyping: false,
    typingUpdatedAt: now,
    lastReadAt: now,
    joinedAt: now,
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function removeGroupMember(conversationId: string, targetUid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'conversations', conversationId), {
    memberIds: arrayRemove(targetUid),
    adminIds: arrayRemove(targetUid),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'conversations', conversationId, 'members', targetUid));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function updateMemberPreferences(
  conversationId: string,
  uid: string,
  updates: Partial<{ pinned: boolean; archived: boolean; muted: boolean; unreadCount: number }>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'members', uid), updates);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/members/${uid}`
    );
  }
}

export async function setTypingStatus(
  conversationId: string,
  uid: string,
  isTyping: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'members', uid), {
      isTyping,
      typingUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/members/${uid}`,
      false
    );
  }
}

export async function markConversationRead(conversationId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'members', uid), {
      unreadCount: 0,
      lastReadAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/members/${uid}`,
      false
    );
  }
}

export async function deleteConversationForUser(
  conversation: Conversation,
  uid: string
): Promise<void> {
  if (conversation.type === 'self') {
    throw new Error('Notes to Self cannot be deleted.');
  }
  const batch = writeBatch(db);
  if (conversation.memberIds.length <= 1) {
    batch.delete(doc(db, 'conversations', conversation.id));
  } else {
    batch.update(doc(db, 'conversations', conversation.id), {
      memberIds: arrayRemove(uid),
      adminIds: arrayRemove(uid),
      updatedAt: serverTimestamp(),
    });
  }
  batch.delete(doc(db, 'conversations', conversation.id, 'members', uid));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `conversations/${conversation.id}`);
  }
}

export async function sendMessage(params: {
  conversation: Conversation;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string;
  mediaURL?: string;
  mediaName?: string;
  mediaSize?: number;
  mediaMime?: string;
  mediaDuration?: number;
  replyTo?: MessageReplyPreview | null;
  forwarded?: boolean;
  effect?: MessageEffect;
  scheduledFor?: Date | null;
}): Promise<string> {
  const msgRef = doc(collection(db, 'conversations', params.conversation.id, 'messages'));
  const now = serverTimestamp();
  const isScheduled = !!(params.scheduledFor && params.scheduledFor.getTime() > Date.now() + 5000);
  const expiresAt =
    !isScheduled && params.conversation.disappearingSeconds > 0
      ? Timestamp.fromMillis(Date.now() + params.conversation.disappearingSeconds * 1000)
      : null;

  const trimmedText = params.text.trim().slice(0, VIBE_LIMITS.MESSAGE_TEXT_MAX);
  const previewText =
    trimmedText ||
    (params.type === 'image'
      ? 'Photo'
      : params.type === 'video'
        ? 'Video'
        : params.type === 'voice'
          ? 'Voice message'
          : params.type === 'file'
            ? params.mediaName || 'Attachment'
            : 'Sent a little love');

  const msgData: Record<string, unknown> = {
    conversationId: params.conversation.id,
    senderId: params.senderId,
    senderName: params.senderName.slice(0, 60),
    type: params.type,
    text: trimmedText,
    mediaURL: (params.mediaURL || '').slice(0, VIBE_LIMITS.MEDIA_URL_MAX),
    mediaName: (params.mediaName || '').slice(0, 200),
    mediaSize: Math.max(0, Math.min(params.mediaSize || 0, 104857600)),
    mediaMime: (params.mediaMime || '').slice(0, 120),
    mediaDuration: Math.max(0, Math.min(params.mediaDuration || 0, 3600)),
    forwarded: !!params.forwarded,
    edited: false,
    deleted: false,
    reactions: {},
    readBy: [params.senderId],
    deliveredTo: [params.senderId],
    effect: params.effect || 'none',
    status: isScheduled ? 'scheduled' : 'sent',
    createdAt: now,
    updatedAt: now,
  };

  if (params.replyTo) {
    msgData.replyTo = {
      messageId: params.replyTo.messageId.slice(0, 128),
      senderName: params.replyTo.senderName.slice(0, 60),
      text: params.replyTo.text.slice(0, 200),
      type: params.replyTo.type,
    };
  }
  if (expiresAt) {
    msgData.expiresAt = expiresAt;
  }
  if (isScheduled && params.scheduledFor) {
    msgData.scheduledFor = Timestamp.fromDate(params.scheduledFor);
  }

  const batch = writeBatch(db);
  batch.set(msgRef, msgData);

  if (!isScheduled) {
    batch.update(doc(db, 'conversations', params.conversation.id), {
      lastMessageText: previewText.slice(0, VIBE_LIMITS.PREVIEW_TEXT_MAX),
      lastMessageSenderId: params.senderId,
      lastMessageType: params.type,
      lastMessageAt: now,
      updatedAt: now,
    });

    for (const memberUid of params.conversation.memberIds) {
      if (memberUid !== params.senderId) {
        batch.update(doc(db, 'conversations', params.conversation.id, 'members', memberUid), {
          unreadCount: increment(1),
        });
      }
    }
  }

  try {
    await batch.commit();
    return msgRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${params.conversation.id}/messages`);
    return msgRef.id;
  }
}

export async function dispatchScheduledMessage(
  conversation: Conversation,
  message: Message
): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();
  batch.update(doc(db, 'conversations', conversation.id, 'messages', message.id), {
    status: 'sent',
    updatedAt: now,
  });
  batch.update(doc(db, 'conversations', conversation.id), {
    lastMessageText: (message.text || 'Scheduled message').slice(0, VIBE_LIMITS.PREVIEW_TEXT_MAX),
    lastMessageSenderId: message.senderId,
    lastMessageType: message.type,
    lastMessageAt: now,
    updatedAt: now,
  });
  for (const memberUid of conversation.memberIds) {
    if (memberUid !== message.senderId) {
      batch.update(doc(db, 'conversations', conversation.id, 'members', memberUid), {
        unreadCount: increment(1),
      });
    }
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversation.id}/messages/${message.id}`,
      false
    );
  }
}

export async function cancelScheduledMessage(
  conversationId: string,
  messageId: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/messages/${messageId}`
    );
  }
}

export async function editMessage(
  conversationId: string,
  messageId: string,
  newText: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      text: newText.trim().slice(0, VIBE_LIMITS.MESSAGE_TEXT_MAX),
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/messages/${messageId}`
    );
  }
}

export async function softDeleteMessage(conversationId: string, messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      text: '',
      mediaURL: '',
      deleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/messages/${messageId}`
    );
  }
}

export async function toggleMessageReaction(
  conversationId: string,
  message: Message,
  emoji: string,
  uid: string
): Promise<void> {
  const nextReactions: Record<string, string[]> = { ...(message.reactions || {}) };
  const current = nextReactions[emoji] || [];
  if (current.includes(uid)) {
    const filtered = current.filter((id) => id !== uid);
    if (filtered.length === 0) {
      delete nextReactions[emoji];
    } else {
      nextReactions[emoji] = filtered;
    }
  } else {
    nextReactions[emoji] = [...current, uid].slice(0, 50);
  }

  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', message.id), {
      reactions: nextReactions,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/messages/${message.id}`
    );
  }
}

export async function markMessagesReadByUser(
  conversationId: string,
  messages: Message[],
  uid: string,
  allowReadReceipts: boolean
): Promise<void> {
  const batch = writeBatch(db);
  let dirty = false;
  for (const m of messages) {
    if (m.senderId === uid || m.status !== 'sent') continue;
    const needsDelivered = !m.deliveredTo?.includes(uid);
    const needsRead = allowReadReceipts && !m.readBy?.includes(uid);
    if (needsDelivered || needsRead) {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (needsDelivered) updates.deliveredTo = arrayUnion(uid);
      if (needsRead) updates.readBy = arrayUnion(uid);
      batch.update(doc(db, 'conversations', conversationId, 'messages', m.id), updates);
      dirty = true;
    }
  }
  if (!dirty) return;
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/messages`, false);
  }
}

export async function loadOlderMessages(
  conversationId: string,
  cursorDoc: DocumentSnapshot,
  pageSize = 35
): Promise<{ messages: Message[]; oldestDoc: DocumentSnapshot | null; hasMore: boolean }> {
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(cursorDoc),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    const messages = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Message, 'id'>) }))
      .reverse();
    return {
      messages,
      oldestDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `conversations/${conversationId}/messages`);
    return { messages: [], oldestDoc: null, hasMore: false };
  }
}

export async function starMessage(uid: string, message: Message): Promise<void> {
  const starId = `${message.conversationId}_${message.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'starredMessages', starId), {
      ownerId: uid,
      conversationId: message.conversationId,
      messageId: message.id,
      senderName: message.senderName.slice(0, 60),
      text: message.text.slice(0, VIBE_LIMITS.MESSAGE_TEXT_MAX),
      type: message.type,
      mediaURL: message.mediaURL.slice(0, VIBE_LIMITS.MEDIA_URL_MAX),
      starredAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/starredMessages/${starId}`);
  }
}

export async function unstarMessage(uid: string, starId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'starredMessages', starId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/starredMessages/${starId}`);
  }
}

export async function createMemory(params: {
  ownerId: string;
  sharedWith: string[];
  conversationId: string;
  title: string;
  note: string;
  date: string;
  mediaURL: string;
  kind: 'photo' | 'message' | 'milestone';
}): Promise<string> {
  const uniqueShared = Array.from(new Set([params.ownerId, ...params.sharedWith])).slice(0, 10);
  try {
    const ref = await addDoc(collection(db, 'memories'), {
      ownerId: params.ownerId,
      sharedWith: uniqueShared,
      conversationId: params.conversationId.slice(0, 128),
      title: params.title.trim().slice(0, VIBE_LIMITS.MEMORY_TITLE_MAX),
      note: params.note.trim().slice(0, VIBE_LIMITS.MEMORY_NOTE_MAX),
      date: params.date.slice(0, 20),
      mediaURL: params.mediaURL.slice(0, VIBE_LIMITS.MEDIA_URL_MAX),
      kind: params.kind,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'memories');
    return '';
  }
}

export async function deleteMemory(memoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'memories', memoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `memories/${memoryId}`);
  }
}

export async function createDailyStatus(params: {
  author: UserProfile;
  type: 'text' | 'image' | 'video';
  text: string;
  bgColor: string;
  mediaURL: string;
  privacy: 'everyone' | 'friends' | 'only_me';
  friendUids: string[];
}): Promise<void> {
  const visibleTo =
    params.privacy === 'only_me'
      ? [params.author.uid]
      : Array.from(new Set([params.author.uid, ...params.friendUids])).slice(0, 100);
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  try {
    await addDoc(collection(db, 'statuses'), {
      authorId: params.author.uid,
      authorName: params.author.displayName.slice(0, 50),
      authorUsername: params.author.username.slice(0, 24),
      authorPhotoURL: params.author.photoURL.slice(0, 1000),
      type: params.type,
      text: params.text.trim().slice(0, VIBE_LIMITS.STATUS_TEXT_MAX),
      bgColor: params.bgColor.slice(0, 40),
      mediaURL: params.mediaURL.slice(0, VIBE_LIMITS.MEDIA_URL_MAX),
      privacy: params.privacy,
      visibleTo,
      viewedBy: [],
      createdAt: serverTimestamp(),
      expiresAt,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'statuses');
  }
}

export async function markStatusViewed(
  statusId: string,
  authorId: string,
  viewer: UserProfile
): Promise<void> {
  // Never count the status owner as a viewer of their own status
  if (!statusId || !viewer?.uid || viewer.uid === authorId) {
    return;
  }
  const statusRef = doc(db, 'statuses', statusId);
  const viewRef = doc(db, 'statuses', statusId, 'views', viewer.uid);

  try {
    await runTransaction(db, async (tx) => {
      const existingView = await tx.get(viewRef);
      if (existingView.exists()) {
        return;
      }
      const statusSnap = await tx.get(statusRef);
      if (!statusSnap.exists()) {
        return;
      }
      const data = statusSnap.data() as DailyStatus;
      if (data.authorId === viewer.uid) {
        return;
      }
      tx.set(viewRef, {
        viewerId: viewer.uid,
        displayName: (viewer.displayName || viewer.username || 'VIBE User').slice(0, 50),
        username: sanitizeUsername(viewer.username || 'user').padEnd(3, '_'),
        photoURL: (viewer.photoURL || '').slice(0, 1000),
        viewedAt: serverTimestamp(),
      });
      tx.update(statusRef, {
        viewedBy: arrayUnion(viewer.uid),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `statuses/${statusId}/views/${viewer.uid}`, false);
  }
}

export async function deleteDailyStatus(statusId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'statuses', statusId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `statuses/${statusId}`);
  }
}

export async function submitUserReport(params: {
  reporterId: string;
  reportedUserId: string;
  reason: string;
  conversationId: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'reports'), {
      reporterId: params.reporterId,
      reportedUserId: params.reportedUserId,
      reason: params.reason.trim().slice(0, VIBE_LIMITS.REPORT_REASON_MAX),
      conversationId: params.conversationId.slice(0, 128),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'reports');
  }
}

export async function fetchUserProfilesBatch(uids: string[]): Promise<Record<string, UserProfile>> {
  const unique = Array.from(new Set(uids.filter(Boolean))).slice(0, 50);
  const results: Record<string, UserProfile> = {};
  await Promise.all(
    unique.map(async (targetUid) => {
      try {
        const snap = await getDoc(doc(db, 'users', targetUid));
        if (snap.exists()) {
          results[targetUid] = snap.data() as UserProfile;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${targetUid}`, false);
      }
    })
  );
  return results;
}

export type { StarredMessage, MemoryItem, DailyStatus, StatusViewRecord };
