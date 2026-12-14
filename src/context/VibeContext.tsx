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
import { auth, db, firebaseProjectConfig, handleFirestoreError, OperationType } from '../lib/firebase';
import { isSessionRevocationError } from '../lib/authHelpers';
import { clearNativeAuthState } from '../lib/nativeAuth';
import {
  applyThemeToDocument,
  DEFAULT_CUSTOM_THEME,
  DEFAULT_TYPOGRAPHY,
  resolveColorMode,
  resolveTypography,
  ThemePalette,
} from '../lib/themes';
import { playNotificationChime, triggerHaptic } from '../lib/media';
import {
  dismissIncomingCallAlert,
  sendAppNotification,
  showIncomingCallAlert,
} from '../lib/notifications';
import {
  fetchUserProfilesBatch,
  sendPresenceKeepalive,
  updatePresence,
  updatePrivateSettings,
} from '../lib/vibeService';
import {
  CallSession,
  ColorMode,
  Conversation,
  ConversationMember,
  CustomThemeConfig,
  DailyStatus,
  FontFamilyId,
  FontSizeScale,
  FriendRequest,
  Friendship,
  MemoryItem,
  MemorySpace,
  ResolvedColorMode,
  StarredMessage,
  ThemeId,
  TypographyConfig,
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
  presenceNow: number;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  friends: Friendship[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  starredMessages: StarredMessage[];
  memories: MemoryItem[];
  memorySpaces: MemorySpace[];
  statuses: DailyStatus[];
  seenStatusIds: string[];
  markLocalStatusSeen: (statusId: string) => void;
  incomingCall: CallSession | null;
  activePalette: ThemePalette;
  activeTypography: TypographyConfig;
  activeThemeId: ThemeId;
  colorMode: ColorMode;
  resolvedColorMode: ResolvedColorMode;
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
  const [presenceNow, setPresenceNow] = useState<number>(() => Date.now());
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [starredMessages, setStarredMessages] = useState<StarredMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [memorySpaces, setMemorySpaces] = useState<MemorySpace[]>([]);
  const [statuses, setStatuses] = useState<DailyStatus[]>([]);
  const [seenStatusIds, setSeenStatusIds] = useState<string[]>([]);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [activeThemeOverride, setActiveThemeOverride] = useState<ThemeId | null>(null);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [localColorMode, setLocalColorMode] = useState<ColorMode>(() => {
    try {
      const saved = localStorage.getItem('vibe_color_mode');
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
      return 'dark';
    } catch {
      return 'dark';
    }
  });
  const [localThemeId, setLocalThemeId] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem('vibe_theme_id') as ThemeId | null;
      const valid: ThemeId[] = [
        'default',
        'love',
        'midnight',
        'ocean',
        'sunset',
        'forest',
        'lavender',
        'minimal',
        'cyberpunk',
        'custom',
      ];
      return saved && valid.includes(saved) ? saved : 'default';
    } catch {
      return 'default';
    }
  });
  const [localFontFamily, setLocalFontFamily] = useState<FontFamilyId>(() => {
    try {
      const saved = localStorage.getItem('vibe_font_family') as FontFamilyId | null;
      const valid: FontFamilyId[] = [
        'jakarta',
        'dm',
        'manrope',
        'noto',
        'outfit',
        'bricolage',
        'fraunces',
        'lora',
        'jetbrains',
      ];
      return saved && valid.includes(saved) ? saved : 'jakarta';
    } catch {
      return 'jakarta';
    }
  });
  const [localFontSize, setLocalFontSize] = useState<FontSizeScale>(() => {
    try {
      const saved = localStorage.getItem('vibe_font_size') as FontSizeScale | null;
      if (saved === 'sm' || saved === 'md' || saved === 'lg' || saved === 'xl') return saved;
      return 'md';
    } catch {
      return 'md';
    }
  });
  const [localTypography, setLocalTypography] = useState<TypographyConfig>(() => {
    try {
      const raw = localStorage.getItem('vibe_typography');
      if (raw) {
        return resolveTypography(JSON.parse(raw) as Partial<TypographyConfig>);
      }
    } catch {
      // Ignore malformed cached typography
    }
    return DEFAULT_TYPOGRAPHY;
  });
  const [localCustomTheme, setLocalCustomTheme] = useState<CustomThemeConfig>(() => {
    try {
      const raw = localStorage.getItem('vibe_custom_theme');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CustomThemeConfig>;
        return { ...DEFAULT_CUSTOM_THEME, ...parsed };
      }
    } catch {
      // Ignore malformed cached custom theme
    }
    return DEFAULT_CUSTOM_THEME;
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [inviteUsername, setInviteUsername] = useState<string | null>(() => {
    const parseInviteFromWindow = (): string | null => {
      try {
        const params = new URLSearchParams(window.location.search);
        const fromQuery = params.get('invite')?.trim().toLowerCase().replace(/^@+/, '');
        if (fromQuery) return fromQuery;

        if (window.location.hash) {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const fromHash = hashParams.get('invite')?.trim().toLowerCase().replace(/^@+/, '');
          if (fromHash) return fromHash;
        }

        const pathMatch = window.location.pathname.match(/^\/invite\/([a-zA-Z0-9_@.-]+)/i);
        if (pathMatch?.[1]) return pathMatch[1].trim().toLowerCase().replace(/^@+/, '');
      } catch {
        // ignore URL parsing errors
      }
      return null;
    };

    const fromUrl = parseInviteFromWindow();
    if (fromUrl) {
      try {
        localStorage.setItem('vibe_pending_invite', fromUrl);
      } catch {
        // ignore storage errors
      }
      return fromUrl;
    }

    try {
      const bridge = (window as unknown as { VibeAndroidBridge?: { consumePendingInviteUsername?: () => string } })
        .VibeAndroidBridge;
      const fromNative = bridge?.consumePendingInviteUsername?.()?.trim().toLowerCase().replace(/^@+/, '');
      if (fromNative) {
        localStorage.setItem('vibe_pending_invite', fromNative);
        return fromNative;
      }
      const saved = localStorage.getItem('vibe_pending_invite')?.trim().toLowerCase().replace(/^@+/, '');
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
    return null;
  });

  // Listen for Android native deep-link invite intents (com.vibe.messaging://invite/<username>)
  useEffect(() => {
    const onNativeInvite = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      const bridge = (window as unknown as { VibeAndroidBridge?: { consumePendingInviteUsername?: () => string } })
        .VibeAndroidBridge;
      const raw = (typeof detail === 'string' && detail) || bridge?.consumePendingInviteUsername?.() || '';
      const clean = raw.trim().toLowerCase().replace(/^@+/, '');
      if (!clean) return;
      try {
        localStorage.setItem('vibe_pending_invite', clean);
      } catch {
        // ignore
      }
      setInviteUsername(clean);
    };
    window.addEventListener('vibe-native-invite', onNativeInvite);
    return () => window.removeEventListener('vibe-native-invite', onNativeInvite);
  }, []);

  // Stable refs prevent Firestore listener tear-down when preferences change
  const settingsRef = useRef<UserPrivateSettings | null>(null);
  settingsRef.current = settings;
  const profilesCacheRef = useRef<Record<string, UserProfile>>({});
  profilesCacheRef.current = profilesCache;
  const memberStatesRef = useRef<Record<string, ConversationMember>>({});
  memberStatesRef.current = memberStates;
  const activeConversationIdRef = useRef<string | null>(null);
  activeConversationIdRef.current = activeConversationId;
  const lastConvTimestampRef = useRef<Record<string, number>>({});
  const seenStatusIdsRef = useRef<Set<string> | null>(null);
  const seenRequestIdsRef = useRef<Set<string> | null>(null);
  const presenceTokenRef = useRef<string | null>(null);
  const lastAlertedCallIdRef = useRef<string | null>(null);
  const wasOfflineRef = useRef<boolean>(false);

  const notify = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearInviteUsername = useCallback(() => {
    setInviteUsername(null);
    try {
      localStorage.removeItem('vibe_pending_invite');
    } catch {
      // ignore
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      if (/^\/invite\//i.test(url.pathname)) {
        url.pathname = '/';
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  }, []);

  const ensureProfilesLoaded = useCallback(async (uids: string[]) => {
    const missing = uids.filter((u) => u && !profilesCacheRef.current[u]);
    if (missing.length === 0) return;
    const fetched = await fetchUserProfilesBatch(missing);
    if (Object.keys(fetched).length > 0) {
      setProfilesCache((prev) => ({ ...prev, ...fetched }));
    }
  }, []);

  // Listen to OS dark/light mode changes for 'system' color mode
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  // Graceful network reconnection feedback
  useEffect(() => {
    const onOffline = () => {
      wasOfflineRef.current = true;
    };
    const onOnline = () => {
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        notify('Back online — syncing messages', 'success');
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [notify]);

  const lastUidRef = useRef<string | null>(null);

  const resetAccountState = useCallback(() => {
    setProfile(null);
    setSettings(null);
    setConversations([]);
    setMemberStates({});
    setProfilesCache({});
    setActiveConversationId(null);
    setFriends([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setStarredMessages([]);
    setMemories([]);
    setMemorySpaces([]);
    setStatuses([]);
    setSeenStatusIds([]);
    setIncomingCall(null);
    setActiveThemeOverride(null);
    lastConvTimestampRef.current = {};
    seenStatusIdsRef.current = null;
    seenRequestIdsRef.current = null;
    presenceTokenRef.current = null;
    if (lastAlertedCallIdRef.current) {
      dismissIncomingCallAlert(lastAlertedCallIdRef.current);
      lastAlertedCallIdRef.current = null;
    }
  }, []);

  // Auth listener with full cross-account state isolation on sign-out or UID switch
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      const nextUid = user?.uid ?? null;
      const prevUid = lastUidRef.current;
      if (prevUid !== nextUid) {
        resetAccountState();
        lastUidRef.current = nextUid;
      }
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfileLoaded(true);
      } else {
        setProfileLoaded(false);
      }
    });
    return unsub;
  }, [resetAccountState]);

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
          if (s.mode === 'light' || s.mode === 'dark' || s.mode === 'system') {
            setLocalColorMode(s.mode);
            try {
              localStorage.setItem('vibe_color_mode', s.mode);
            } catch {
              // Ignore storage quota errors
            }
          }
          if (s.activeThemeId) {
            setLocalThemeId(s.activeThemeId);
            try {
              localStorage.setItem('vibe_theme_id', s.activeThemeId);
            } catch {
              // Ignore storage quota errors
            }
          }
          if (s.fontFamily) {
            setLocalFontFamily(s.fontFamily);
            try {
              localStorage.setItem('vibe_font_family', s.fontFamily);
            } catch {
              // Ignore storage quota errors
            }
          }
          if (s.fontSize === 'sm' || s.fontSize === 'md' || s.fontSize === 'lg' || s.fontSize === 'xl') {
            setLocalFontSize(s.fontSize);
            try {
              localStorage.setItem('vibe_font_size', s.fontSize);
            } catch {
              // Ignore storage quota errors
            }
          }
          if (s.customTheme) {
            setLocalCustomTheme(s.customTheme);
            try {
              localStorage.setItem('vibe_custom_theme', JSON.stringify(s.customTheme));
            } catch {
              // Ignore storage quota errors
            }
          }
          if (s.typography) {
            const resolvedT = resolveTypography(s.typography, s.fontFamily, s.fontSize);
            setLocalTypography(resolvedT);
            try {
              localStorage.setItem('vibe_typography', JSON.stringify(resolvedT));
            } catch {
              // Ignore storage quota errors
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/settings`, false)
    );

    try {
      const rawSeen = localStorage.getItem(`vibe_seen_status_ids_${uid}`);
      if (rawSeen) {
        const parsed = JSON.parse(rawSeen);
        if (Array.isArray(parsed)) setSeenStatusIds(parsed.slice(-200));
      }
    } catch {
      // ignore
    }

    return () => {
      unsubProfile();
      unsubSettings();
    };
  }, [authReady, uid, isVerified]);

  // Tick every 5s so Online -> Last seen Xm ago updates smoothly in real time
  useEffect(() => {
    const timer = window.setInterval(() => setPresenceNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  // Keep fresh Firebase ID token cached for keepalive & native Android onStop offline sync
  useEffect(() => {
    const bridge = (
      window as unknown as {
        VibeAndroidBridge?: {
          setPresenceCredentials?: (
            projectId: string,
            databaseId: string,
            uid: string,
            idToken: string
          ) => void;
          clearPresenceCredentials?: () => void;
        };
      }
    ).VibeAndroidBridge;

    if (!firebaseUser || !uid || !profile) {
      presenceTokenRef.current = null;
      try {
        bridge?.clearPresenceCredentials?.();
      } catch {
        // Ignore bridge cleanup error
      }
      return;
    }

    let cancelled = false;
    const syncToken = async () => {
      try {
        const token = await firebaseUser.getIdToken();
        if (cancelled) return;
        presenceTokenRef.current = token;
        bridge?.setPresenceCredentials?.(
          firebaseProjectConfig.projectId,
          firebaseProjectConfig.firestoreDatabaseId || '(default)',
          uid,
          token
        );
      } catch (err) {
        if (cancelled) return;
        if (isSessionRevocationError(err)) {
          notify('Your session expired. Please sign in again.', 'error');
          presenceTokenRef.current = null;
          try {
            bridge?.clearPresenceCredentials?.();
          } catch {
            // ignore
          }
          clearNativeAuthState();
          void signOut(auth);
        }
      }
    };

    void syncToken();
    const refreshTimer = window.setInterval(() => void syncToken(), 10 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, [firebaseUser, uid, !!profile, notify]);

  // Instant presence lifecycle: 12s foreground heartbeat + immediate keepalive REST commit on background/close
  useEffect(() => {
    if (!uid || !profile) return;

    const markOnline = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void updatePresence(uid, true);
      }
    };

    const markOfflineInstant = () => {
      sendPresenceKeepalive(uid, false, presenceTokenRef.current);
      void updatePresence(uid, false);
    };

    if (document.visibilityState === 'visible' && navigator.onLine) {
      void updatePresence(uid, true);
    } else {
      markOfflineInstant();
    }

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void updatePresence(uid, true);
      }
    }, 12_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void updatePresence(uid, true);
      } else {
        markOfflineInstant();
      }
    };

    const handleNativeLifecycle = (ev: Event) => {
      const state = (ev as CustomEvent<string>).detail;
      if (state === 'active') {
        markOnline();
      } else if (state === 'background') {
        markOfflineInstant();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('freeze', markOfflineInstant);
    window.addEventListener('pagehide', markOfflineInstant);
    window.addEventListener('beforeunload', markOfflineInstant);
    window.addEventListener('offline', markOfflineInstant);
    window.addEventListener('online', markOnline);
    window.addEventListener('pageshow', markOnline);
    window.addEventListener('focus', markOnline);
    window.addEventListener('vibe-app-lifecycle', handleNativeLifecycle as EventListener);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('freeze', markOfflineInstant);
      window.removeEventListener('pagehide', markOfflineInstant);
      window.removeEventListener('beforeunload', markOfflineInstant);
      window.removeEventListener('offline', markOfflineInstant);
      window.removeEventListener('online', markOnline);
      window.removeEventListener('pageshow', markOnline);
      window.removeEventListener('focus', markOnline);
      window.removeEventListener('vibe-app-lifecycle', handleNativeLifecycle as EventListener);
      markOfflineInstant();
    };
  }, [uid, !!profile]);

  // Apply real global + per-chat theme, typography, font size & system bar tint to document
  const effectiveThemeId: ThemeId = activeThemeOverride || settings?.activeThemeId || localThemeId;
  const effectiveMode: ColorMode = settings?.mode || localColorMode;
  const resolvedColorMode: ResolvedColorMode = useMemo(() => {
    if (effectiveMode === 'system') return systemPrefersDark ? 'dark' : 'light';
    return resolveColorMode(effectiveMode);
  }, [effectiveMode, systemPrefersDark]);
  const effectiveFont: FontFamilyId = settings?.fontFamily || localFontFamily;
  const effectiveFontSize: FontSizeScale = settings?.fontSize || localFontSize;
  const effectiveCustom: CustomThemeConfig = settings?.customTheme || localCustomTheme;
  const effectiveTypography: TypographyConfig = useMemo(
    () =>
      resolveTypography(
        settings?.typography || localTypography,
        effectiveFont,
        effectiveFontSize
      ),
    [settings?.typography, localTypography, effectiveFont, effectiveFontSize]
  );

  const markLocalStatusSeen = useCallback(
    (statusId: string) => {
      if (!statusId || !uid) return;
      setSeenStatusIds((prev) => {
        if (prev.includes(statusId)) return prev;
        const next = [...prev.slice(-199), statusId];
        try {
          localStorage.setItem(`vibe_seen_status_ids_${uid}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [uid]
  );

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
    const next: ColorMode = resolvedColorMode === 'dark' ? 'light' : 'dark';
    await setColorMode(next);
  }, [resolvedColorMode, setColorMode]);

  const activePalette = useMemo(
    () =>
      applyThemeToDocument(
        effectiveThemeId,
        resolvedColorMode,
        effectiveFont,
        effectiveCustom,
        effectiveFontSize,
        effectiveTypography
      ),
    [
      effectiveThemeId,
      resolvedColorMode,
      effectiveFont,
      effectiveCustom,
      effectiveFontSize,
      effectiveTypography,
    ]
  );

  // Conversations listener (uses settingsRef to avoid unnecessary re-subscriptions on setting toggles)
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
        const s = settingsRef.current;

        snap.forEach((d) => {
          const conv = { id: d.id, ...(d.data() as Omit<Conversation, 'id'>) };
          list.push(conv);
          conv.memberIds.forEach((m) => allMemberUids.push(m));

          // Sound, haptic & native/browser notification for newly received messages
          const msgMs = conv.lastMessageAt?.toMillis?.() || 0;
          const prevMs = lastConvTimestampRef.current[conv.id];
          if (prevMs !== undefined && msgMs > prevMs && conv.lastMessageSenderId !== uid) {
            const memberState = memberStatesRef.current[conv.id];
            if (!memberState?.muted && s?.notificationsEnabled !== false) {
              const isLove =
                conv.themeId === 'love' ||
                conv.loveMode?.enabled ||
                conv.lastMessageType === 'love';
              if (s?.soundEnabled !== false) {
                playNotificationChime(
                  isLove && s?.loveSoundEnabled !== false ? 'love' : 'message'
                );
              }
              if (s?.vibrationEnabled !== false) {
                triggerHaptic(isLove ? [40, 50, 40] : 30);
              }
              const isViewingThisChat =
                document.visibilityState === 'visible' &&
                activeConversationIdRef.current === conv.id;
              if (!isViewingThisChat) {
                const senderProfile = profilesCacheRef.current[conv.lastMessageSenderId];
                const title =
                  conv.type === 'group'
                    ? conv.name || 'Group Chat'
                    : (conv.loveMode?.enabled && conv.loveMode.partnerNickname) ||
                      senderProfile?.displayName ||
                      conv.name ||
                      'New message on VIBE';
                const previewText =
                  conv.lastMessageText ||
                  (conv.lastMessageType === 'image'
                    ? 'Sent a photo'
                    : conv.lastMessageType === 'video'
                      ? 'Sent a video'
                      : conv.lastMessageType === 'voice'
                        ? 'Sent a voice message'
                        : 'Sent a message');
                const body =
                  s?.showMessagePreview !== false
                    ? conv.type === 'group' && senderProfile?.displayName
                      ? `${senderProfile.displayName}: ${previewText}`
                      : previewText
                    : 'New message on VIBE';
                sendAppNotification({
                  title,
                  body,
                  kind: 'message',
                  tag: `msg_${conv.id}`,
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
  }, [authReady, uid, !!profile, ensureProfilesLoaded]);

  // Real-time per-document presence listeners for active chat peer, direct chats & friends
  const watchedPeerKey = useMemo(() => {
    if (!uid) return '';
    const ordered: string[] = [];
    const seen = new Set<string>();
    const addPeer = (peerUid?: string) => {
      if (peerUid && peerUid !== uid && !seen.has(peerUid)) {
        seen.add(peerUid);
        ordered.push(peerUid);
      }
    };

    // Prioritize currently opened chat peer first so it is always live-subscribed
    if (activeConversationId) {
      const activeConv = conversations.find((c) => c.id === activeConversationId);
      if (activeConv?.type === 'direct') {
        addPeer(activeConv.memberIds.find((m) => m !== uid));
      }
    }
    for (const conv of conversations) {
      if (conv.type === 'direct') {
        addPeer(conv.memberIds.find((m) => m !== uid));
      }
    }
    for (const f of friends) {
      addPeer(f.userA === uid ? f.userB : f.userA);
    }
    return ordered.slice(0, 20).sort().join(',');
  }, [uid, activeConversationId, conversations, friends]);

  useEffect(() => {
    if (!uid || !watchedPeerKey) return;
    const peerUids = watchedPeerKey.split(',').filter(Boolean);
    const unsubs = peerUids.map((peerUid) =>
      onSnapshot(
        doc(db, 'users', peerUid),
        (snap) => {
          if (snap.exists()) {
            const peerData = snap.data() as UserProfile;
            setProfilesCache((prev) => ({ ...prev, [peerUid]: peerData }));
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${peerUid}`, false)
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [uid, watchedPeerKey]);

  // Subscribe to current user's member state for each conversation (pinned/archived/muted/unread)
  const conversationIdsKey = useMemo(
    () =>
      conversations
        .slice(0, 30)
        .map((c) => c.id)
        .join(','),
    [conversations]
  );

  useEffect(() => {
    if (!uid || !conversationIdsKey) return;
    const ids = conversationIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((convId) =>
      onSnapshot(
        doc(db, 'conversations', convId, 'members', uid),
        (snap) => {
          if (snap.exists()) {
            setMemberStates((prev) => ({
              ...prev,
              [convId]: snap.data() as ConversationMember,
            }));
          }
        },
        (err) =>
          handleFirestoreError(
            err,
            OperationType.GET,
            `conversations/${convId}/members/${uid}`,
            false
          )
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [uid, conversationIdsKey]);

  // Friends, friend requests, starred messages, memories, statuses, incoming calls
  // Uses settingsRef so preference toggles never tear down and recreate listeners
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
        const s = settingsRef.current;
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) }));
        if (seenRequestIdsRef.current === null) {
          seenRequestIdsRef.current = new Set(list.map((r) => r.id));
        } else {
          for (const req of list) {
            if (!seenRequestIdsRef.current.has(req.id)) {
              seenRequestIdsRef.current.add(req.id);
              if (s?.notificationsEnabled !== false) {
                if (s?.soundEnabled !== false) playNotificationChime('message');
                if (s?.vibrationEnabled !== false) triggerHaptic(30);
                sendAppNotification({
                  title: 'New Friend Request',
                  body: `${req.fromDisplayName} (@${req.fromUsername}) wants to connect`,
                  kind: 'friend',
                  tag: `req_${req.id}`,
                });
              }
            }
          }
        }
        setIncomingRequests(list);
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
        limit(120)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) }));
        setMemories(list);
        const uidsToLoad: string[] = [];
        list.forEach((m) => {
          uidsToLoad.push(m.ownerId);
          (m.sharedWith || []).forEach((u) => uidsToLoad.push(u));
        });
        void ensureProfilesLoaded(uidsToLoad);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memories', false)
    );

    const unsubSpaces = onSnapshot(
      query(
        collection(db, 'memorySpaces'),
        where('memberIds', 'array-contains', uid),
        orderBy('updatedAt', 'desc'),
        limit(30)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MemorySpace, 'id'>),
        }));
        setMemorySpaces(list);
        const uidsToLoad: string[] = [];
        list.forEach((sp) => (sp.memberIds || []).forEach((u) => uidsToLoad.push(u)));
        void ensureProfilesLoaded(uidsToLoad);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memorySpaces', false)
    );

    const unsubStatuses = onSnapshot(
      query(
        collection(db, 'statuses'),
        where('visibleTo', 'array-contains', uid),
        orderBy('createdAt', 'desc'),
        limit(40)
      ),
      (snap) => {
        const s = settingsRef.current;
        const nowMs = Date.now();
        const active = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyStatus, 'id'>) }))
          .filter((st) => !st.expiresAt || st.expiresAt.toMillis() > nowMs);

        if (seenStatusIdsRef.current === null) {
          seenStatusIdsRef.current = new Set(active.map((st) => st.id));
        } else {
          for (const st of active) {
            if (!seenStatusIdsRef.current.has(st.id)) {
              seenStatusIdsRef.current.add(st.id);
              if (st.authorId !== uid && s?.notificationsEnabled !== false) {
                if (s?.soundEnabled !== false) playNotificationChime('message');
                if (s?.vibrationEnabled !== false) triggerHaptic(25);
                const updateBody =
                  st.text?.trim()
                    ? st.text.trim()
                    : st.type === 'video'
                      ? 'Shared a new video update'
                      : st.type === 'image'
                        ? 'Shared a new photo update'
                        : 'Shared a new daily update';
                notify(`${st.authorName} posted an update`, 'info');
                sendAppNotification({
                  title: `${st.authorName} posted an update`,
                  body: s?.showMessagePreview !== false ? updateBody : 'Tap to view on VIBE',
                  kind: 'update',
                  tag: `status_${st.id}`,
                });
              }
            }
          }
        }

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
        const s = settingsRef.current;
        if (snap.empty) {
          setIncomingCall(null);
          if (lastAlertedCallIdRef.current) {
            dismissIncomingCallAlert(lastAlertedCallIdRef.current);
            lastAlertedCallIdRef.current = null;
          }
        } else {
          const first = snap.docs[0];
          const call = { id: first.id, ...(first.data() as Omit<CallSession, 'id'>) };
          setIncomingCall(call);
          if (call.callerId) {
            void ensureProfilesLoaded([call.callerId]);
          }
          if (lastAlertedCallIdRef.current !== call.id) {
            lastAlertedCallIdRef.current = call.id;
            if (s?.soundEnabled !== false) playNotificationChime('call');
            if (s?.vibrationEnabled !== false) triggerHaptic([140, 90, 140]);
            const resolvedPhoto =
              call.callerPhotoURL || profilesCacheRef.current[call.callerId]?.photoURL || '';
            if (s?.notificationsEnabled !== false) {
              showIncomingCallAlert({
                callId: call.id,
                callerName: call.callerName,
                kind: call.kind,
                callerPhotoURL: resolvedPhoto,
              });
            }
          }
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
      unsubSpaces();
      unsubStatuses();
      unsubCalls();
      if (lastAlertedCallIdRef.current) {
        dismissIncomingCallAlert(lastAlertedCallIdRef.current);
        lastAlertedCallIdRef.current = null;
      }
    };
  }, [authReady, uid, !!profile, ensureProfilesLoaded, notify]);

  const logout = useCallback(async () => {
    const bridge = (
      window as unknown as {
        VibeAndroidBridge?: { clearPresenceCredentials?: () => void };
      }
    ).VibeAndroidBridge;
    try {
      bridge?.clearPresenceCredentials?.();
    } catch {
      // Ignore bridge errors
    }
    clearNativeAuthState();
    if (uid) {
      sendPresenceKeepalive(uid, false, presenceTokenRef.current);
      try {
        await updatePresence(uid, false);
      } catch {
        // Best-effort offline update even if token is already expired
      }
    }
    resetAccountState();
    await signOut(auth);
  }, [uid, resetAccountState]);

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
        presenceNow,
        activeConversationId,
        setActiveConversationId,
        friends,
        incomingRequests,
        outgoingRequests,
        starredMessages,
        memories,
        memorySpaces,
        statuses,
        seenStatusIds,
        markLocalStatusSeen,
        incomingCall,
        activePalette,
        activeTypography: effectiveTypography,
        activeThemeId: effectiveThemeId,
        colorMode: effectiveMode,
        resolvedColorMode,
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
