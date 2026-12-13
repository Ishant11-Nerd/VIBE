import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bookmark,
  Heart,
  MessageCircle,
  Moon,
  Palette,
  Settings as SettingsIcon,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useVibe } from './context/VibeContext';
import { useMobileViewport } from './hooks/useMobileViewport';
import { ApkGoogleAuthBridge, AuthOnboarding } from './components/auth/AuthOnboarding';
import { isApkAuthBridgeMode } from './lib/nativeAuth';
import {
  ActiveCallConfig,
  ActiveCallModal,
  IncomingCallBanner,
} from './components/calls/CallOverlay';
import { ChatWindow } from './components/chat/ChatWindow';
import { ConversationList } from './components/chat/ConversationList';
import { NewGroupModal } from './components/chat/NewGroupModal';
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
import { ThemeStoreView } from './components/themes/ThemeStoreView';
import { THEME_DECOR_META, ThemeDecorations } from './components/themes/ThemeDecorations';
import { VIBE_THEMES } from './lib/themes';
import { endCallSession } from './lib/webrtc';
import { DailyStatus, NavTab } from './types/vibe';

const NAV_ITEMS: { id: NavTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'chats', label: 'Chats', Icon: MessageCircle },
  { id: 'friends', label: 'Friends', Icon: Users },
  { id: 'themes', label: 'Themes', Icon: Palette },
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
    incomingRequests,
    incomingCall,
    activePalette,
    activeThemeId,
    colorMode,
    toggleColorMode,
    toasts,
    dismissToast,
    inviteUsername,
  } = useVibe();

  const { keyboardOpen } = useMobileViewport();

  const [splashDone, setSplashDone] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (
      tabParam === 'chats' ||
      tabParam === 'friends' ||
      tabParam === 'themes' ||
      tabParam === 'memories' ||
      tabParam === 'settings'
    ) {
      return tabParam;
    }
    return 'chats';
  });
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const [showStatusCreator, setShowStatusCreator] = useState(false);
  const [viewingStatus, setViewingStatus] = useState<DailyStatus | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallConfig | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), 600);
    return () => window.clearTimeout(timer);
  }, []);

  // Automatically navigate to Friends tab if user opened an ?invite=username link
  useEffect(() => {
    if (profile && inviteUsername) {
      setActiveTab('friends');
    }
  }, [profile, inviteUsername]);

  const totalUnread = useMemo(
    () =>
      Object.values(memberStates).reduce((acc, m) => acc + (m.archived ? 0 : m.unreadCount || 0), 0),
    [memberStates]
  );

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedChatId) || null,
    [conversations, selectedChatId]
  );

  const openChat = (convId: string) => {
    setSelectedChatId(convId);
    setActiveTab('chats');
  };

  const handleStartCall = (kind: 'voice' | 'video', targetUid: string, targetName: string) => {
    if (!profile || !selectedConversation) return;
    setActiveCall({
      mode: 'outgoing',
      callId: `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      conversationId: selectedConversation.id,
      kind,
      peerName: targetName,
      myUid: profile.uid,
      myName: profile.displayName,
      myPhotoURL: profile.photoURL,
      targetUid,
    });
  };

  const apkAuthBridge = useMemo(() => isApkAuthBridgeMode(), []);

  if (apkAuthBridge.active) {
    return (
      <>
        <OfflineIndicator />
        <ApkGoogleAuthBridge state={apkAuthBridge.state} />
      </>
    );
  }

  if (!authReady || !splashDone || (firebaseUser && !profileLoaded)) {
    return <SplashScreen />;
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
      <aside className="hidden lg:flex w-20 xl:w-60 shrink-0 flex-col justify-between bg-[var(--vibe-surface)] border-r border-[var(--vibe-border)] p-3 xl:p-4">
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
                      : 'text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)] hover:text-[var(--vibe-text)]'
                  }`}
                  style={active ? { color: 'var(--vibe-accent)' } : undefined}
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
            title={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {colorMode === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden xl:inline truncate">
              {colorMode === 'dark' ? 'Light Mode' : 'Dark Mode'}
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
              isOnline={profile.showOnlineStatus}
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
      <main className="flex-1 min-w-0 h-full overflow-hidden">
        {activeTab === 'chats' && (
          <div className="h-full flex">
            {/* Left Conversation Panel */}
            <div
              className={`${
                selectedConversation ? 'hidden lg:block' : 'block'
              } w-full lg:w-80 xl:w-96 shrink-0 h-full`}
            >
              <ConversationList
                selectedId={selectedChatId}
                onSelect={(id) => setSelectedChatId(id)}
                onOpenNewGroup={() => setShowNewGroup(true)}
                onOpenStarred={() => setShowStarred(true)}
                onOpenStatusCreator={() => setShowStatusCreator(true)}
                onViewStatus={(st) => setViewingStatus(st)}
              />
            </div>

            {/* Right Active Chat Panel with crisp Apple-like slide-in transition */}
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
                      {activePalette.wallpaper && (
                        <div
                          className="pointer-events-none absolute inset-0 bg-cover bg-center"
                          style={{
                            backgroundImage: `url(${activePalette.wallpaper})`,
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

                      {/* Bespoke Theme Homescreen Decorative Elements */}
                      <ThemeDecorations
                        themeId={activeThemeId}
                        mode={colorMode}
                        variant="stage"
                        floatingHeartsEnabled={settings?.floatingHeartsEnabled !== false}
                      />

                      <div className="relative z-10 max-w-md w-full">
                        <div className="flex justify-center mb-5">
                          <div className="p-2 rounded-[22px] bg-[var(--vibe-surface)]/80 backdrop-blur-md border border-[var(--vibe-border)] shadow-lg">
                            <VibeMark size={54} className="rounded-2xl" />
                          </div>
                        </div>

                        <p className="text-xs font-medium text-[var(--vibe-text-muted)]">
                          {themeObj.name} Theme · {decor.decorLabel}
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
                              className="p-3.5 rounded-2xl bg-[var(--vibe-surface)]/85 backdrop-blur-md border border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50 transition cursor-pointer"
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
                            className="p-3.5 rounded-2xl bg-[var(--vibe-surface)]/85 backdrop-blur-md border border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50 transition cursor-pointer"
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
                            onClick={() => setActiveTab('themes')}
                            className="p-3.5 rounded-2xl bg-[var(--vibe-surface)]/85 backdrop-blur-md border border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50 transition cursor-pointer"
                          >
                            <Palette
                              className="w-4 h-4 mb-2"
                              style={{ color: 'var(--vibe-accent)' }}
                            />
                            <p className="text-xs font-bold truncate">Theme Studio</p>
                            <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5 truncate">
                              10 live themes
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
        {activeTab === 'themes' && (
          <div className="h-full pt-safe touch-scroll">
            <ThemeStoreView />
          </div>
        )}
        {activeTab === 'memories' && (
          <div className="h-full pt-safe touch-scroll">
            <MemoriesView onOpenChat={openChat} />
          </div>
        )}
        {activeTab === 'settings' && (
          <div className="h-full pt-safe touch-scroll">
            <SettingsView />
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (iOS Home Indicator & Android Gesture Bar Safe) */}
      {!hideMobileNav && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--vibe-surface)]/92 backdrop-blur-md border-t border-[var(--vibe-border)] pb-safe px-safe">
          <div className="grid grid-cols-5 h-15 items-center">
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
                  style={{ color: active ? 'var(--vibe-accent)' : 'var(--vibe-text-muted)' }}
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

      {viewingStatus && (
        <StatusViewerModal status={viewingStatus} onClose={() => setViewingStatus(null)} />
      )}

      {incomingCall && !activeCall && (
        <IncomingCallBanner
          call={incomingCall}
          onDecline={() => void endCallSession(incomingCall.id, 'declined')}
          onAccept={() => {
            if (!incomingCall.offer) return;
            setActiveCall({
              mode: 'incoming',
              callId: incomingCall.id,
              conversationId: incomingCall.conversationId,
              kind: incomingCall.kind,
              peerName: incomingCall.callerName,
              peerPhotoURL: incomingCall.callerPhotoURL,
              myUid: profile.uid,
              myName: profile.displayName,
              myPhotoURL: profile.photoURL,
              targetUid: incomingCall.callerId,
              incomingOffer: incomingCall.offer,
            });
          }}
        />
      )}

      {activeCall && <ActiveCallModal config={activeCall} onEnded={() => setActiveCall(null)} />}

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
