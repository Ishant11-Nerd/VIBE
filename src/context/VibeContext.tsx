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
import {
  applyThemeToDocument,
  DEFAULT_CUSTOM_THEME,
  DEFAULT_TYPOGRAPHY,
  resolveColorMode,
  resolveTypography,
  ThemePalette,
} from '../lib/themes';
import { isCallSessionFresh } from '../lib/callUtils';
import { getServerNowMs, resetServerClockOffset, setServerClockOffsetMs } from '../lib/dateUtils';
import { subscribeForegroundWebPush, syncDevicePushToken } from '../lib/fcm';
import { playNotificationChime, triggerHaptic } from '../lib/media';
import { shouldTriggerConversationAlert } from '../lib/messagingUtils';
import {
  isNativeAndroidApp,
  setAndroidActiveConversation,
  setAndroidPushAuthCredentials,
} from '../lib/nativeAuth';
import {
  dismissIncomingCallAlert,
  getNotificationStatus,
  sendAppNotification,
  showIncomingCallAlert,
} from '../lib/notifications';
import {
  acknowledgeConversationDelivery,
  fetchUserProfilesWithStatus,
  getConversationLoveNickname,
  healOwnAccountConsistency,
  parseDirectPeerUidFromConvId,
  sendPresenceKeepalive,
  syncLegacyBlockedDocs,
  unregisterUserDeviceToken,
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
  ReferralRecord,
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
  missingProfileUids: Record<string, boolean>;
  presenceNow: number;
  isNetworkOnline: boolean;
  blockedIds: string[];
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  friends: Friendship[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  referrals: ReferralRecord[];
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
  ensureProfilesLoaded: (uids: string[], forceRefresh?: boolean) => Promise<void>;
  notify: (message: string, tone?: ToastItem['tone']) => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  logout: () => Promise<void>;
  inviteUsername: string | null;
  setInviteUsername: (username: string | null) => void;
  clearInviteUsername: () => void;
}

const VibeContext = createContext<VibeContextValue | null>(null);

export const VibeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [settings, setSettings] = useState<UserPrivateSettings | null>(null);
  const [blockedDocIds, setBlockedDocIds] = useState<string[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [memberStates, setMemberStates] = useState<Record<string, ConversationMember>>({});
  const [profilesCache, setProfilesCache] = useState<Record<string, UserProfile>>({});
  const [missingProfileUids, setMissingProfileUids] = useState<Record<string, boolean>>({});
  const [presenceNow, setPresenceNow] = useState<number>(() => getServerNowMs());
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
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
  const [inviteUsername, setInviteUsernameState] = useState<string | null>(() => {
    const parseInviteFromWindow = (): string | null => {
      try {
        const params = new URLSearchParams(window.location.search);
        const fromQuery = (params.get('invite') || params.get('u'))
          ?.trim()
          .toLowerCase()
          .replace(/^@+/, '')
          .replace(/[^a-z0-9_]/g, '');
        if (fromQuery) return fromQuery;

        if (window.location.hash) {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const fromHash = (hashParams.get('invite') || hashParams.get('u'))
            ?.trim()
            .toLowerCase()
            .replace(/^@+/, '')
            .replace(/[^a-z0-9_]/g, '');
          if (fromHash) return fromHash;
        }

        const pathMatch = window.location.pathname.match(/\/invite\/([a-zA-Z0-9_@.-]+)/i);
        if (pathMatch?.[1]) {
          const clean = pathMatch[1]
            .trim()
            .toLowerCase()
            .replace(/^@+/, '')
            .replace(/[^a-z0-9_]/g, '');
          if (clean) return clean;
        }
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
      setInviteUsernameState(clean);
    };
    window.addEventListener('vibe-native-invite', onNativeInvite);
    return () => window.removeEventListener('vibe-native-invite', onNativeInvite);
  }, []);

  const blockedIds = useMemo(
    () => Array.from(new Set([...blockedDocIds, ...(settings?.blockedUserIds || [])])),
    [blockedDocIds, settings?.blockedUserIds]
  );

  // Stable refs prevent Firestore listener tear-down when preferences change
  const settingsRef = useRef<UserPrivateSettings | null>(null);
  settingsRef.current = settings;
  const blockedIdsRef = useRef<string[]>([]);
  blockedIdsRef.current = blockedIds;
  const profilesCacheRef = useRef<Record<string, UserProfile>>({});
  profilesCacheRef.current = profilesCache;
  const missingProfileUidsRef = useRef<Record<string, boolean>>({});
  missingProfileUidsRef.current = missingProfileUids;
  const memberStatesRef = useRef<Record<string, ConversationMember>>({});
  memberStatesRef.current = memberStates;
  const activeConversationIdRef = useRef<string | null>(null);
  activeConversationIdRef.current = activeConversationId;
  const lastConvTimestampRef = useRef<Record<string, number>>({});
  const lastNotifiedConvKeyRef = useRef<Record<string, string>>({});
  const lastAckedConvKeyRef = useRef<Record<string, string>>({});
  const inFlightDeliveryAckRef = useRef<Set<string>>(new Set());
  const conversationsRef = useRef<Conversation[]>([]);
  conversationsRef.current = conversations;
  const seenStatusIdsRef = useRef<Set<string> | null>(null);
  const seenRequestIdsRef = useRef<Set<string> | null>(null);
  const presenceTokenRef = useRef<string | null>(null);
  const lastAlertedCallIdRef = useRef<string | null>(null);
  const wasOfflineRef = useRef<boolean>(false);
  const healedUidRef = useRef<string | null>(null);
  const syncedLegacyBlocksUidRef = useRef<string | null>(null);
  const fcmSyncedUidRef = useRef<string | null>(null);
  const prevNotificationsEnabledRef = useRef<boolean | undefined>(undefined);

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

  const setInviteUsername = useCallback((username: string | null) => {
    const clean = username
      ? username
          .trim()
          .toLowerCase()
          .replace(/^@+/, '')
          .replace(/[^a-z0-9_]/g, '')
          .slice(0, 24)
      : '';
    if (!clean) {
      setInviteUsernameState(null);
      try {
        localStorage.removeItem('vibe_pending_invite');
      } catch {
        // ignore
      }
      return;
    }
    setInviteUsernameState(clean);
    try {
      localStorage.setItem('vibe_pending_invite', clean);
    } catch {
      // ignore
    }
  }, []);

  const clearInviteUsername = useCallback(() => {
    setInviteUsernameState(null);
    try {
      localStorage.removeItem('vibe_pending_invite');
    } catch {
      // ignore
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      url.searchParams.delete('u');
      if (/\/invite\/[^/]+/i.test(url.pathname)) {
        url.pathname = url.pathname.replace(/\/invite\/[^/]+\/?$/i, '/') || '/';
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  }, []);

  const ensureProfilesLoaded = useCallback(async (uids: string[], forceRefresh = false) => {
    const missing = Array.from(new Set(uids.filter(Boolean))).filter(
      (u) =>
        forceRefresh ||
        (!profilesCacheRef.current[u] && !missingProfileUidsRef.current[u])
    );
    if (missing.length === 0) return;
    const { profiles: fetched, missingUids } = await fetchUserProfilesWithStatus(missing);
    if (Object.keys(fetched).length > 0) {
      setProfilesCache((prev) => ({ ...prev, ...fetched }));
      setMissingProfileUids((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const k of Object.keys(fetched)) {
          if (next[k]) {
            delete next[k];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
    if (missingUids.length > 0) {
      setMissingProfileUids((prev) => {
        const next = { ...prev };
        for (const m of missingUids) {
          next[m] = true;
        }
        return next;
      });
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

  // Graceful network reconnection feedback & local network presence gating
  useEffect(() => {
    const onOffline = () => {
      wasOfflineRef.current = true;
      setIsNetworkOnline(false);
    };
    const onOnline = () => {
      setIsNetworkOnline(true);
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
    setBlockedDocIds([]);
    setConversations([]);
    setMemberStates({});
    setProfilesCache({});
    setMissingProfileUids({});
    setActiveConversationId(null);
    setFriends([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setReferrals([]);
    setStarredMessages([]);
    setMemories([]);
    setMemorySpaces([]);
    setStatuses([]);
    setSeenStatusIds([]);
    setIncomingCall(null);
    setActiveThemeOverride(null);
    lastConvTimestampRef.current = {};
    lastNotifiedConvKeyRef.current = {};
    lastAckedConvKeyRef.current = {};
    inFlightDeliveryAckRef.current.clear();
    seenStatusIdsRef.current = null;
    seenRequestIdsRef.current = null;
    presenceTokenRef.current = null;
    healedUidRef.current = null;
    syncedLegacyBlocksUidRef.current = null;
    fcmSyncedUidRef.current = null;
    prevNotificationsEnabledRef.current = undefined;
    resetServerClockOffset();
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
        if (nextUid) {
          try {
            const savedRaw = localStorage.getItem(`vibe_seen_status_ids_${nextUid}`);
            if (savedRaw) {
              const parsed = JSON.parse(savedRaw);
              if (Array.isArray(parsed)) {
                setSeenStatusIds(
                  parsed.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(-200)
                );
              }
            }
          } catch {
            // ignore malformed storage
          }
        }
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
          if (!snap.metadata.hasPendingWrites && data.lastSeen?.toMillis) {
            setServerClockOffsetMs(data.lastSeen.toMillis(), Date.now());
            setPresenceNow(getServerNowMs());
          }
          setProfile(data);
          setProfilesCache((prev) => ({ ...prev, [uid]: data }));
          if (healedUidRef.current !== uid) {
            healedUidRef.current = uid;
            void healOwnAccountConsistency(uid, firebaseUser?.displayName, data);
          }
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

    const unsubBlocked = onSnapshot(
      collection(db, 'users', uid, 'blocked'),
      (snap) => {
        setBlockedDocIds(snap.docs.map((d) => d.id));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/blocked`, false)
    );

    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'private', 'settings'),
      (snap) => {
        if (snap.exists()) {
          const s = snap.data() as UserPrivateSettings;
          setSettings(s);
          if (s.blockedUserIds?.length && syncedLegacyBlocksUidRef.current !== uid) {
            syncedLegacyBlocksUidRef.current = uid;
            void syncLegacyBlockedDocs(uid, s.blockedUserIds);
          }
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
      unsubBlocked();
      unsubSettings();
    };
  }, [authReady, uid, isVerified]);

  // Tick every 4s using server-synced clock so Online -> Last seen updates smoothly
  useEffect(() => {
    const timer = window.setInterval(() => setPresenceNow(getServerNowMs()), 4_000);
    return () => window.clearInterval(timer);
  }, []);

  // Keep Android background FCM handler aware of the active chat screen so open chats aren't double-notified
  useEffect(() => {
    setAndroidActiveConversation(activeConversationId || '');
  }, [activeConversationId]);

  // Register & refresh multi-device push tokens (Android FCM + Web/PWA VAPID) and clean up when disabled
  useEffect(() => {
    if (!uid || !profile) return;

    const notificationsAllowed = settings?.notificationsEnabled !== false;
    const prevAllowed = prevNotificationsEnabledRef.current;
    prevNotificationsEnabledRef.current = notificationsAllowed;

    if (!notificationsAllowed) {
      if (prevAllowed === true || fcmSyncedUidRef.current === uid) {
        fcmSyncedUidRef.current = null;
        void unregisterUserDeviceToken(uid);
      }
      return;
    }

    const attemptSync = (explicitAndroidToken?: string) => {
      if (settingsRef.current?.notificationsEnabled === false) return;
      if (!isNativeAndroidApp() && getNotificationStatus() !== 'granted') return;
      void syncDevicePushToken(uid, explicitAndroidToken).then((tok) => {
        if (tok) {
          fcmSyncedUidRef.current = uid;
        }
      });
    };

    attemptSync();

    const onPermEvent = (ev: Event) => {
      const status = (ev as CustomEvent<string>).detail;
      if (status === 'granted') {
        attemptSync();
      }
    };
    const onFcmTokenEvent = (ev: Event) => {
      const token = (ev as CustomEvent<string>).detail;
      if (typeof token === 'string' && token.trim()) {
        attemptSync(token.trim());
      } else {
        attemptSync();
      }
    };
    const onFocusSync = () => {
      if (fcmSyncedUidRef.current !== uid) {
        attemptSync();
      }
    };

    window.addEventListener('vibe-notif-perm', onPermEvent as EventListener);
    window.addEventListener('vibe-fcm-token', onFcmTokenEvent as EventListener);
    window.addEventListener('focus', onFocusSync);

    let unsubFg = () => {};
    void subscribeForegroundWebPush(uid).then((fn) => {
      unsubFg = fn;
    });

    return () => {
      window.removeEventListener('vibe-notif-perm', onPermEvent as EventListener);
      window.removeEventListener('vibe-fcm-token', onFcmTokenEvent as EventListener);
      window.removeEventListener('focus', onFocusSync);
      unsubFg();
    };
  }, [uid, !!profile, settings?.notificationsEnabled]);

  // Keep fresh Firebase ID token + refresh credentials cached for native Android offline sync & background delivery ack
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
        setAndroidPushAuthCredentials('', '');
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
        setAndroidPushAuthCredentials(
          firebaseProjectConfig.apiKey || '',
          firebaseUser.refreshToken || ''
        );
      } catch (err) {
        if (cancelled) return;
        if (isSessionRevocationError(err)) {
          notify('Your session expired. Please sign in again.', 'error');
          presenceTokenRef.current = null;
          try {
            bridge?.clearPresenceCredentials?.();
            setAndroidPushAuthCredentials('', '');
          } catch {
            // ignore
          }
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

  // Instant presence lifecycle: 12s foreground heartbeat + network reconnect retry + keepalive on background/close
  useEffect(() => {
    if (!uid || !profile) return;
    let reconnectTimer: number | null = null;

    const handleReconnectSync = () => {
      lastAckedConvKeyRef.current = {};
      const blockedSet = new Set(blockedIdsRef.current);
      const pendingConvs = conversationsRef.current
        .filter((c) => c.type !== 'self' && c.lastMessageSenderId && c.lastMessageSenderId !== uid)
        .filter((c) => {
          if (c.type !== 'direct') return true;
          const peerUid =
            c.memberIds.find((m) => m !== uid) || parseDirectPeerUidFromConvId(c.id, uid);
          return !peerUid || !blockedSet.has(peerUid);
        })
        .slice(0, 15);
      for (const c of pendingConvs) {
        if (!inFlightDeliveryAckRef.current.has(c.id)) {
          inFlightDeliveryAckRef.current.add(c.id);
          void acknowledgeConversationDelivery(c.id, uid)
            .catch(() => false)
            .finally(() => {
              inFlightDeliveryAckRef.current.delete(c.id);
            });
        }
      }
    };

    const markOnline = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void updatePresence(uid, true);
        if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          if (document.visibilityState === 'visible' && navigator.onLine) {
            void updatePresence(uid, true);
          }
        }, 450);
      }
    };

    const handleNetworkOnline = () => {
      markOnline();
      handleReconnectSync();
    };

    const markOfflineInstant = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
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
        markOnline();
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
    window.addEventListener('online', handleNetworkOnline);
    window.addEventListener('pageshow', markOnline);
    window.addEventListener('focus', markOnline);
    window.addEventListener('vibe-app-lifecycle', handleNativeLifecycle as EventListener);

    return () => {
      window.clearInterval(heartbeat);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('freeze', markOfflineInstant);
      window.removeEventListener('pagehide', markOfflineInstant);
      window.removeEventListener('beforeunload', markOfflineInstant);
      window.removeEventListener('offline', markOfflineInstant);
      window.removeEventListener('online', handleNetworkOnline);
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
          if (conv.type === 'direct') {
            const parsedPeer = parseDirectPeerUidFromConvId(conv.id, uid);
            if (parsedPeer) allMemberUids.push(parsedPeer);
          }

          // Sound, haptic, delivery ack & native/browser notification for newly received messages
          const msgMs = conv.lastMessageAt?.toMillis?.() || 0;
          const prevMs = lastConvTimestampRef.current[conv.id];
          const memberState = memberStatesRef.current[conv.id];
          const isWindowFocused =
            isNativeAndroidApp() ||
            typeof document.hasFocus !== 'function' ||
            document.hasFocus();
          const isViewingThisChat =
            document.visibilityState === 'visible' &&
            isWindowFocused &&
            activeConversationIdRef.current === conv.id;

          const decision = shouldTriggerConversationAlert({
            conv,
            msgMs,
            prevMs,
            myUid: uid,
            isMuted: Boolean(memberState?.muted),
            notificationsEnabled: s?.notificationsEnabled !== false,
            blockedIds: blockedIdsRef.current,
            isViewingThisChat,
            lastNotifiedKey: lastNotifiedConvKeyRef.current[conv.id],
          });

          if (
            decision.shouldAckDelivery &&
            !isViewingThisChat &&
            !d.metadata.hasPendingWrites &&
            lastAckedConvKeyRef.current[conv.id] !== decision.dedupeKey &&
            !inFlightDeliveryAckRef.current.has(conv.id)
          ) {
            inFlightDeliveryAckRef.current.add(conv.id);
            void acknowledgeConversationDelivery(conv.id, uid)
              .then((ok) => {
                if (ok) {
                  lastAckedConvKeyRef.current[conv.id] = decision.dedupeKey;
                }
              })
              .finally(() => {
                inFlightDeliveryAckRef.current.delete(conv.id);
              });
          }

          if (decision.shouldAlertSound) {
            lastNotifiedConvKeyRef.current[conv.id] = decision.dedupeKey;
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
          }

          if (decision.shouldShowNotification) {
            lastNotifiedConvKeyRef.current[conv.id] = decision.dedupeKey;
            const senderProfile = profilesCacheRef.current[conv.lastMessageSenderId];
            const title =
              conv.type === 'group'
                ? conv.name || 'Group Chat'
                : getConversationLoveNickname(conv, conv.lastMessageSenderId) ||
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
              conversationId: conv.id,
            });
          }

          if (msgMs > 0) {
            lastConvTimestampRef.current[conv.id] = msgMs;
          } else if (prevMs === undefined) {
            lastConvTimestampRef.current[conv.id] = 0;
          }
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
        addPeer(
          activeConv.memberIds.find((m) => m !== uid) ||
            parseDirectPeerUidFromConvId(activeConv.id, uid)
        );
      }
    }
    for (const conv of conversations) {
      if (conv.type === 'direct') {
        addPeer(
          conv.memberIds.find((m) => m !== uid) ||
            parseDirectPeerUidFromConvId(conv.id, uid)
        );
      }
    }
    for (const f of friends) {
      addPeer(f.userA === uid ? f.userB : f.userA);
    }
    return ordered.slice(0, 40).sort().join(',');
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
            setMissingProfileUids((prev) => {
              if (!prev[peerUid]) return prev;
              const next = { ...prev };
              delete next[peerUid];
              return next;
            });
          } else {
            setMissingProfileUids((prev) => (prev[peerUid] ? prev : { ...prev, [peerUid]: true }));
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
        const blockedSet = new Set(blockedIdsRef.current);
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) }))
          .filter((req) => !blockedSet.has(req.fromUid));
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
        limit(100)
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
              if (
                st.authorId !== uid &&
                !blockedIdsRef.current.includes(st.authorId) &&
                s?.notificationsEnabled !== false
              ) {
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
        const blockedSet = new Set(blockedIdsRef.current);
        const nowMs = getServerNowMs();
        const allowedCalls = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CallSession, 'id'>) }))
          .filter((c) => {
            if (c.kind !== 'voice') return false;
            if (blockedSet.has(c.callerId)) return false;
            const createdMs = c.createdAt?.toMillis?.() || 0;
            // Ignore orphaned ringing sessions older than 75 seconds (clock-skew adjusted)
            return isCallSessionFresh(createdMs, nowMs, 75_000);
          });

        if (allowedCalls.length === 0) {
          setIncomingCall(null);
          if (lastAlertedCallIdRef.current) {
            dismissIncomingCallAlert(lastAlertedCallIdRef.current);
            lastAlertedCallIdRef.current = null;
          }
        } else {
          const call = allowedCalls[0];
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
                callerPhotoURL: resolvedPhoto,
              });
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls', false)
    );

    const unsubReferrals = onSnapshot(
      query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ReferralRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setReferrals(list);
        const invitedUids = list.map((r) => r.invitedUid).filter(Boolean);
        if (invitedUids.length > 0) {
          void ensureProfilesLoaded(invitedUids);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'referrals', false)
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
      unsubReferrals();
      if (lastAlertedCallIdRef.current) {
        dismissIncomingCallAlert(lastAlertedCallIdRef.current);
        lastAlertedCallIdRef.current = null;
      }
    };
  }, [authReady, uid, !!profile, ensureProfilesLoaded, notify]);

  // Dismiss active incoming call banner/ring immediately if caller gets blocked or call expires
  useEffect(() => {
    if (!incomingCall) return;
    if (blockedIds.includes(incomingCall.callerId)) {
      dismissIncomingCallAlert(incomingCall.id);
      if (lastAlertedCallIdRef.current === incomingCall.id) {
        lastAlertedCallIdRef.current = null;
      }
      setIncomingCall(null);
      return;
    }

    const createdMs = incomingCall.createdAt?.toMillis?.() || 0;
    if (!createdMs) return;
    const remainingMs = Math.max(1000, createdMs + 75_000 - getServerNowMs());
    const timer = window.setTimeout(() => {
      setIncomingCall((prev) => {
        if (!prev || prev.id !== incomingCall.id) return prev;
        dismissIncomingCallAlert(prev.id);
        if (lastAlertedCallIdRef.current === prev.id) {
          lastAlertedCallIdRef.current = null;
        }
        return null;
      });
    }, remainingMs);

    return () => window.clearTimeout(timer);
  }, [incomingCall, blockedIds]);

  const logout = useCallback(async () => {
    const bridge = (
      window as unknown as {
        VibeAndroidBridge?: { clearPresenceCredentials?: () => void };
      }
    ).VibeAndroidBridge;
    try {
      bridge?.clearPresenceCredentials?.();
      setAndroidActiveConversation('');
      setAndroidPushAuthCredentials('', '');
    } catch {
      // Ignore bridge errors
    }
    if (uid) {
      await unregisterUserDeviceToken(uid).catch(() => {});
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
        missingProfileUids,
        presenceNow,
        isNetworkOnline,
        blockedIds,
        activeConversationId,
        setActiveConversationId,
        friends,
        incomingRequests,
        outgoingRequests,
        referrals,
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
        setInviteUsername,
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
