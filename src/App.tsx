import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { doc, getDoc } from 'firebase/firestore';
import {
  Bell,
  Bookmark,
  Heart,
  MessageCircle,
  Moon,
  Settings as SettingsIcon,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useVibe } from './context/VibeContext';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useMobileViewport } from './hooks/useMobileViewport';
import { AuthOnboarding } from './components/auth/AuthOnboarding';
import { detectRuntimePlatform } from './lib/appVersion';
import {
  CALL_RING_TIMEOUT_MS,
  canAcceptIncomingCallSession,
  extractErrorDetails,
} from './lib/callUtils';
import { getServerNowMs } from './lib/dateUtils';
import { db } from './lib/firebase';
import { useResolvedMediaUrl } from './lib/media';
import { computeTotalUnreadCount } from './lib/messagingUtils';
import {
  consumePendingNativeCallAction,
  consumePendingSharedText,
  setAndroidCanGoBack,
} from './lib/nativeAuth';
import {
  AppNotificationStatus,
  consumePendingNotificationConversationId,
  dismissIncomingCallAlert,
  getNotificationStatus,
  isNotificationPromptDismissed,
  markNotificationPromptDismissed,
  requestAppNotificationPermission,
  sendAppNotification,
} from './lib/notifications';
import { updatePrivateSettings } from './lib/vibeService';
import {
  ActiveCallConfig,
  ActiveCallModal,
  IncomingCallBanner,
} from './components/calls/CallOverlay';
import { ArchivedChatsView } from './components/chat/ArchivedChatsView';
import { ChatWindow } from './components/chat/ChatWindow';
import { ConversationList } from './components/chat/ConversationList';
import { NewGroupModal } from './components/chat/NewGroupModal';
import { ShareTargetModal } from './components/chat/ShareTargetModal';
import { Avatar } from './components/common/Avatar';
import { OfflineIndicator } from './components/common/PWAInstallButton';
import { SplashScreen, VibeMark } from './components/common/VibeLogo';
import { FriendsView } from './components/friends/FriendsView';
import { MemoriesView } from './components/memories/MemoriesView';
import { SettingsView } from './components/settings/SettingsView';
import {
  StarredMessagesModal,
  StatusCreatorModal,
  StatusViewerModal,
} from './components/status/StatusModals';
import { THEME_DECOR_META, ThemeDecorations } from './components/themes/ThemeDecorations';
import { ReleaseAnnouncementModal } from './components/updates/ReleaseAnnouncementModal';
import { UpdateModal } from './components/updates/UpdateModal';
import { WhatsNewModal } from './components/updates/WhatsNewModal';
import { GroupedAuthorStatuses } from './lib/statusUtils';
import { VIBE_THEMES } from './lib/themes';
import { endCallSession } from './lib/webrtc';
import { CallSession, NavTab } from './types/vibe';

const NAV_ITEMS: { id: NavTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'chats', label: 'Chats', Icon: MessageCircle },
  { id: 'friends', label: 'Friends', Icon: Users },
  { id: 'memories', label: 'Memories', Icon: Heart },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
];

export default function App() {
  const {
    authReady,
    firebaseUser,
    profile,
    profileLoaded,
    settings,
    conversations,
    memberStates,
    profilesCache,
    incomingRequests,
    incomingCall,
    blockedIds,
    isNetworkOnline,
    activePalette,
    activeThemeId,
    resolvedColorMode,
    toggleColorMode,
    setActiveConversationId,
    notify,
    toasts,
    dismissToast,
    inviteUsername,
  } = useVibe();

  const { keyboardOpen } = useMobileViewport();
  const updater = useAppUpdater(Boolean(firebaseUser && firebaseUser.emailVerified && profile));

  const [splashDone, setSplashDone] = useState(false);
  const resolvedHomeWallpaper = useResolvedMediaUrl(activePalette.wallpaper || '');
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (
      tabParam === 'chats' ||
      tabParam === 'friends' ||
      tabParam === 'memories' ||
      tabParam === 'settings'
    ) {
      return tabParam;
    }
    return 'chats';
  });
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [inSettingsSubView, setInSettingsSubView] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const [showStatusCreator, setShowStatusCreator] = useState(false);
  const [viewingStatusGroup, setViewingStatusGroup] = useState<GroupedAuthorStatuses | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallConfig | null>(null);
  const [openedNotificationCall, setOpenedNotificationCall] = useState<CallSession | null>(null);
  const [pendingSharedText, setPendingSharedText] = useState<string>(() => consumePendingSharedText());
  const [notifStatus, setNotifStatus] = useState<AppNotificationStatus>(() => getNotificationStatus());
  const [notifDismissed, setNotifDismissed] = useState<boolean>(() => isNotificationPromptDismissed());

  const incomingCallRef = useRef<CallSession | null>(null);
  incomingCallRef.current = incomingCall;
  const activeCallRef = useRef<ActiveCallConfig | null>(null);
  activeCallRef.current = activeCall;
  const blockedIdsRef = useRef<string[]>(blockedIds);
  blockedIdsRef.current = blockedIds;
  const profilesCacheRef = useRef(profilesCache);
  profilesCacheRef.current = profilesCache;

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), 1050);
    return () => window.clearTimeout(timer);
  }, []);

  // Reset chat/modal/call UI state whenever the active user changes or signs out
  useEffect(() => {
    setSelectedChatId(null);
    setShowArchived(false);
    setInSettingsSubView(false);
    setShowNewGroup(false);
    setShowStarred(false);
    setShowStatusCreator(false);
    setViewingStatusGroup(null);
    setActiveCall(null);
    setOpenedNotificationCall(null);
    setPendingSharedText('');
  }, [firebaseUser?.uid]);

  // Keep VibeContext informed of which chat is actively visible so notifications trigger accurately
  useEffect(() => {
    setActiveConversationId(activeTab === 'chats' ? selectedChatId : null);
    return () => setActiveConversationId(null);
  }, [activeTab, selectedChatId, setActiveConversationId]);

  useEffect(() => {
    const syncNotif = () => setNotifStatus(getNotificationStatus());
    window.addEventListener('vibe-notif-perm', syncNotif);
    window.addEventListener('focus', syncNotif);
    return () => {
      window.removeEventListener('vibe-notif-perm', syncNotif);
      window.removeEventListener('focus', syncNotif);
    };
  }, []);

  // Automatically navigate to Friends tab if user opened an ?invite=username link
  useEffect(() => {
    if (profile && inviteUsername) {
      setActiveTab('friends');
    }
  }, [profile, inviteUsername]);

  // Open specific conversation when user taps a Web, Tauri, PWA, or Android notification
  const [pendingNotifChatId, setPendingNotifChatId] = useState<string | null>(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('chat')?.trim();
      if (fromUrl) return fromUrl;
    } catch {
      // ignore
    }
    return consumePendingNotificationConversationId() || null;
  });

  useEffect(() => {
    const queueConversationOpen = (convId?: string | null) => {
      const clean = (convId || '').trim();
      if (clean) setPendingNotifChatId(clean);
    };

    const onOpenConvEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      queueConversationOpen(detail || consumePendingNotificationConversationId());
    };

    const onSwMessage = (ev: MessageEvent) => {
      const data = ev.data as { type?: string; conversationId?: string } | null;
      if (data?.type === 'vibe-open-conversation' && data.conversationId) {
        queueConversationOpen(data.conversationId);
      }
    };

    const onFocusSync = () => {
      const nativePending = consumePendingNotificationConversationId();
      if (nativePending) queueConversationOpen(nativePending);
    };

    window.addEventListener('vibe-open-conversation', onOpenConvEvent);
    window.addEventListener('focus', onFocusSync);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      window.removeEventListener('vibe-open-conversation', onOpenConvEvent);
      window.removeEventListener('focus', onFocusSync);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, []);

  useEffect(() => {
    if (!profile || !pendingNotifChatId) return;
    const match = conversations.find((c) => c.id === pendingNotifChatId);
    if (match) {
      setSelectedChatId(match.id);
      setActiveTab('chats');
      setPendingNotifChatId(null);
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('chat')) {
          url.searchParams.delete('chat');
          window.history.replaceState({}, '', url.toString());
        }
      } catch {
        // ignore
      }
    }
  }, [profile, pendingNotifChatId, conversations]);

  // Capture shared text / external links from Android's system Share menu (ACTION_SEND)
  useEffect(() => {
    const syncSharedText = () => {
      const incoming = consumePendingSharedText();
      if (incoming.trim()) {
        setPendingSharedText(incoming);
      }
    };
    const onSharedEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string' && detail.trim()) {
        setPendingSharedText(detail);
      } else {
        syncSharedText();
      }
    };
    syncSharedText();
    window.addEventListener('vibe-shared-text', onSharedEvent);
    window.addEventListener('focus', syncSharedText);
    return () => {
      window.removeEventListener('vibe-shared-text', onSharedEvent);
      window.removeEventListener('focus', syncSharedText);
    };
  }, []);

  const acceptCallSession = useCallback(
    (call: CallSession) => {
      if (!profile) return;
      if (activeCallRef.current) return;
      const createdMs = call.createdAt?.toMillis?.() || 0;
      const validation = canAcceptIncomingCallSession(
        {
          status: call.status,
          kind: call.kind,
          calleeId: call.calleeId,
          offer: call.offer,
          createdAtMs: createdMs,
        },
        profile.uid,
        getServerNowMs(),
        CALL_RING_TIMEOUT_MS
      );
      if (!validation.ok) {
        dismissIncomingCallAlert(call.id);
        setOpenedNotificationCall(null);
        console.error('[VIBE Call Diagnostic]', {
          callId: call.id,
          phase: 'accept_incoming',
          platform: detectRuntimePlatform(),
          reason: validation.reason,
          message:
            validation.reason === 'missing_offer'
              ? 'Incoming call offer is missing'
              : validation.reason === 'expired'
                ? 'Incoming call invitation expired'
                : 'Incoming call session invalid',
        });
        notify(
          validation.reason === 'missing_offer'
            ? 'Could not answer call because the invitation offer was missing or incomplete.'
            : validation.reason === 'expired'
              ? 'This call invitation has expired.'
              : 'This call has already ended.',
          validation.reason === 'missing_offer' ? 'error' : 'info'
        );
        return;
      }
      dismissIncomingCallAlert(call.id);
      setOpenedNotificationCall(null);
      const nextConfig: ActiveCallConfig = {
        mode: 'incoming',
        callId: call.id,
        conversationId: call.conversationId,
        kind: 'voice',
        peerName: call.callerName,
        peerPhotoURL:
          call.callerPhotoURL || profilesCacheRef.current[call.callerId]?.photoURL || '',
        myUid: profile.uid,
        myName: profile.displayName,
        myPhotoURL: profile.photoURL,
        targetUid: call.callerId,
        incomingOffer: call.offer!,
      };
      activeCallRef.current = nextConfig;
      setActiveCall(nextConfig);
    },
    [profile, notify]
  );

  const handleActiveCallEnded = useCallback(() => {
    activeCallRef.current = null;
    setActiveCall(null);
  }, []);

  // Sync openedNotificationCall once live Firestore listener resolves or clears
  useEffect(() => {
    if (!openedNotificationCall) return;
    if (incomingCall && incomingCall.id === openedNotificationCall.id) {
      setOpenedNotificationCall(null);
      return;
    }
    if (activeCall && activeCall.callId === openedNotificationCall.id) {
      setOpenedNotificationCall(null);
    }
  }, [incomingCall, activeCall, openedNotificationCall]);

  // Handle Accept / Decline / Open tapped directly from Android incoming call notification
  useEffect(() => {
    if (!profile) return;

    const processCallAction = async () => {
      const payload = consumePendingNativeCallAction();
      if (!payload) return;
      const { callId, action } = payload;

      if (action === 'decline') {
        dismissIncomingCallAlert(callId);
        setOpenedNotificationCall(null);
        await endCallSession(callId, 'declined');
        return;
      }

      if (action === 'accept' || action === 'open') {
        let targetCall =
          incomingCallRef.current && incomingCallRef.current.id === callId
            ? incomingCallRef.current
            : null;
        if (!targetCall) {
          try {
            const snap = await getDoc(doc(db, 'calls', callId));
            if (snap.exists()) {
              const data = snap.data() as Omit<CallSession, 'id'>;
              const createdMs = data.createdAt?.toMillis?.() || 0;
              const check = canAcceptIncomingCallSession(
                {
                  status: data.status,
                  kind: data.kind,
                  calleeId: data.calleeId,
                  offer: data.offer,
                  createdAtMs: createdMs,
                },
                profile.uid,
                getServerNowMs(),
                CALL_RING_TIMEOUT_MS
              );
              if (check.ok) {
                targetCall = { id: snap.id, ...data };
              } else {
                dismissIncomingCallAlert(callId);
                console.error('[VIBE Call Diagnostic]', {
                  callId,
                  phase: 'native_call_action',
                  platform: detectRuntimePlatform(),
                  reason: check.reason,
                  message: `Call validation failed (${check.reason})`,
                });
                notify(
                  check.reason === 'missing_offer'
                    ? 'Could not answer call because the invitation offer was missing or incomplete.'
                    : check.reason === 'expired'
                      ? 'This call invitation has expired.'
                      : 'This call has already ended.',
                  check.reason === 'missing_offer' ? 'error' : 'info'
                );
                return;
              }
            }
          } catch (err) {
            const details = extractErrorDetails(err);
            const code = details.code.toLowerCase();
            console.error('[VIBE Call Diagnostic]', {
              callId,
              phase: 'native_call_action',
              platform: detectRuntimePlatform(),
              code: details.code || undefined,
              name: details.name || undefined,
              message: details.message.slice(0, 240),
              path: `calls/${callId}`,
            });
            dismissIncomingCallAlert(callId);
            if (code === 'permission-denied') {
              notify('Could not open call due to Firestore permissions.', 'error');
            } else if (code === 'unavailable' || code === 'deadline-exceeded') {
              notify('Could not load call because you appear offline.', 'error');
            } else {
              notify('Could not load call details right now.', 'error');
            }
            return;
          }
        }
        if (!targetCall) {
          dismissIncomingCallAlert(callId);
          notify('This call has already ended.', 'info');
          return;
        }
        if (blockedIdsRef.current.includes(targetCall.callerId)) {
          dismissIncomingCallAlert(callId);
          return;
        }
        if (action === 'accept') {
          dismissIncomingCallAlert(callId);
          acceptCallSession(targetCall);
        } else if (!incomingCallRef.current && !activeCallRef.current) {
          setOpenedNotificationCall(targetCall);
        }
      }
    };

    void processCallAction();
    const onNativeCallAction = () => void processCallAction();
    window.addEventListener('vibe-native-call-action', onNativeCallAction);
    window.addEventListener('focus', onNativeCallAction);
    return () => {
      window.removeEventListener('vibe-native-call-action', onNativeCallAction);
      window.removeEventListener('focus', onNativeCallAction);
    };
  }, [profile, acceptCallSession, notify]);

  // Android predictive back button / swipe-back coordination
  const canNavigateBack = Boolean(
    (updater.announcementOpen && !updater.announcementMandatory) ||
      updater.modalOpen ||
      viewingStatusGroup ||
      showStatusCreator ||
      showStarred ||
      showNewGroup ||
      selectedChatId ||
      (activeTab === 'chats' && showArchived) ||
      (activeTab === 'settings' && inSettingsSubView) ||
      activeTab !== 'chats'
  );

  useEffect(() => {
    setAndroidCanGoBack(canNavigateBack);
  }, [canNavigateBack]);

  useEffect(() => {
    const onAndroidBack = () => {
      // 1. Dismiss virtual keyboard first if an input/textarea is focused
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT') &&
        document.visibilityState === 'visible'
      ) {
        activeEl.blur();
        return;
      }

      // 2. Close active global modals
      if (updater.announcementOpen) {
        if (!updater.announcementMandatory) {
          updater.snoozeAnnouncement();
        }
        return;
      }
      if (updater.modalOpen) {
        updater.dismissModal();
        return;
      }
      if (viewingStatusGroup) {
        setViewingStatusGroup(null);
        return;
      }
      if (showStatusCreator) {
        setShowStatusCreator(false);
        return;
      }
      if (showStarred) {
        setShowStarred(false);
        return;
      }
      if (showNewGroup) {
        setShowNewGroup(false);
        return;
      }

      // 3. Inside an open chat: close chat-level overlays first, then exit chat
      if (selectedChatId) {
        const ev = new CustomEvent('vibe-chat-back', { cancelable: true });
        const notPrevented = window.dispatchEvent(ev);
        if (notPrevented) {
          setSelectedChatId(null);
        }
        return;
      }

      // 4. Inside Archived Chats view: return to main Chats list
      if (activeTab === 'chats' && showArchived) {
        setShowArchived(false);
        return;
      }

      // 5. Inside a Settings sub-view (e.g., Themes): pop back to Settings root
      if (activeTab === 'settings' && inSettingsSubView) {
        const ev = new CustomEvent('vibe-settings-back', { cancelable: true });
        window.dispatchEvent(ev);
        return;
      }

      // 6. Return from secondary tabs to Chats home
      if (activeTab !== 'chats') {
        setActiveTab('chats');
      }
    };

    window.addEventListener('vibe-android-back', onAndroidBack);
    return () => window.removeEventListener('vibe-android-back', onAndroidBack);
  }, [
    updater.announcementOpen,
    updater.announcementMandatory,
    updater.snoozeAnnouncement,
    updater.modalOpen,
    updater.dismissModal,
    viewingStatusGroup,
    showStatusCreator,
    showStarred,
    showNewGroup,
    selectedChatId,
    showArchived,
    activeTab,
    inSettingsSubView,
  ]);

  const handleAllowNotifications = async () => {
    const result = await requestAppNotificationPermission();
    setNotifStatus(result);
    if (result === 'granted') {
      if (profile) {
        await updatePrivateSettings(profile.uid, { notificationsEnabled: true });
      }
      notify('Notifications enabled for messages & updates', 'success');
      sendAppNotification({
        title: 'VIBE Notifications Enabled',
        body: 'You will be notified for new messages, calls, and updates from friends.',
        kind: 'message',
      });
    } else if (result === 'denied') {
      markNotificationPromptDismissed();
      setNotifDismissed(true);
      notify('Notifications blocked — you can enable them in phone settings anytime.', 'info');
    }
  };

  const totalUnread = useMemo(
    () => computeTotalUnreadCount(conversations, memberStates, profile?.uid, blockedIds),
    [conversations, memberStates, profile?.uid, blockedIds]
  );

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedChatId) || null,
    [conversations, selectedChatId]
  );

  const openChat = (convId: string) => {
    setSelectedChatId(convId);
    setShowArchived(Boolean(memberStates[convId]?.archived));
    setActiveTab('chats');
  };

  const handleStartCall = (targetUid: string, targetName: string) => {
    if (!profile || !selectedConversation) return;
    if (activeCallRef.current || incomingCallRef.current) {
      notify('A call is already in progress.', 'info');
      return;
    }
    if (blockedIds.includes(targetUid)) {
      notify('Calling is disabled for blocked contacts.', 'error');
      return;
    }
    const nextConfig: ActiveCallConfig = {
      mode: 'outgoing',
      callId: `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      conversationId: selectedConversation.id,
      kind: 'voice',
      peerName: targetName,
      peerPhotoURL: profilesCache[targetUid]?.photoURL || '',
      myUid: profile.uid,
      myName: profile.displayName,
      myPhotoURL: profile.photoURL,
      targetUid,
    };
    activeCallRef.current = nextConfig;
    setActiveCall(nextConfig);
  };

  if (!authReady || !splashDone || (firebaseUser && !profileLoaded)) {
    return (
      <SplashScreen
        themeId={activeThemeId}
        mode={resolvedColorMode}
        palette={activePalette}
        floatingHeartsEnabled={settings?.floatingHeartsEnabled !== false}
      />
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified || !profile) {
    return (
      <>
        <OfflineIndicator />
        <AuthOnboarding />
      </>
    );
  }

  // Hide mobile bottom tab bar inside active chat OR when mobile virtual keyboard is open
  const hideMobileNav = (activeTab === 'chats' && !!selectedConversation) || keyboardOpen;

  return (
    <div className="h-app-screen w-full flex overflow-hidden bg-[var(--vibe-app-bg)] text-[var(--vibe-text)]">
      <OfflineIndicator />

      {/* Desktop Left Navigation Rail */}
      <aside
        className="hidden lg:flex w-20 xl:w-60 shrink-0 flex-col justify-between border-r border-[var(--vibe-border)] p-3 xl:p-4"
        style={{ backgroundColor: 'var(--vibe-sidebar-bg)' }}
      >
        <div className="space-y-6">
          <div className="flex items-center justify-center xl:justify-start gap-2.5 px-1 pt-1">
            <VibeMark size={34} />
            <span className="hidden xl:inline text-lg font-extrabold font-display tracking-tight">
              VIBE
            </span>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              const badge =
                id === 'chats'
                  ? totalUnread
                  : id === 'friends'
                    ? incomingRequests.length
                    : 0;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`relative w-full h-11 px-3 rounded-2xl flex items-center justify-center xl:justify-start gap-3 text-sm font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-[var(--vibe-accent-soft)]'
                      : 'hover:bg-[var(--vibe-surface-elevated)]'
                  }`}
                  style={{
                    color: active ? 'var(--vibe-nav-active)' : 'var(--vibe-nav-inactive)',
                  }}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="hidden xl:inline truncate">{label}</span>
                  {badge > 0 && (
                    <span
                      className="xl:ml-auto absolute top-1.5 right-2 xl:static min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums"
                      style={{
                        backgroundColor: 'var(--vibe-accent)',
                        color: 'var(--vibe-accent-text)',
                      }}
                    >
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2">
          <button
            onClick={() => void toggleColorMode()}
            className="w-full h-10 px-3 rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/70 hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center xl:justify-start gap-2.5 text-xs font-semibold transition cursor-pointer"
            title={resolvedColorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={resolvedColorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {resolvedColorMode === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden xl:inline truncate">
              {resolvedColorMode === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className="w-full p-2 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center xl:justify-start gap-2.5 transition cursor-pointer"
          >
            <Avatar
              src={profile.photoURL}
              name={profile.displayName}
              size="sm"
              isOnline={profile.showOnlineStatus && isNetworkOnline && profile.isOnline !== false}
              showOnlineDot
            />
            <div className="hidden xl:block text-left min-w-0">
              <p className="text-xs font-bold truncate">{profile.displayName}</p>
              <p className="text-[11px] text-[var(--vibe-text-muted)] truncate">
                @{profile.username}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 h-full overflow-hidden flex flex-col">
        {notifStatus === 'default' && !notifDismissed && !selectedConversation && (
          <div className="shrink-0 z-30 pt-safe bg-[var(--vibe-surface)] border-b border-[var(--vibe-border)]">
            <div className="px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--vibe-accent-soft)',
                    color: 'var(--vibe-accent)',
                  }}
                >
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight truncate">
                    Allow VIBE notifications
                  </p>
                  <p className="text-[11px] text-[var(--vibe-text-muted)] leading-tight truncate">
                    Get instant alerts for calls, messages &amp; friend updates
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => void handleAllowNotifications()}
                  className="h-8 px-3 rounded-xl text-xs font-semibold cursor-pointer active:scale-95 transition"
                  style={{
                    backgroundColor: 'var(--vibe-accent)',
                    color: 'var(--vibe-accent-text)',
                  }}
                >
                  Allow
                </button>
                <button
                  onClick={() => {
                    markNotificationPromptDismissed();
                    setNotifDismissed(true);
                  }}
                  className="w-8 h-8 rounded-xl text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                  aria-label="Dismiss notification prompt"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
        <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
          {activeTab === 'chats' && (
            <div className="h-full flex">
              {/* Left Conversation Panel */}
              <div
                className={`${
                  selectedConversation ? 'hidden lg:block' : 'block'
                } w-full lg:w-80 xl:w-96 shrink-0 h-full`}
              >
                {showArchived ? (
                  <ArchivedChatsView
                    selectedId={selectedChatId}
                    onSelect={(id) => setSelectedChatId(id)}
                    onBack={() => setShowArchived(false)}
                  />
                ) : (
                  <ConversationList
                    selectedId={selectedChatId}
                    onSelect={(id) => setSelectedChatId(id)}
                    onOpenNewGroup={() => setShowNewGroup(true)}
                    onOpenStarred={() => setShowStarred(true)}
                    onOpenArchived={() => setShowArchived(true)}
                    onOpenStatusCreator={() => setShowStatusCreator(true)}
                    onViewStatus={(group) => setViewingStatusGroup(group)}
                  />
                )}
              </div>

              {/* Right Active Chat Panel */}
              <div
                className={`${
                  selectedConversation ? 'block' : 'hidden lg:flex'
                } flex-1 min-w-0 h-full`}
              >
                {selectedConversation ? (
                  <motion.div
                    key={selectedConversation.id}
                    initial={{ opacity: 0.85, x: 18 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full h-full"
                  >
                    <ChatWindow
                      conversation={selectedConversation}
                      onBack={() => setSelectedChatId(null)}
                      onStartCall={handleStartCall}
                    />
                  </motion.div>
                ) : (
                  (() => {
                    const selfChat = conversations.find((c) => c.type === 'self');
                    const themeObj =
                      VIBE_THEMES.find((t) => t.id === activeThemeId) || VIBE_THEMES[0];
                    const decor = THEME_DECOR_META[activeThemeId] || THEME_DECOR_META.default;
                    const firstName = profile.displayName.split(' ')[0] || profile.username;
                    return (
                      <div className="relative w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[var(--vibe-chat-bg)] overflow-hidden">
                        {/* Theme Wallpaper & Gradient Backdrop */}
                        {resolvedHomeWallpaper && (
                          <div
                            className="pointer-events-none absolute inset-0 bg-cover bg-center"
                            style={{
                              backgroundImage: `url(${resolvedHomeWallpaper})`,
                              opacity: activePalette.wallpaperOpacity ?? 0.28,
                            }}
                          />
                        )}
                        {activePalette.gradientBg && (
                          <div
                            className="pointer-events-none absolute inset-0"
                            style={{ background: activePalette.gradientBg }}
                          />
                        )}

                        {/* Bespoke Theme Homescreen Decorative Elements + Ambient Motion */}
                        <ThemeDecorations
                          themeId={activeThemeId}
                          mode={resolvedColorMode}
                          variant="stage"
                          floatingHeartsEnabled={settings?.floatingHeartsEnabled !== false}
                          effectsEnabled={settings?.homeEffectsEnabled !== false}
                        />

                        <div className="relative z-10 max-w-md w-full">
                          <div className="flex justify-center mb-5">
                            <div className="p-2 rounded-[22px] bg-[var(--vibe-surface)]/80 backdrop-blur-md border border-[var(--vibe-border)] shadow-lg">
                              <VibeMark size={54} className="rounded-2xl" />
                            </div>
                          </div>

                          <p className="text-xs font-medium text-[var(--vibe-text-muted)]">
                            {themeObj.name} · {decor.decorLabel}
                          </p>
                          <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-balance">
                            Welcome home, {firstName}
                          </h2>
                          <p className="mt-2 text-sm text-[var(--vibe-text-muted)] leading-relaxed">
                            {decor.homeQuote}
                          </p>

                          <div className="mt-7 grid grid-cols-3 gap-3 text-left">
                            {selfChat && (
                              <button
                                onClick={() => openChat(selfChat.id)}
                                className="p-3.5 rounded-2xl backdrop-blur-md border border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50 transition cursor-pointer"
                                style={{ backgroundColor: 'var(--vibe-card-bg)' }}
                              >
                                <Bookmark
                                  className="w-4 h-4 mb-2"
                                  style={{ color: 'var(--vibe-accent)' }}
                                />
                                <p className="text-xs font-bold truncate">Notes to Self</p>
                                <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5 truncate">
                                  Private space
                                </p>
                              </button>
                            )}
                            <button
                              onClick={() => setActiveTab('friends')}
                              className="p-3.5 rounded-2xl backdrop-blur-md border border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50 transition cursor-pointer"
                              style={{ backgroundColor: 'var(--vibe-card-bg)' }}
                            >
                              <UserPlus
                                className="w-4 h-4 mb-2"
                                style={{ color: 'var(--vibe-accent)' }}
                              />
                              <p className="text-xs font-bold truncate">Find Friends</p>
                              <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5 truncate">
                                By @username
                              </p>
                            </button>
                            <button
                              onClick={() => setShowNewGroup(true)}
                              className="p-3.5 rounded-2xl backdrop-blur-md border border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50 transition cursor-pointer"
                              style={{ backgroundColor: 'var(--vibe-card-bg)' }}
                            >
                              <Users
                                className="w-4 h-4 mb-2"
                                style={{ color: 'var(--vibe-accent)' }}
                              />
                              <p className="text-xs font-bold truncate">New Group</p>
                              <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5 truncate">
                                Close circle
                              </p>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            </div>
          )}

          {activeTab === 'friends' && (
            <div className="h-full pt-safe touch-scroll">
              <FriendsView onOpenChat={openChat} />
            </div>
          )}
          {activeTab === 'memories' && (
            <div className="h-full pt-safe touch-scroll">
              <MemoriesView onOpenChat={openChat} />
            </div>
          )}
          {activeTab === 'settings' && (
            <div className="h-full pt-safe touch-scroll">
              <SettingsView onSubViewChange={setInSettingsSubView} updater={updater} />
            </div>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (4 primary tabs — Themes live cleanly inside Settings) */}
      {!hideMobileNav && (
        <nav
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 backdrop-blur-md border-t border-[var(--vibe-border)] pb-safe px-safe"
          style={{ backgroundColor: 'color-mix(in srgb, var(--vibe-nav-bg) 94%, transparent)' }}
        >
          <div className="grid grid-cols-4 h-15 items-center">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              const badge =
                id === 'chats'
                  ? totalUnread
                  : id === 'friends'
                    ? incomingRequests.length
                    : 0;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className="relative h-full min-w-[44px] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition cursor-pointer"
                  style={{
                    color: active ? 'var(--vibe-nav-active)' : 'var(--vibe-nav-inactive)',
                  }}
                >
                  <Icon className="w-[21px] h-[21px]" />
                  <span className="text-[10px] font-semibold tracking-tight">{label}</span>
                  {badge > 0 && (
                    <span
                      className="absolute top-1.5 right-1/4 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums"
                      style={{
                        backgroundColor: 'var(--vibe-accent)',
                        color: 'var(--vibe-accent-text)',
                      }}
                    >
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Modals & Real-Time Overlays */}
      {showNewGroup && (
        <NewGroupModal
          onClose={() => setShowNewGroup(false)}
          onCreated={(id) => {
            setShowNewGroup(false);
            openChat(id);
          }}
        />
      )}

      {showStarred && (
        <StarredMessagesModal
          onClose={() => setShowStarred(false)}
          onOpenChat={openChat}
        />
      )}

      {showStatusCreator && <StatusCreatorModal onClose={() => setShowStatusCreator(false)} />}

      {viewingStatusGroup && (
        <StatusViewerModal
          group={viewingStatusGroup}
          onClose={() => setViewingStatusGroup(null)}
        />
      )}

      {(incomingCall || openedNotificationCall) && !activeCall && (
        <IncomingCallBanner
          call={(incomingCall || openedNotificationCall)!}
          onDecline={() => {
            const target = (incomingCall || openedNotificationCall)!;
            setOpenedNotificationCall(null);
            dismissIncomingCallAlert(target.id);
            void endCallSession(target.id, 'declined');
          }}
          onAccept={() => acceptCallSession((incomingCall || openedNotificationCall)!)}
        />
      )}

      {activeCall && (
        <ActiveCallModal config={activeCall} onEnded={handleActiveCallEnded} />
      )}

      {pendingSharedText && (
        <ShareTargetModal
          sharedText={pendingSharedText}
          onClose={() => setPendingSharedText('')}
          onSentToConversation={(convId) => {
            setPendingSharedText('');
            openChat(convId);
          }}
        />
      )}

      {updater.announcementOpen && updater.remoteAnnouncement && (
        <ReleaseAnnouncementModal
          installed={updater.installed}
          announcement={updater.remoteAnnouncement}
          isMandatory={updater.announcementMandatory}
          matchingRelease={updater.latestRelease}
          progress={updater.downloadProgress}
          onStartInAppUpdate={() => void updater.startDownload()}
          onCancelDownload={updater.cancelDownload}
          onOpenInstallPermission={updater.openAndroidInstallPermission}
          onRetryInstall={updater.retryAndroidInstall}
          onMaybeLater={updater.snoozeAnnouncement}
          onDismissForVersion={updater.dismissAnnouncement}
        />
      )}

      {!updater.announcementOpen && updater.modalOpen && updater.latestRelease && (
        <UpdateModal
          installed={updater.installed}
          release={updater.latestRelease}
          progress={updater.downloadProgress}
          onDownloadAndUpdate={() => void updater.startDownload()}
          onNotNow={updater.dismissModal}
          onCancelDownload={updater.cancelDownload}
          onOpenInstallPermission={updater.openAndroidInstallPermission}
          onRetryInstall={updater.retryAndroidInstall}
        />
      )}

      {!updater.announcementOpen && !updater.modalOpen && updater.whatsNewOpen && (
        <WhatsNewModal
          installed={updater.installed}
          entry={updater.whatsNewEntry}
          previousVersion={updater.whatsNewPreviousVersion}
          onClose={updater.dismissWhatsNew}
        />
      )}

      {/* Subtle Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 lg:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-xs">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="rounded-2xl px-4 py-2.5 text-xs font-semibold shadow-lg border border-[var(--vibe-border)] bg-[var(--vibe-surface)] flex items-center justify-between gap-3"
            >
              <span
                className={
                  t.tone === 'error'
                    ? 'text-rose-500'
                    : t.tone === 'love'
                      ? 'text-rose-500'
                      : 'text-[var(--vibe-text)]'
                }
              >
                {t.message}
              </span>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
