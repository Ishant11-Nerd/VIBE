import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { applyThemeToDocument, DEFAULT_CUSTOM_THEME, ThemePalette } from '../lib/themes';
import { playNotificationChime, triggerHaptic } from '../lib/media';
import { fetchUserProfilesBatch, updatePresence, updatePrivateSettings } from '../lib/vibeService';
import {
  CallSession,
  ColorMode,
  Conversation,
  ConversationMember,
  CustomThemeConfig,
  DailyStatus,
  FontFamilyId,
  FriendRequest,
  Friendship,
  MemoryItem,
  StarredMessage,
  ThemeId,
  UserPrivateSettings,
  UserProfile,
} from '../types/vibe';

interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'success' | 'error' | 'love';
}

interface VibeContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  profileLoaded: boolean;
  settings: UserPrivateSettings | null;
  conversations: Conversation[];
  memberStates: Record<string, ConversationMember>;
  profilesCache: Record<string, UserProfile>;
  friends: Friendship[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  starredMessages: StarredMessage[];
  memories: MemoryItem[];
  statuses: DailyStatus[];
  incomingCall: CallSession | null;
  activePalette: ThemePalette;
  activeThemeId: ThemeId;
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => Promise<void>;
  toggleColorMode: () => Promise<void>;
  activeThemeOverride: ThemeId | null;
  setActiveThemeOverride: (id: ThemeId | null) => void;
  ensureProfilesLoaded: (uids: string[]) => Promise<void>;
  notify: (message: string, tone?: ToastItem['tone']) => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  logout: () => Promise<void>;
  inviteUsername: string | null;
  clearInviteUsername: () => void;
}

const VibeContext = createContext<VibeContextValue | null>(null);

export const VibeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [settings, setSettings] = useState<UserPrivateSettings | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [memberStates, setMemberStates] = useState<Record<string, ConversationMember>>({});
  const [profilesCache, setProfilesCache] = useState<Record<string, UserProfile>>({});
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [starredMessages, setStarredMessages] = useState<StarredMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [statuses, setStatuses] = useState<DailyStatus[]>([]);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [activeThemeOverride, setActiveThemeOverride] = useState<ThemeId | null>(null);
  const [localColorMode, setLocalColorMode] = useState<ColorMode>(() => {
    try {
      const saved = localStorage.getItem('vibe_color_mode');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [inviteUsername, setInviteUsername] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite')?.trim().toLowerCase() || null;
  });

  const profilesCacheRef = useRef<Record<string, UserProfile>>({});
  profilesCacheRef.current = profilesCache;
  const lastConvTimestampRef = useRef<Record<string, number>>({});

  const notify = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearInviteUsername = useCallback(() => {
    setInviteUsername(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const ensureProfilesLoaded = useCallback(async (uids: string[]) => {
    const missing = uids.filter((u) => u && !profilesCacheRef.current[u]);
    if (missing.length === 0) return;
    const fetched = await fetchUserProfilesBatch(missing);
    if (Object.keys(fetched).length > 0) {
      setProfilesCache((prev) => ({ ...prev, ...fetched }));
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProfileLoaded(true);
        setSettings(null);
        setConversations([]);
        setMemberStates({});
        setFriends([]);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setStarredMessages([]);
        setMemories([]);
        setStatuses([]);
        setIncomingCall(null);
      } else {
        setProfileLoaded(false);
      }
    });
    return unsub;
  }, []);

  const uid = firebaseUser?.uid;
  const isVerified = firebaseUser?.emailVerified === true;

  // Profile & private settings listeners
  useEffect(() => {
    if (!authReady || !uid || !isVerified) {
      if (authReady && uid && !isVerified) setProfileLoaded(true);
      return;
    }

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          setProfilesCache((prev) => ({ ...prev, [uid]: data }));
        } else {
          setProfile(null);
        }
        setProfileLoaded(true);
      },
      (err) => {
        setProfileLoaded(true);
        handleFirestoreError(err, OperationType.GET, `users/${uid}`, false);
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'private', 'settings'),
      (snap) => {
        if (snap.exists()) {
          const s = snap.data() as UserPrivateSettings;
          setSettings(s);
          if (s.mode === 'light' || s.mode === 'dark') {
            setLocalColorMode(s.mode);
            try {
              localStorage.setItem('vibe_color_mode', s.mode);
            } catch {
              // Ignore storage quota errors
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/settings`, false)
    );

    return () => {
      unsubProfile();
      unsubSettings();
    };
  }, [authReady, uid, isVerified]);

  // Presence lifecycle
  useEffect(() => {
    if (!uid || !profile) return;
    void updatePresence(uid, true);

    const handleVisibility = () => {
      void updatePresence(uid, document.visibilityState === 'visible');
    };
    const handleUnload = () => {
      void updatePresence(uid, false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [uid, !!profile]);

  // Apply real global + per-chat theme to document
  const effectiveThemeId: ThemeId = activeThemeOverride || settings?.activeThemeId || 'default';
  const effectiveMode: ColorMode = settings?.mode || localColorMode;
  const effectiveFont: FontFamilyId = settings?.fontFamily || 'jakarta';
  const effectiveCustom: CustomThemeConfig = settings?.customTheme || DEFAULT_CUSTOM_THEME;

  const setColorMode = useCallback(
    async (nextMode: ColorMode) => {
      setLocalColorMode(nextMode);
      try {
        localStorage.setItem('vibe_color_mode', nextMode);
      } catch {
        // Ignore storage quota errors
      }
      if (uid && profile) {
        await updatePrivateSettings(uid, { mode: nextMode });
      }
    },
    [uid, profile]
  );

  const toggleColorMode = useCallback(async () => {
    const next: ColorMode = effectiveMode === 'dark' ? 'light' : 'dark';
    await setColorMode(next);
  }, [effectiveMode, setColorMode]);

  const activePalette = useMemo(
    () => applyThemeToDocument(effectiveThemeId, effectiveMode, effectiveFont, effectiveCustom),
    [effectiveThemeId, effectiveMode, effectiveFont, effectiveCustom]
  );

  // Conversations listener
  useEffect(() => {
    if (!authReady || !uid || !profile) return;

    const q = query(
      collection(db, 'conversations'),
      where('memberIds', 'array-contains', uid),
      orderBy('lastMessageAt', 'desc'),
      limit(50)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Conversation[] = [];
        const allMemberUids: string[] = [];
        snap.forEach((d) => {
          const conv = { id: d.id, ...(d.data() as Omit<Conversation, 'id'>) };
          list.push(conv);
          conv.memberIds.forEach((m) => allMemberUids.push(m));

          // Sound/browser notification for newly received messages
          const msgMs = conv.lastMessageAt?.toMillis?.() || 0;
          const prevMs = lastConvTimestampRef.current[conv.id];
          if (prevMs !== undefined && msgMs > prevMs && conv.lastMessageSenderId !== uid) {
            const memberState = memberStates[conv.id];
            if (!memberState?.muted && settings?.notificationsEnabled !== false) {
              const isLove = conv.themeId === 'love' || conv.loveMode?.enabled || conv.lastMessageType === 'love';
              if (settings?.soundEnabled !== false) {
                playNotificationChime(isLove && settings?.loveSoundEnabled !== false ? 'love' : 'message');
              }
              if (settings?.vibrationEnabled !== false) {
                triggerHaptic(isLove ? [40, 50, 40] : 30);
              }
              if (
                document.visibilityState === 'hidden' &&
                'Notification' in window &&
                Notification.permission === 'granted'
              ) {
                const body =
                  settings?.showMessagePreview !== false
                    ? conv.lastMessageText
                    : 'New message on VIBE';
                new Notification(conv.name || 'New message on VIBE', {
                  body,
                  icon: '/pwa-192x192.png',
                });
              }
            }
          }
          lastConvTimestampRef.current[conv.id] = msgMs;
        });

        setConversations(list);
        void ensureProfilesLoaded(allMemberUids);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations', false)
    );

    return unsub;
  }, [authReady, uid, !!profile, ensureProfilesLoaded, settings?.notificationsEnabled, settings?.soundEnabled, settings?.vibrationEnabled, settings?.loveSoundEnabled, settings?.showMessagePreview]);

  // Subscribe to current user's member state for each conversation (pinned/archived/muted/unread)
  useEffect(() => {
    if (!uid || conversations.length === 0) return;
    const unsubs = conversations.slice(0, 30).map((conv) =>
      onSnapshot(
        doc(db, 'conversations', conv.id, 'members', uid),
        (snap) => {
          if (snap.exists()) {
            setMemberStates((prev) => ({
              ...prev,
              [conv.id]: snap.data() as ConversationMember,
            }));
          }
        },
        (err) =>
          handleFirestoreError(
            err,
            OperationType.GET,
            `conversations/${conv.id}/members/${uid}`,
            false
          )
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [uid, conversations.map((c) => c.id).join(',')]);

  // Friends, friend requests, starred messages, memories, statuses, incoming calls
  useEffect(() => {
    if (!authReady || !uid || !profile) return;

    const unsubFriends = onSnapshot(
      query(collection(db, 'friends'), where('uids', 'array-contains', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Friendship, 'id'>) }));
        setFriends(list);
        const otherUids = list.map((f) => (f.userA === uid ? f.userB : f.userA));
        void ensureProfilesLoaded(otherUids);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friends', false)
    );

    const unsubInReq = onSnapshot(
      query(
        collection(db, 'friendRequests'),
        where('toUid', '==', uid),
        where('status', '==', 'pending'),
        limit(30)
      ),
      (snap) => {
        setIncomingRequests(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests', false)
    );

    const unsubOutReq = onSnapshot(
      query(
        collection(db, 'friendRequests'),
        where('fromUid', '==', uid),
        where('status', '==', 'pending'),
        limit(30)
      ),
      (snap) => {
        setOutgoingRequests(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests', false)
    );

    const unsubStarred = onSnapshot(
      query(
        collection(db, 'users', uid, 'starredMessages'),
        orderBy('starredAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        setStarredMessages(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StarredMessage, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/starredMessages`, false)
    );

    const unsubMemories = onSnapshot(
      query(
        collection(db, 'memories'),
        where('sharedWith', 'array-contains', uid),
        orderBy('createdAt', 'desc'),
        limit(60)
      ),
      (snap) => {
        setMemories(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memories', false)
    );

    const unsubStatuses = onSnapshot(
      query(
        collection(db, 'statuses'),
        where('visibleTo', 'array-contains', uid),
        orderBy('createdAt', 'desc'),
        limit(40)
      ),
      (snap) => {
        const nowMs = Date.now();
        const active = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyStatus, 'id'>) }))
          .filter((s) => !s.expiresAt || s.expiresAt.toMillis() > nowMs);
        setStatuses(active);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'statuses', false)
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'calls'),
        where('calleeId', '==', uid),
        where('status', '==', 'ringing'),
        limit(5)
      ),
      (snap) => {
        if (snap.empty) {
          setIncomingCall(null);
        } else {
          const first = snap.docs[0];
          const call = { id: first.id, ...(first.data() as Omit<CallSession, 'id'>) };
          setIncomingCall(call);
          if (settings?.soundEnabled !== false) playNotificationChime('call');
          if (settings?.vibrationEnabled !== false) triggerHaptic([120, 80, 120]);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls', false)
    );

    return () => {
      unsubFriends();
      unsubInReq();
      unsubOutReq();
      unsubStarred();
      unsubMemories();
      unsubStatuses();
      unsubCalls();
    };
  }, [authReady, uid, !!profile, ensureProfilesLoaded, settings?.soundEnabled, settings?.vibrationEnabled]);

  const logout = useCallback(async () => {
    if (uid) {
      await updatePresence(uid, false);
    }
    setActiveThemeOverride(null);
    await signOut(auth);
  }, [uid]);

  return (
    <VibeContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        profileLoaded,
        settings,
        conversations,
        memberStates,
        profilesCache,
        friends,
        incomingRequests,
        outgoingRequests,
        starredMessages,
        memories,
        statuses,
        incomingCall,
        activePalette,
        activeThemeId: effectiveThemeId,
        colorMode: effectiveMode,
        setColorMode,
        toggleColorMode,
        activeThemeOverride,
        setActiveThemeOverride,
        ensureProfilesLoaded,
        notify,
        toasts,
        dismissToast,
        logout,
        inviteUsername,
        clearInviteUsername,
      }}
    >
      {children}
    </VibeContext.Provider>
  );
};

export function useVibe(): VibeContextValue {
  const ctx = useContext(VibeContext);
  if (!ctx) throw new Error('useVibe must be used within VibeProvider');
  return ctx;
}
