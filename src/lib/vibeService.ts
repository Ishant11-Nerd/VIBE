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
import { auth, db, firebaseProjectConfig, handleFirestoreError, OperationType } from './firebase';
import { trackFirestoreRead, trackPresenceWrite } from './firestoreDiagnostics';
import {
  buildBlockedUserPayload,
  collectPendingReceiptTargets,
  formatReplyPreviewText,
} from './messagingUtils';
import { notifyPushRelay, shouldClearLegacyFcmToken } from './pushUtils';
import { getQuickReactionCategory, QuickReactionCategoryId } from './quickReactions';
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
  ReferralRecord,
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

export function parseDirectPeerUidFromConvId(convId: string, myUid?: string | null): string {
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

export function makeFriendshipId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

const confirmedMemberIdsCache = new Map<string, Set<string>>();

export function clearVibeServiceCaches(): void {
  confirmedMemberIdsCache.clear();
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const clean = sanitizeUsername(username);
  if (!VIBE_PATTERNS.USERNAME.test(clean)) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    trackFirestoreRead('lookup', snap.exists() ? 1 : 0, `usernames/${clean}`);
    return !snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
    return false;
  }
}

export async function recordReferralAttribution(params: {
  invitedProfile: Pick<UserProfile, 'uid' | 'username' | 'displayName' | 'photoURL'>;
  referrer: UserProfile;
  source: 'invite_link' | 'manual_code';
}): Promise<{ recorded: boolean; alreadyAttributed?: boolean; reason?: string }> {
  const { invitedProfile, referrer, source } = params;
  if (!invitedProfile?.uid || !referrer?.uid) {
    return { recorded: false, reason: 'missing_profile' };
  }
  if (invitedProfile.uid === referrer.uid) {
    return { recorded: false, reason: 'self_referral' };
  }

  const refDocRef = doc(db, 'referrals', invitedProfile.uid);
  try {
    const existingSnap = await getDoc(refDocRef);
    if (existingSnap.exists()) {
      return { recorded: false, alreadyAttributed: true, reason: 'already_attributed' };
    }
  } catch {
    // Non-existent doc on get is permitted by rules; ignore unexpected read errors and proceed to create
  }

  const cleanInvitedUsername = sanitizeUsername(invitedProfile.username);
  const cleanReferrerUsername = sanitizeUsername(referrer.username);
  if (!VIBE_PATTERNS.USERNAME.test(cleanInvitedUsername) || !VIBE_PATTERNS.USERNAME.test(cleanReferrerUsername)) {
    return { recorded: false, reason: 'invalid_username' };
  }

  try {
    await setDoc(refDocRef, {
      invitedUid: invitedProfile.uid,
      invitedUsername: cleanInvitedUsername,
      invitedDisplayName:
        invitedProfile.displayName.trim().slice(0, VIBE_LIMITS.DISPLAY_NAME_MAX) || cleanInvitedUsername,
      invitedPhotoURL: (invitedProfile.photoURL || '').slice(0, VIBE_LIMITS.URL_MAX),
      referrerUid: referrer.uid,
      referrerUsername: cleanReferrerUsername,
      referrerDisplayName:
        referrer.displayName.trim().slice(0, VIBE_LIMITS.DISPLAY_NAME_MAX) || cleanReferrerUsername,
      source,
      status: 'completed',
      createdAt: serverTimestamp(),
    });
    return { recorded: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `referrals/${invitedProfile.uid}`, false);
    return { recorded: false, reason: 'write_failed' };
  }
}

export async function applyReferralByUsername(params: {
  invitedProfile: UserProfile;
  referrerUsername: string;
  source: 'invite_link' | 'manual_code';
  sendFriendReq?: boolean;
}): Promise<{
  recorded: boolean;
  alreadyAttributed?: boolean;
  referrer?: UserProfile;
  reason?: string;
}> {
  const cleanRef = extractUsernameFromInput(params.referrerUsername);
  if (!VIBE_PATTERNS.USERNAME.test(cleanRef)) {
    return { recorded: false, reason: 'invalid_username' };
  }
  if (cleanRef === params.invitedProfile.username) {
    return { recorded: false, reason: 'self_referral' };
  }
  const referrer = await lookupUserByUsername(cleanRef);
  if (!referrer) {
    return { recorded: false, reason: 'referrer_not_found' };
  }
  const res = await recordReferralAttribution({
    invitedProfile: params.invitedProfile,
    referrer,
    source: params.source,
  });
  if (res.recorded && params.sendFriendReq !== false) {
    try {
      await sendFriendRequest(params.invitedProfile, referrer);
    } catch {
      // Friend request is best-effort (e.g. if already friends or pending)
    }
  }
  return { ...res, referrer };
}

export async function healOwnAccountConsistency(
  uid: string,
  authDisplayName: string | null | undefined,
  currentProfile: UserProfile
): Promise<void> {
  if (!uid || !currentProfile?.username) return;
  const cleanUsername = sanitizeUsername(currentProfile.username);
  if (VIBE_PATTERNS.USERNAME.test(cleanUsername)) {
    try {
      const idxRef = doc(db, 'usernames', cleanUsername);
      const idxSnap = await getDoc(idxRef);
      if (!idxSnap.exists()) {
        await setDoc(idxRef, {
          uid,
          username: cleanUsername,
          createdAt: serverTimestamp(),
        });
      }
    } catch {
      // Ignore if username index belongs to another account or offline
    }
  }
  if (!currentProfile.displayName || !currentProfile.displayName.trim()) {
    const recoveredName = (authDisplayName || cleanUsername || 'VIBE User')
      .trim()
      .slice(0, VIBE_LIMITS.DISPLAY_NAME_MAX);
    if (recoveredName) {
      try {
        await updateDoc(doc(db, 'users', uid), {
          displayName: recoveredName,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal
      }
    }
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
  invitedByUsername?: string | null;
  referralSource?: 'invite_link' | 'manual_code';
}): Promise<void> {
  // Guard against double-submission or duplicate profile initialization for an existing account
  const existingProfile = await getDoc(doc(db, 'users', params.uid));
  if (existingProfile.exists()) {
    return;
  }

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
  const cleanDisplayName =
    params.displayName.trim().slice(0, VIBE_LIMITS.DISPLAY_NAME_MAX) || cleanUsername;
  const cleanPhotoUrl = params.photoURL.slice(0, VIBE_LIMITS.URL_MAX);

  batch.set(doc(db, 'usernames', cleanUsername), {
    uid: params.uid,
    username: cleanUsername,
    createdAt: now,
  });

  batch.set(doc(db, 'users', params.uid), {
    uid: params.uid,
    username: cleanUsername,
    displayName: cleanDisplayName,
    photoURL: cleanPhotoUrl,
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
    return;
  }

  // Non-fatal referral attribution & automatic friend request once profile creation succeeds
  if (params.invitedByUsername) {
    try {
      const invitedProfile: UserProfile = {
        uid: params.uid,
        username: cleanUsername,
        displayName: cleanDisplayName,
        photoURL: cleanPhotoUrl,
        bio: params.bio.trim().slice(0, VIBE_LIMITS.BIO_MAX),
        isOnline: true,
        lastSeen: null,
        showOnlineStatus: true,
        showLastSeen: true,
        showReadReceipts: true,
        whoCanMessage: 'everyone',
        createdAt: null,
        updatedAt: null,
      };
      await applyReferralByUsername({
        invitedProfile,
        referrerUsername: params.invitedByUsername,
        source: params.referralSource || 'invite_link',
        sendFriendReq: true,
      });
    } catch {
      // Never block onboarding if referral attribution fails
    }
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
  trackPresenceWrite(isOnline ? 'heartbeat_or_online' : 'offline');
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
  trackPresenceWrite(isOnline ? 'keepalive_online' : 'keepalive_offline');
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

let inMemoryDeviceId: string | null = null;

export function getOrCreateLocalDeviceId(): string {
  const storageKey = 'vibe_device_id';
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(storageKey);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        return existing;
      }
      const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(storageKey, generated);
      return generated;
    }
  } catch {
    // Fall back to process-scoped ID when storage is unavailable
  }
  if (!inMemoryDeviceId) {
    inMemoryDeviceId = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
  return inMemoryDeviceId;
}

const lastRegisteredDeviceTokens = new Map<string, string>();

function triggerPushRelayBestEffort(
  input: Parameters<typeof notifyPushRelay>[0]
): void {
  void notifyPushRelay(input, {
    getIdToken: () => auth.currentUser?.getIdToken() ?? Promise.resolve(null),
  }).catch(() => {
    // Best-effort only: push relay failures must never affect messaging or trigger retries
  });
}

export async function registerUserDeviceToken(
  uid: string,
  params: {
    deviceId?: string;
    token: string;
    platform: 'android' | 'windows' | 'web';
    appVersion?: string;
  }
): Promise<boolean> {
  const cleanToken = params.token.trim().slice(0, 512);
  if (!uid || !cleanToken) return false;
  const deviceId = (params.deviceId || getOrCreateLocalDeviceId())
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (deviceId.length < 3) return false;

  const now = serverTimestamp();
  const payload: Record<string, unknown> = {
    deviceId,
    token: cleanToken,
    platform: params.platform,
    updatedAt: now,
  };
  if (params.appVersion) {
    payload.appVersion = params.appVersion.slice(0, 40);
  }

  console.info('[VibeFCM] Starting Firestore device registration', {
    platform: params.platform,
  });

  try {
    await setDoc(doc(db, 'users', uid, 'devices', deviceId), payload);
    lastRegisteredDeviceTokens.set(`${uid}:${deviceId}`, cleanToken);
    console.info('[VibeFCM] Firestore device registration succeeded');
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
        ? err.code
        : 'unknown';
    const message =
      err instanceof Error
        ? err.message.slice(0, 200)
        : String(err).slice(0, 200);
    console.error('[VibeFCM] Firestore device registration failed', {
      code,
      message,
    });
    return false;
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'settings'), {
      fcmToken: cleanToken,
      updatedAt: now,
    });
  } catch {
    // Best-effort legacy fcmToken sync
  }
  return true;
}

export async function unregisterUserDeviceToken(
  uid: string,
  deviceId?: string,
  options?: {
    clearLegacyToken?: boolean;
    token?: string;
  }
): Promise<void> {
  if (!uid) return;
  const cleanId = (deviceId || getOrCreateLocalDeviceId())
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (cleanId.length < 3) return;

  const cacheKey = `${uid}:${cleanId}`;
  const knownToken = (options?.token || lastRegisteredDeviceTokens.get(cacheKey) || '').trim();
  lastRegisteredDeviceTokens.delete(cacheKey);

  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/devices/${cleanId}`, false);
  }

  // Clear legacy `users/{uid}/private/settings.fcmToken` when notifications are globally disabled,
  // or when the stored legacy token matches this device's unregistered token (so other devices keep theirs).
  let shouldClear = shouldClearLegacyFcmToken({
    clearLegacyToken: options?.clearLegacyToken,
  });

  if (!shouldClear && knownToken) {
    try {
      const settingsSnap = await getDoc(doc(db, 'users', uid, 'private', 'settings'));
      trackFirestoreRead('settings', 1, `users/${uid}/private/settings:fcmCleanup`);
      const storedLegacyToken =
        settingsSnap.exists() && typeof settingsSnap.data()?.fcmToken === 'string'
          ? String(settingsSnap.data()?.fcmToken).trim()
          : '';
      shouldClear = shouldClearLegacyFcmToken({
        storedLegacyToken,
        unregisteredToken: knownToken,
      });
    } catch {
      // Non-fatal; proceed without wiping another device's legacy token
    }
  }

  if (shouldClear) {
    try {
      await updateDoc(doc(db, 'users', uid, 'private', 'settings'), {
        fcmToken: '',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Best-effort legacy token cleanup
    }
  }
}

export async function isUserBlockedBetween(uidA: string, uidB: string): Promise<boolean> {
  if (!uidA || !uidB || uidA === uidB) return false;
  try {
    const [aBlockedB, bBlockedA] = await Promise.all([
      getDoc(doc(db, 'users', uidA, 'blocked', uidB)),
      getDoc(doc(db, 'users', uidB, 'blocked', uidA)),
    ]);
    return aBlockedB.exists() || bBlockedA.exists();
  } catch {
    return false;
  }
}

export { buildBlockedUserPayload };

export async function blockUser(myUid: string, targetUid: string): Promise<void> {
  const now = serverTimestamp();
  const blockPayload = buildBlockedUserPayload(myUid, targetUid, now);
  const blockRef = doc(db, 'users', blockPayload.blockerId, 'blocked', blockPayload.blockedId);
  const settingsRef = doc(db, 'users', blockPayload.blockerId, 'private', 'settings');

  // If the authoritative block doc already exists, keep operation idempotent without violating `allow update: if false`
  try {
    const existing = await getDoc(blockRef);
    if (existing.exists()) {
      try {
        await updateDoc(settingsRef, {
          blockedUserIds: arrayUnion(blockPayload.blockedId),
          updatedAt: now,
        });
      } catch {
        // Non-fatal: authoritative block doc already exists
      }
      return;
    }
  } catch {
    // Non-existent doc read or transient check — proceed to create below
  }

  try {
    const batch = writeBatch(db);
    batch.set(blockRef, blockPayload);
    batch.update(settingsRef, {
      blockedUserIds: arrayUnion(blockPayload.blockedId),
      updatedAt: now,
    });
    await batch.commit();
  } catch (err) {
    // Legacy or missing private/settings docs can reject `batch.update(settingsRef)` even when `blockRef` create is valid;
    // persist the authoritative `/blocked/{targetUid}` document directly so blocking succeeds.
    try {
      const existingAfterFail = await getDoc(blockRef);
      if (!existingAfterFail.exists()) {
        await setDoc(blockRef, blockPayload);
      }
      return;
    } catch (innerErr) {
      if (isNotFoundFirestoreError(err)) {
        handleFirestoreError(innerErr, OperationType.WRITE, `users/${blockPayload.blockerId}/blocked/${blockPayload.blockedId}`);
      } else {
        handleFirestoreError(innerErr, OperationType.WRITE, `users/${blockPayload.blockerId}/blocked/${blockPayload.blockedId}`);
      }
    }
  }
}

export async function unblockUser(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  const now = serverTimestamp();
  const blockRef = doc(db, 'users', myUid, 'blocked', targetUid);
  const settingsRef = doc(db, 'users', myUid, 'private', 'settings');

  try {
    const batch = writeBatch(db);
    batch.delete(blockRef);
    batch.update(settingsRef, {
      blockedUserIds: arrayRemove(targetUid),
      updatedAt: now,
    });
    await batch.commit();
  } catch {
    try {
      await deleteDoc(blockRef);
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.DELETE, `users/${myUid}/blocked/${targetUid}`);
    }
  }
}

export async function syncLegacyBlockedDocs(
  myUid: string,
  legacyBlockedIds: string[] = []
): Promise<void> {
  if (!myUid || legacyBlockedIds.length === 0) return;
  try {
    const existingSnap = await getDocs(collection(db, 'users', myUid, 'blocked'));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const missing = legacyBlockedIds.filter((id) => id && id !== myUid && !existingIds.has(id));
    if (missing.length === 0) return;

    const batch = writeBatch(db);
    const now = serverTimestamp();
    for (const targetUid of missing.slice(0, 100)) {
      batch.set(
        doc(db, 'users', myUid, 'blocked', targetUid),
        buildBlockedUserPayload(myUid, targetUid, now)
      );
    }
    await batch.commit();
  } catch {
    // Non-fatal background sync for legacy block lists
  }
}

export function extractUsernameFromInput(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  // Support full web invite URLs (?invite=user, ?u=user, #invite=user, /invite/user, /VIBE/invite/user)
  // and Android deep links (com.vibe.messaging://invite/user)
  if (
    /^(https?:\/\/|com\.vibe\.messaging:\/\/)/i.test(trimmed) ||
    trimmed.includes('invite=') ||
    trimmed.includes('/invite/')
  ) {
    try {
      const normalizedUrl = trimmed.includes('://')
        ? trimmed
        : `https://vibe.app/${trimmed.replace(/^\/+/, '')}`;
      const parsed = new URL(normalizedUrl);
      const fromQuery = parsed.searchParams.get('invite') || parsed.searchParams.get('u');
      if (fromQuery) return sanitizeUsername(fromQuery);

      if (parsed.hash) {
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const fromHash = hashParams.get('invite') || hashParams.get('u');
        if (fromHash) return sanitizeUsername(fromHash);
      }

      const pathSegments = parsed.pathname.split('/').filter(Boolean);
      if (parsed.protocol === 'com.vibe.messaging:' && parsed.host === 'invite' && pathSegments[0]) {
        return sanitizeUsername(pathSegments[0]);
      }
      const inviteIdx = pathSegments.findIndex((seg) => seg.toLowerCase() === 'invite');
      if (inviteIdx !== -1 && pathSegments[inviteIdx + 1]) {
        return sanitizeUsername(pathSegments[inviteIdx + 1]);
      }
    } catch {
      const match = trimmed.match(/[?&#](?:invite|u)=([a-zA-Z0-9_@.-]+)/i);
      if (match?.[1]) return sanitizeUsername(match[1]);
    }
  }

  return sanitizeUsername(trimmed);
}

export async function lookupUserByUsername(username: string): Promise<UserProfile | null> {
  const clean = extractUsernameFromInput(username);
  if (!VIBE_PATTERNS.USERNAME.test(clean)) return null;
  try {
    const idxSnap = await getDoc(doc(db, 'usernames', clean));
    trackFirestoreRead('lookup', idxSnap.exists() ? 1 : 0, `usernames/${clean}`);
    if (idxSnap.exists()) {
      const targetUid = idxSnap.data().uid as string;
      const userSnap = await getDoc(doc(db, 'users', targetUid));
      trackFirestoreRead('lookup', userSnap.exists() ? 1 : 0, `users/${targetUid}`);
      if (userSnap.exists()) return userSnap.data() as UserProfile;
    }
    // Fallback query on /users for legacy accounts missing a /usernames index doc
    const fallbackSnap = await getDocs(
      query(collection(db, 'users'), where('username', '==', clean), limit(1))
    );
    trackFirestoreRead('lookup', fallbackSnap.size, `users:username:${clean}`);
    if (!fallbackSnap.empty) {
      return fallbackSnap.docs[0].data() as UserProfile;
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
    return null;
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    trackFirestoreRead('profiles_batch', snap.exists() ? 1 : 0, `users/${uid}`);
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`, false);
    return null;
  }
}

export async function sendFriendRequest(
  fromProfile: UserProfile,
  toProfile: UserProfile
): Promise<'sent' | 'accepted'> {
  if (fromProfile.uid === toProfile.uid) {
    throw new Error('You cannot send a friend request to yourself.');
  }
  if (await isUserBlockedBetween(fromProfile.uid, toProfile.uid)) {
    throw new Error('Cannot send friend request because one of you has blocked the other.');
  }
  const friendshipId = makeFriendshipId(fromProfile.uid, toProfile.uid);
  const existingFriend = await getDoc(doc(db, 'friends', friendshipId));
  if (existingFriend.exists()) {
    throw new Error(`You and @${toProfile.username} are already friends.`);
  }

  // If the other user already sent us a pending request, accept it immediately!
  const reverseReqId = `${toProfile.uid}_${fromProfile.uid}`;
  try {
    const reverseSnap = await getDoc(doc(db, 'friendRequests', reverseReqId));
    if (reverseSnap.exists()) {
      const reverseData = reverseSnap.data() as Omit<FriendRequest, 'id'>;
      if (reverseData.status === 'pending') {
        await respondToFriendRequest({ id: reverseSnap.id, ...reverseData }, 'accepted');
        return 'accepted';
      }
    }
  } catch {
    // Non-fatal; proceed with standard outgoing request
  }

  const reqId = `${fromProfile.uid}_${toProfile.uid}`;
  const reqRef = doc(db, 'friendRequests', reqId);

  // Check if an outgoing request document already exists (pending or stale accepted/declined)
  try {
    const existingReq = await getDoc(reqRef);
    if (existingReq.exists()) {
      const existingData = existingReq.data() as Partial<FriendRequest>;
      if (existingData.status === 'pending') {
        throw new Error(`Friend request already sent to @${toProfile.username}.`);
      }
      // Clean up stale declined/previous friendship request so a fresh request can be created
      await deleteDoc(reqRef);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Friend request already sent')) {
      throw err;
    }
  }

  const now = serverTimestamp();
  try {
    await setDoc(reqRef, {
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
    triggerPushRelayBestEffort({ type: 'friend_request', requestId: reqId });
    return 'sent';
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
    return 'sent';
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

function buildDefaultMemberState(
  uid: string,
  role: 'admin' | 'member',
  now: ReturnType<typeof serverTimestamp>,
  overrides?: Partial<{
    pinned: boolean;
    archived: boolean;
    muted: boolean;
    unreadCount: number;
    isTyping: boolean;
  }>
) {
  return {
    uid,
    role,
    pinned: overrides?.pinned ?? false,
    archived: overrides?.archived ?? false,
    muted: overrides?.muted ?? false,
    unreadCount: overrides?.unreadCount ?? 0,
    isTyping: overrides?.isTyping ?? false,
    typingUpdatedAt: now,
    lastReadAt: now,
    joinedAt: now,
  };
}

export async function ensureMemberStateDoc(
  conversationId: string,
  uid: string,
  role: 'admin' | 'member' = 'admin'
): Promise<void> {
  if (!conversationId || !uid) return;
  try {
    const memberRef = doc(db, 'conversations', conversationId, 'members', uid);
    const snap = await getDoc(memberRef);
    if (!snap.exists()) {
      await setDoc(memberRef, buildDefaultMemberState(uid, role, serverTimestamp()));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `conversations/${conversationId}/members/${uid}`,
      false
    );
  }
}

export async function openOrCreateDirectConversation(
  me: UserProfile,
  other: UserProfile
): Promise<string> {
  const convId = makeDirectConversationId(me.uid, other.uid);
  const convRef = doc(db, 'conversations', convId);
  let readDenied = false;

  try {
    const snap = await getDoc(convRef);
    if (snap.exists()) {
      const data = snap.data() as Omit<Conversation, 'id'>;
      const alreadyMember = Boolean(data.memberIds?.includes(me.uid));
      const blocked = await isUserBlockedBetween(me.uid, other.uid);
      if (blocked && !alreadyMember) {
        throw new Error('Cannot open or rejoin chat because one of you has blocked the other.');
      }
      if (blocked && alreadyMember) {
        return convId;
      }

      const batch = writeBatch(db);
      const now = serverTimestamp();
      let needsCommit = false;

      if (!alreadyMember) {
        batch.update(convRef, {
          memberIds: arrayUnion(me.uid),
          adminIds: arrayUnion(me.uid),
          updatedAt: now,
        });
        needsCommit = true;
      }

      const myMemberRef = doc(db, 'conversations', convId, 'members', me.uid);
      const myMemberSnap = await getDoc(myMemberRef);
      if (!myMemberSnap.exists()) {
        batch.set(myMemberRef, buildDefaultMemberState(me.uid, 'admin', now));
        needsCommit = true;
      }

      if (data.memberIds?.includes(other.uid)) {
        const otherMemberRef = doc(db, 'conversations', convId, 'members', other.uid);
        const otherMemberSnap = await getDoc(otherMemberRef);
        if (!otherMemberSnap.exists()) {
          batch.set(otherMemberRef, buildDefaultMemberState(other.uid, 'admin', now));
          needsCommit = true;
        }
      }

      if (needsCommit) {
        await batch.commit();
      }
      return convId;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('blocked')) {
      throw err;
    }
    const code = (err as { code?: string })?.code || '';
    const msg = (err instanceof Error ? err.message : '').toLowerCase();
    if (code === 'permission-denied' || msg.includes('permission') || msg.includes('insufficient')) {
      readDenied = true;
    }
  }

  if (await isUserBlockedBetween(me.uid, other.uid)) {
    throw new Error('Cannot start a conversation because one of you has blocked the other.');
  }

  // If reading dm_{uidA}_{uidB} threw permission-denied, the conversation likely already exists
  // with our UID removed earlier via deleteConversationForUser — safely rejoin while preserving history!
  if (readDenied) {
    try {
      const rejoinBatch = writeBatch(db);
      const now = serverTimestamp();
      rejoinBatch.update(convRef, {
        memberIds: arrayUnion(me.uid),
        adminIds: arrayUnion(me.uid),
        updatedAt: now,
      });
      rejoinBatch.set(
        doc(db, 'conversations', convId, 'members', me.uid),
        buildDefaultMemberState(me.uid, 'admin', now)
      );
      await rejoinBatch.commit();
      return convId;
    } catch (rejoinErr) {
      const code = (rejoinErr as { code?: string })?.code || '';
      if (code !== 'not-found') {
        handleFirestoreError(rejoinErr, OperationType.UPDATE, `conversations/${convId}`);
        return convId;
      }
    }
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

  batch.set(
    doc(db, 'conversations', convId, 'members', me.uid),
    buildDefaultMemberState(me.uid, 'admin', now)
  );

  batch.set(
    doc(db, 'conversations', convId, 'members', other.uid),
    buildDefaultMemberState(other.uid, 'admin', now)
  );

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

export function getConversationLoveNickname(
  conv: Pick<Conversation, 'type' | 'loveMode'> | undefined | null,
  targetUid?: string | null
): string {
  if (!conv || conv.type !== 'direct' || !conv.loveMode?.enabled || !targetUid) return '';
  const raw = conv.loveMode.nicknames?.[targetUid];
  return typeof raw === 'string' ? raw.trim() : '';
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
  if (updates.loveMode !== undefined) {
    const cleanNicknames: Record<string, string> = {};
    if (updates.loveMode.nicknames) {
      for (const [uidKey, nickVal] of Object.entries(updates.loveMode.nicknames).slice(0, 10)) {
        const cleanKey = uidKey.trim().slice(0, 128);
        const cleanVal = typeof nickVal === 'string' ? nickVal.trim().slice(0, 40) : '';
        if (cleanKey && cleanVal) {
          cleanNicknames[cleanKey] = cleanVal;
        }
      }
    }
    payload.loveMode = {
      enabled: Boolean(updates.loveMode.enabled),
      nicknames: cleanNicknames,
      partnerNickname: '',
      myNickname: '',
      relationshipStartDate: (updates.loveMode.relationshipStartDate || '').slice(0, 20),
      anniversaryDate: (updates.loveMode.anniversaryDate || '').slice(0, 20),
      specialDates: (updates.loveMode.specialDates || []).slice(0, 20),
    } satisfies LoveModeConfig;
  }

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

function isNotFoundFirestoreError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = (err instanceof Error ? err.message : '').toLowerCase();
  return code === 'not-found' || msg.includes('no document to update');
}

export async function updateMemberPreferences(
  conversationId: string,
  uid: string,
  updates: Partial<{ pinned: boolean; archived: boolean; muted: boolean; unreadCount: number }>
): Promise<void> {
  const memberRef = doc(db, 'conversations', conversationId, 'members', uid);
  try {
    await updateDoc(memberRef, updates);
  } catch (err) {
    if (isNotFoundFirestoreError(err)) {
      try {
        await setDoc(memberRef, buildDefaultMemberState(uid, 'admin', serverTimestamp(), updates));
        return;
      } catch (createErr) {
        handleFirestoreError(
          createErr,
          OperationType.CREATE,
          `conversations/${conversationId}/members/${uid}`
        );
        return;
      }
    }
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
  const memberRef = doc(db, 'conversations', conversationId, 'members', uid);
  try {
    await updateDoc(memberRef, {
      isTyping,
      typingUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isNotFoundFirestoreError(err)) {
      try {
        await setDoc(
          memberRef,
          buildDefaultMemberState(uid, 'admin', serverTimestamp(), { isTyping })
        );
        return;
      } catch {
        // Ignore non-fatal self-heal failure
      }
    }
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/members/${uid}`,
      false
    );
  }
}

export async function markConversationRead(conversationId: string, uid: string): Promise<boolean> {
  if (!conversationId || !uid) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const memberRef = doc(db, 'conversations', conversationId, 'members', uid);
  try {
    await updateDoc(memberRef, {
      unreadCount: 0,
      lastReadAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if (isNotFoundFirestoreError(err)) {
      try {
        await setDoc(
          memberRef,
          buildDefaultMemberState(uid, 'admin', serverTimestamp(), { unreadCount: 0 })
        );
        return true;
      } catch {
        return false;
      }
    }
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/members/${uid}`,
      false
    );
    return false;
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
  reactionCategory?: QuickReactionCategoryId | null;
  scheduledFor?: Date | null;
  knownMemberIds?: Iterable<string>;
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
            : params.type === 'system'
              ? 'Chat update'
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
    deliveredAt: {},
    readAt: {},
    effect: params.effect || 'none',
    status: isScheduled ? 'scheduled' : 'sent',
    createdAt: now,
    updatedAt: now,
  };

  if (params.replyTo) {
    msgData.replyTo = {
      messageId: params.replyTo.messageId.slice(0, 128),
      senderName: params.replyTo.senderName.slice(0, 60),
      text: formatReplyPreviewText(params.replyTo.text, params.replyTo.type, 200),
      type: params.replyTo.type,
    };
  }
  const validReactionCat = getQuickReactionCategory(params.reactionCategory);
  if (validReactionCat) {
    msgData.reactionCategory = validReactionCat.id;
  }
  if (expiresAt) {
    msgData.expiresAt = expiresAt;
  }
  if (isScheduled && params.scheduledFor) {
    msgData.scheduledFor = Timestamp.fromDate(params.scheduledFor);
  }

  const cachedExisting = confirmedMemberIdsCache.get(params.conversation.id);
  const optimisticKnownSet = new Set<string>(
    cachedExisting || params.conversation.memberIds
  );
  if (params.knownMemberIds) {
    for (const id of params.knownMemberIds) {
      if (id) optimisticKnownSet.add(id);
    }
  }

  const buildBatch = (existingMemberIds: Set<string>) => {
    const b = writeBatch(db);
    b.set(msgRef, msgData);

    if (!isScheduled) {
      b.update(doc(db, 'conversations', params.conversation.id), {
        lastMessageText: previewText.slice(0, VIBE_LIMITS.PREVIEW_TEXT_MAX),
        lastMessageSenderId: params.senderId,
        lastMessageType: params.type,
        lastMessageAt: now,
        updatedAt: now,
      });

      for (const memberUid of params.conversation.memberIds) {
        if (memberUid !== params.senderId) {
          const targetMemberRef = doc(
            db,
            'conversations',
            params.conversation.id,
            'members',
            memberUid
          );
          if (existingMemberIds.has(memberUid)) {
            b.update(targetMemberRef, {
              unreadCount: increment(1),
            });
          } else {
            b.set(
              targetMemberRef,
              buildDefaultMemberState(
                memberUid,
                params.conversation.adminIds?.includes(memberUid) ? 'admin' : 'member',
                now,
                { unreadCount: 1 }
              )
            );
          }
        }
      }
    }
    return b;
  };

  try {
    await buildBatch(optimisticKnownSet).commit();
    if (!isScheduled && !cachedExisting) {
      confirmedMemberIdsCache.set(params.conversation.id, optimisticKnownSet);
    }
    if (!isScheduled && params.type !== 'system' && params.conversation.type !== 'self') {
      triggerPushRelayBestEffort({
        type: 'message',
        conversationId: params.conversation.id,
        messageId: msgRef.id,
      });
    }
    return msgRef.id;
  } catch (err) {
    if (!isScheduled && isNotFoundFirestoreError(err)) {
      try {
        const membersSnap = await getDocs(
          collection(db, 'conversations', params.conversation.id, 'members')
        );
        trackFirestoreRead(
          'members',
          membersSnap.size,
          `conversations/${params.conversation.id}/members:sendHeal`
        );
        const realExisting = new Set<string>();
        membersSnap.forEach((d) => realExisting.add(d.id));
        confirmedMemberIdsCache.set(params.conversation.id, realExisting);
        await buildBatch(realExisting).commit();
        if (params.type !== 'system' && params.conversation.type !== 'self') {
          triggerPushRelayBestEffort({
            type: 'message',
            conversationId: params.conversation.id,
            messageId: msgRef.id,
          });
        }
        return msgRef.id;
      } catch (retryErr) {
        handleFirestoreError(
          retryErr,
          OperationType.CREATE,
          `conversations/${params.conversation.id}/messages`
        );
        return msgRef.id;
      }
    }
    handleFirestoreError(err, OperationType.CREATE, `conversations/${params.conversation.id}/messages`);
    return msgRef.id;
  }
}

export async function dispatchScheduledMessage(
  conversation: Conversation,
  message: Message
): Promise<void> {
  const cachedExisting = confirmedMemberIdsCache.get(conversation.id);
  const optimisticKnownSet = new Set<string>(cachedExisting || conversation.memberIds);
  const now = serverTimestamp();

  const buildBatch = (existingMemberIds: Set<string>) => {
    const b = writeBatch(db);
    b.update(doc(db, 'conversations', conversation.id, 'messages', message.id), {
      status: 'sent',
      updatedAt: now,
    });
    b.update(doc(db, 'conversations', conversation.id), {
      lastMessageText: (message.text || 'Scheduled message').slice(0, VIBE_LIMITS.PREVIEW_TEXT_MAX),
      lastMessageSenderId: message.senderId,
      lastMessageType: message.type,
      lastMessageAt: now,
      updatedAt: now,
    });
    for (const memberUid of conversation.memberIds) {
      if (memberUid !== message.senderId) {
        const targetMemberRef = doc(db, 'conversations', conversation.id, 'members', memberUid);
        if (existingMemberIds.has(memberUid)) {
          b.update(targetMemberRef, {
            unreadCount: increment(1),
          });
        } else {
          b.set(
            targetMemberRef,
            buildDefaultMemberState(
              memberUid,
              conversation.adminIds?.includes(memberUid) ? 'admin' : 'member',
              now,
              { unreadCount: 1 }
            )
          );
        }
      }
    }
    return b;
  };

  try {
    await buildBatch(optimisticKnownSet).commit();
    if (!cachedExisting) {
      confirmedMemberIdsCache.set(conversation.id, optimisticKnownSet);
    }
    if (conversation.type !== 'self' && message.type !== 'system') {
      triggerPushRelayBestEffort({
        type: 'message',
        conversationId: conversation.id,
        messageId: message.id,
      });
    }
  } catch (err) {
    if (isNotFoundFirestoreError(err)) {
      try {
        const membersSnap = await getDocs(collection(db, 'conversations', conversation.id, 'members'));
        trackFirestoreRead(
          'members',
          membersSnap.size,
          `conversations/${conversation.id}/members:scheduledHeal`
        );
        const realExisting = new Set<string>();
        membersSnap.forEach((d) => realExisting.add(d.id));
        confirmedMemberIdsCache.set(conversation.id, realExisting);
        await buildBatch(realExisting).commit();
        if (conversation.type !== 'self' && message.type !== 'system') {
          triggerPushRelayBestEffort({
            type: 'message',
            conversationId: conversation.id,
            messageId: message.id,
          });
        }
        return;
      } catch (retryErr) {
        handleFirestoreError(
          retryErr,
          OperationType.UPDATE,
          `conversations/${conversation.id}/messages/${message.id}`,
          false
        );
        return;
      }
    }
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
  allowReadReceipts: boolean,
  options?: {
    markRead?: boolean;
    excludeDeliveredIds?: Set<string>;
    excludeReadIds?: Set<string>;
    onAcked?: (deliveredIds: string[], readIds: string[]) => void;
  }
): Promise<{ committed: boolean; deliveredIds: string[]; readIds: string[] }> {
  if (!conversationId || !uid || messages.length === 0) {
    return { committed: true, deliveredIds: [], readIds: [] };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { committed: false, deliveredIds: [], readIds: [] };
  }

  const targets = collectPendingReceiptTargets(messages, uid, {
    allowReadReceipts,
    markRead: options?.markRead !== false,
    alreadyAckedDelivered: options?.excludeDeliveredIds,
    alreadyAckedRead: options?.excludeReadIds,
  });
  if (targets.length === 0) {
    return { committed: true, deliveredIds: [], readIds: [] };
  }

  const committedDelivered: string[] = [];
  const committedRead: string[] = [];
  const now = serverTimestamp();

  try {
    for (let i = 0; i < targets.length; i += 400) {
      const chunk = targets.slice(i, i + 400);
      const batch = writeBatch(db);
      const chunkDelivered: string[] = [];
      const chunkRead: string[] = [];

      for (const target of chunk) {
        const updates: Record<string, unknown> = { updatedAt: now };
        if (target.needsDelivered) {
          updates.deliveredTo = arrayUnion(uid);
          updates[`deliveredAt.${uid}`] = now;
          chunkDelivered.push(target.id);
        }
        if (target.needsRead) {
          updates.readBy = arrayUnion(uid);
          updates[`readAt.${uid}`] = now;
          chunkRead.push(target.id);
        }
        batch.update(doc(db, 'conversations', conversationId, 'messages', target.id), updates);
      }

      await batch.commit();
      committedDelivered.push(...chunkDelivered);
      committedRead.push(...chunkRead);
      // Record acknowledgement ONLY AFTER Firestore batch commit succeeds
      options?.onAcked?.(chunkDelivered, chunkRead);
    }
    return {
      committed: true,
      deliveredIds: committedDelivered,
      readIds: committedRead,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/messages`, false);
    return {
      committed: false,
      deliveredIds: committedDelivered,
      readIds: committedRead,
    };
  }
}

/**
 * Called by the recipient's running device when a conversation receives a new message
 * while the user is NOT viewing that chat (or app is backgrounded in memory).
 * Records ONLY `deliveredTo` + `deliveredAt` and NEVER mutates `readBy` or `unreadCount`.
 */
export async function acknowledgeConversationDelivery(
  conversationId: string,
  uid: string,
  options?: { limitCount?: number }
): Promise<boolean> {
  if (!conversationId || !uid) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const limitCount = Math.max(1, Math.min(40, options?.limitCount ?? 15));
  try {
    const snap = await getDocs(
      query(
        collection(db, 'conversations', conversationId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(limitCount)
      )
    );
    trackFirestoreRead(
      'delivery_ack',
      snap.size,
      `conversations/${conversationId}/messages:ack`
    );
    const recentMsgs = snap.docs
      .filter((d) => !d.metadata.hasPendingWrites)
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Message, 'id'>),
      }));
    const res = await markMessagesReadByUser(conversationId, recentMsgs, uid, false, {
      markRead: false,
    });
    return res.committed;
  } catch {
    return false;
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
    trackFirestoreRead('messages', snap.size, `conversations/${conversationId}/messages:older`);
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
  authorName?: string;
  sharedWith: string[];
  editorIds?: string[];
  viewerIds?: string[];
  conversationId?: string;
  spaceId?: string;
  albumName?: string;
  title: string;
  note: string;
  date: string;
  location?: string;
  mediaURL: string;
  coverURL?: string;
  mediaItems?: { id: string; url: string; type: 'image' | 'video'; caption: string }[];
  tags?: string[];
  people?: string[];
  layout?: 'grid' | 'polaroid' | 'editorial' | 'collage';
  bgStyle?: string;
  isFavorite?: boolean;
  privacy?: 'private' | 'shared';
  kind: 'photo' | 'message' | 'milestone';
}): Promise<string> {
  const uniqueShared = Array.from(new Set([params.ownerId, ...params.sharedWith])).slice(0, 50);
  const uniqueEditors = Array.from(new Set(params.editorIds || []))
    .filter((id) => id !== params.ownerId && uniqueShared.includes(id))
    .slice(0, 50);
  const uniqueViewers = uniqueShared
    .filter((id) => id !== params.ownerId && !uniqueEditors.includes(id))
    .slice(0, 50);
  const items = (params.mediaItems || []).slice(0, 20).map((it) => ({
    id: it.id.slice(0, 64),
    url: it.url.slice(0, VIBE_LIMITS.MEDIA_URL_MAX),
    type: it.type === 'video' ? 'video' : 'image',
    caption: (it.caption || '').trim().slice(0, 200),
  }));
  const primaryMedia = (params.coverURL || params.mediaURL || items[0]?.url || '').slice(
    0,
    VIBE_LIMITS.MEDIA_URL_MAX
  );
  const now = serverTimestamp();

  try {
    const ref = await addDoc(collection(db, 'memories'), {
      ownerId: params.ownerId,
      authorName: (params.authorName || '').trim().slice(0, 60),
      sharedWith: uniqueShared,
      editorIds: uniqueEditors,
      viewerIds: uniqueViewers,
      conversationId: (params.conversationId || '').slice(0, 128),
      spaceId: (params.spaceId || '').slice(0, 128),
      albumName: (params.albumName || '').trim().slice(0, 60),
      title: params.title.trim().slice(0, VIBE_LIMITS.MEMORY_TITLE_MAX),
      note: params.note.trim().slice(0, VIBE_LIMITS.MEMORY_NOTE_MAX),
      date: params.date.slice(0, 20),
      location: (params.location || '').trim().slice(0, VIBE_LIMITS.MEMORY_LOCATION_MAX),
      mediaURL: primaryMedia,
      coverURL: primaryMedia,
      mediaItems: items,
      tags: (params.tags || [])
        .map((t) => t.trim().toLowerCase().slice(0, 28))
        .filter(Boolean)
        .slice(0, 15),
      people: (params.people || []).map((p) => p.trim().slice(0, 60)).filter(Boolean).slice(0, 25),
      layout: params.layout || 'editorial',
      bgStyle: (params.bgStyle || 'default').slice(0, 40),
      isFavorite: Boolean(params.isFavorite),
      privacy: params.privacy || (uniqueShared.length > 1 ? 'shared' : 'private'),
      shareCode: '',
      reactions: {},
      kind: params.kind,
      createdAt: now,
      updatedAt: now,
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'memories');
    return '';
  }
}

export async function updateMemory(
  memoryId: string,
  updates: {
    title?: string;
    note?: string;
    date?: string;
    location?: string;
    mediaURL?: string;
    coverURL?: string;
    mediaItems?: { id: string; url: string; type: 'image' | 'video'; caption: string }[];
    kind?: 'photo' | 'message' | 'milestone';
    tags?: string[];
    people?: string[];
    layout?: 'grid' | 'polaroid' | 'editorial' | 'collage';
    bgStyle?: string;
    isFavorite?: boolean;
    albumName?: string;
    spaceId?: string;
  }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, VIBE_LIMITS.MEMORY_TITLE_MAX);
  }
  if (updates.note !== undefined) {
    payload.note = updates.note.trim().slice(0, VIBE_LIMITS.MEMORY_NOTE_MAX);
  }
  if (updates.date !== undefined) payload.date = updates.date.slice(0, 20);
  if (updates.location !== undefined) {
    payload.location = updates.location.trim().slice(0, VIBE_LIMITS.MEMORY_LOCATION_MAX);
  }
  if (updates.mediaItems !== undefined) {
    const cleanItems = updates.mediaItems.slice(0, 20).map((it) => ({
      id: it.id.slice(0, 64),
      url: it.url.slice(0, VIBE_LIMITS.MEDIA_URL_MAX),
      type: it.type === 'video' ? 'video' : 'image',
      caption: (it.caption || '').trim().slice(0, 200),
    }));
    payload.mediaItems = cleanItems;
    const primary = (updates.coverURL || updates.mediaURL || cleanItems[0]?.url || '').slice(
      0,
      VIBE_LIMITS.MEDIA_URL_MAX
    );
    payload.mediaURL = primary;
    payload.coverURL = primary;
  } else {
    if (updates.mediaURL !== undefined) {
      payload.mediaURL = updates.mediaURL.slice(0, VIBE_LIMITS.MEDIA_URL_MAX);
    }
    if (updates.coverURL !== undefined) {
      payload.coverURL = updates.coverURL.slice(0, VIBE_LIMITS.MEDIA_URL_MAX);
    }
  }
  if (updates.kind !== undefined) payload.kind = updates.kind;
  if (updates.tags !== undefined) {
    payload.tags = updates.tags
      .map((t) => t.trim().toLowerCase().slice(0, 28))
      .filter(Boolean)
      .slice(0, 15);
  }
  if (updates.people !== undefined) {
    payload.people = updates.people.map((p) => p.trim().slice(0, 60)).filter(Boolean).slice(0, 25);
  }
  if (updates.layout !== undefined) payload.layout = updates.layout;
  if (updates.bgStyle !== undefined) payload.bgStyle = updates.bgStyle.slice(0, 40);
  if (updates.isFavorite !== undefined) payload.isFavorite = updates.isFavorite;
  if (updates.albumName !== undefined) payload.albumName = updates.albumName.trim().slice(0, 60);
  if (updates.spaceId !== undefined) payload.spaceId = updates.spaceId.slice(0, 128);

  try {
    await updateDoc(doc(db, 'memories', memoryId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `memories/${memoryId}`);
  }
}

export async function updateMemorySharing(params: {
  memoryId: string;
  ownerId: string;
  editorIds: string[];
  viewerIds: string[];
  privacy: 'private' | 'shared';
  shareCode?: string;
}): Promise<void> {
  const cleanEditors = Array.from(new Set(params.editorIds))
    .filter((id) => id && id !== params.ownerId)
    .slice(0, 49);
  const cleanViewers = Array.from(new Set(params.viewerIds))
    .filter((id) => id && id !== params.ownerId && !cleanEditors.includes(id))
    .slice(0, 49);
  const sharedWith =
    params.privacy === 'private'
      ? [params.ownerId]
      : Array.from(new Set([params.ownerId, ...cleanEditors, ...cleanViewers])).slice(0, 50);

  try {
    await updateDoc(doc(db, 'memories', params.memoryId), {
      sharedWith,
      editorIds: params.privacy === 'private' ? [] : cleanEditors,
      viewerIds: params.privacy === 'private' ? [] : cleanViewers,
      privacy: params.privacy,
      shareCode: (params.shareCode || '').slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `memories/${params.memoryId}`);
  }
}

export async function toggleMemoryReaction(
  memory: MemoryItem,
  emoji: string,
  uid: string
): Promise<void> {
  const nextReactions: Record<string, string[]> = { ...(memory.reactions || {}) };
  const current = nextReactions[emoji] || [];
  if (current.includes(uid)) {
    const filtered = current.filter((id) => id !== uid);
    if (filtered.length === 0) delete nextReactions[emoji];
    else nextReactions[emoji] = filtered;
  } else {
    nextReactions[emoji] = [...current, uid].slice(0, 50);
  }

  try {
    await updateDoc(doc(db, 'memories', memory.id), {
      reactions: nextReactions,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `memories/${memory.id}`);
  }
}

export async function addMemoryComment(params: {
  memoryId: string;
  author: UserProfile;
  text: string;
}): Promise<void> {
  const clean = params.text.trim().slice(0, VIBE_LIMITS.MEMORY_COMMENT_MAX);
  if (!clean) return;
  try {
    await addDoc(collection(db, 'memories', params.memoryId, 'comments'), {
      memoryId: params.memoryId,
      authorId: params.author.uid,
      authorName: params.author.displayName.slice(0, 60),
      authorPhotoURL: params.author.photoURL.slice(0, 1000),
      text: clean,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `memories/${params.memoryId}/comments`);
  }
}

export async function deleteMemoryComment(memoryId: string, commentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'memories', memoryId, 'comments', commentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `memories/${memoryId}/comments/${commentId}`);
  }
}

export async function deleteMemory(memoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'memories', memoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `memories/${memoryId}`);
  }
}

// ============================================================================
// Combined Collaborative Memory Spaces (e.g., "Us ❤️")
// ============================================================================

export async function createMemorySpace(params: {
  owner: UserProfile;
  name: string;
  description: string;
  coverURL: string;
  editorIds: string[];
  viewerIds: string[];
  albums?: string[];
}): Promise<string> {
  const cleanEditors = Array.from(new Set(params.editorIds))
    .filter((id) => id && id !== params.owner.uid)
    .slice(0, 49);
  const cleanViewers = Array.from(new Set(params.viewerIds))
    .filter((id) => id && id !== params.owner.uid && !cleanEditors.includes(id))
    .slice(0, 49);
  const memberIds = Array.from(new Set([params.owner.uid, ...cleanEditors, ...cleanViewers])).slice(
    0,
    50
  );
  const memberRoles: Record<string, 'owner' | 'editor' | 'viewer'> = {
    [params.owner.uid]: 'owner',
  };
  cleanEditors.forEach((id) => {
    memberRoles[id] = 'editor';
  });
  cleanViewers.forEach((id) => {
    memberRoles[id] = 'viewer';
  });

  const inviteCode = `VIBE-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const now = serverTimestamp();

  try {
    const ref = await addDoc(collection(db, 'memorySpaces'), {
      name: params.name.trim().slice(0, VIBE_LIMITS.SPACE_NAME_MAX),
      description: params.description.trim().slice(0, VIBE_LIMITS.SPACE_DESC_MAX),
      coverURL: params.coverURL.slice(0, VIBE_LIMITS.MEDIA_URL_MAX),
      ownerId: params.owner.uid,
      memberIds,
      editorIds: cleanEditors,
      viewerIds: cleanViewers,
      memberRoles,
      albums: (params.albums || ['Highlights']).slice(0, 30),
      inviteCode,
      createdAt: now,
      updatedAt: now,
    });
    await logSpaceActivity({
      spaceId: ref.id,
      actor: params.owner,
      action: 'created this memory space',
      targetTitle: params.name.trim().slice(0, 60),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'memorySpaces');
    return '';
  }
}

export async function updateMemorySpace(
  spaceId: string,
  updates: {
    name?: string;
    description?: string;
    coverURL?: string;
    ownerId?: string;
    editorIds?: string[];
    viewerIds?: string[];
    albums?: string[];
  }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    payload.name = updates.name.trim().slice(0, VIBE_LIMITS.SPACE_NAME_MAX);
  }
  if (updates.description !== undefined) {
    payload.description = updates.description.trim().slice(0, VIBE_LIMITS.SPACE_DESC_MAX);
  }
  if (updates.coverURL !== undefined) {
    payload.coverURL = updates.coverURL.slice(0, VIBE_LIMITS.MEDIA_URL_MAX);
  }
  if (updates.albums !== undefined) {
    payload.albums = Array.from(new Set(updates.albums.map((a) => a.trim().slice(0, 50)).filter(Boolean))).slice(
      0,
      30
    );
  }
  if (updates.ownerId && (updates.editorIds !== undefined || updates.viewerIds !== undefined)) {
    const cleanEditors = Array.from(new Set(updates.editorIds || []))
      .filter((id) => id && id !== updates.ownerId)
      .slice(0, 49);
    const cleanViewers = Array.from(new Set(updates.viewerIds || []))
      .filter((id) => id && id !== updates.ownerId && !cleanEditors.includes(id))
      .slice(0, 49);
    const memberIds = Array.from(
      new Set([updates.ownerId, ...cleanEditors, ...cleanViewers])
    ).slice(0, 50);
    const memberRoles: Record<string, 'owner' | 'editor' | 'viewer'> = {
      [updates.ownerId]: 'owner',
    };
    cleanEditors.forEach((id) => {
      memberRoles[id] = 'editor';
    });
    cleanViewers.forEach((id) => {
      memberRoles[id] = 'viewer';
    });
    payload.memberIds = memberIds;
    payload.editorIds = cleanEditors;
    payload.viewerIds = cleanViewers;
    payload.memberRoles = memberRoles;
  }

  try {
    await updateDoc(doc(db, 'memorySpaces', spaceId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `memorySpaces/${spaceId}`);
  }
}

export async function leaveMemorySpace(
  space: {
    id: string;
    ownerId: string;
    memberIds: string[];
    editorIds: string[];
    viewerIds: string[];
    memberRoles: Record<string, 'owner' | 'editor' | 'viewer'>;
  },
  uid: string
): Promise<void> {
  if (space.ownerId === uid) return;
  const nextMembers = space.memberIds.filter((id) => id !== uid);
  const nextEditors = space.editorIds.filter((id) => id !== uid);
  const nextViewers = space.viewerIds.filter((id) => id !== uid);
  const nextRoles = { ...space.memberRoles };
  delete nextRoles[uid];
  try {
    await updateDoc(doc(db, 'memorySpaces', space.id), {
      memberIds: nextMembers,
      editorIds: nextEditors,
      viewerIds: nextViewers,
      memberRoles: nextRoles,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `memorySpaces/${space.id}`);
  }
}

export async function deleteMemorySpace(spaceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'memorySpaces', spaceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `memorySpaces/${spaceId}`);
  }
}

export async function logSpaceActivity(params: {
  spaceId: string;
  actor: UserProfile;
  action: string;
  targetTitle?: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'memorySpaces', params.spaceId, 'activities'), {
      spaceId: params.spaceId,
      actorId: params.actor.uid,
      actorName: params.actor.displayName.slice(0, 60),
      action: params.action.slice(0, 120),
      targetTitle: (params.targetTitle || '').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `memorySpaces/${params.spaceId}/activities`, false);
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

/**
 * STRICT PRIVACY: Records a deduplicated non-owner view ONLY inside
 * /statuses/{statusId}/views/{viewerId} (never mutating the publicly readable parent status doc).
 * Firestore rules restrict listing /views strictly to the status owner.
 */
export async function markStatusViewed(
  statusId: string,
  authorId: string,
  viewer: UserProfile
): Promise<void> {
  if (!statusId || !viewer?.uid || viewer.uid === authorId) {
    return;
  }
  const viewRef = doc(db, 'statuses', statusId, 'views', viewer.uid);

  try {
    const existingView = await getDoc(viewRef);
    if (existingView.exists()) {
      return;
    }
    await setDoc(viewRef, {
      viewerId: viewer.uid,
      displayName: (viewer.displayName || viewer.username || 'VIBE User').slice(0, 50),
      username: sanitizeUsername(viewer.username || 'user').padEnd(3, '_'),
      photoURL: (viewer.photoURL || '').slice(0, 1000),
      viewedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `statuses/${statusId}/views/${viewer.uid}`, false);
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

export async function fetchUserProfilesWithStatus(uids: string[]): Promise<{
  profiles: Record<string, UserProfile>;
  missingUids: string[];
}> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  const profiles: Record<string, UserProfile> = {};
  const missingUids: string[] = [];

  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    await Promise.all(
      chunk.map(async (targetUid) => {
        try {
          const snap = await getDoc(doc(db, 'users', targetUid));
          trackFirestoreRead('profiles_batch', snap.exists() ? 1 : 0, `users/${targetUid}`);
          if (snap.exists()) {
            profiles[targetUid] = snap.data() as UserProfile;
          } else {
            missingUids.push(targetUid);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${targetUid}`, false);
        }
      })
    );
  }

  return { profiles, missingUids };
}

export async function fetchUserProfilesBatch(uids: string[]): Promise<Record<string, UserProfile>> {
  const { profiles } = await fetchUserProfilesWithStatus(uids);
  return profiles;
}

export type { StarredMessage, MemoryItem, DailyStatus, StatusViewRecord, ReferralRecord };
