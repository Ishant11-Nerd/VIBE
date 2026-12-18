import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  documentId,
  DocumentSnapshot,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  ArrowDown,
  ArrowLeft,
  Ban,
  CalendarClock,
  Copy,
  FileText,
  Film,
  Forward,
  Heart,
  Image as ImageIcon,
  Info,
  Mic,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Sparkles,
  Square,
  Star,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { usePresenceNow, useVibe } from '../../context/VibeContext';
import { useMobileViewport } from '../../hooks/useMobileViewport';
import {
  daysBetween,
  daysUntilNextOccurrence,
  formatChatDateSeparator,
  formatDuration,
  formatLastSeen,
  formatMessageTime,
  getLocalCalendarDayKey,
  isUserActuallyOnline,
} from '../../lib/dateUtils';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  trackFirestoreRead,
  trackListenerCreated,
  trackListenerRemoved,
} from '../../lib/firestoreDiagnostics';
import {
  compressImage,
  formatBytes,
  getBestAudioMimeType,
  isVideoFile,
  playNotificationChime,
  triggerHaptic,
  uploadMediaToStorage,
  useResolvedMediaUrl,
} from '../../lib/media';
import {
  extractLinksFromText,
  openExternalLink,
  splitTextWithLinks,
} from '../../lib/links';
import {
  formatReplyPreviewText,
  getMessageDeliveryState,
  shouldMarkConversationReadOnOpen,
} from '../../lib/messagingUtils';
import { isNativeAndroidApp } from '../../lib/nativeAuth';
import {
  getQuickReactionCategory,
  QUICK_REACTION_CATEGORIES,
  QuickReactionCategoryId,
} from '../../lib/quickReactions';
import { LITTLE_LOVE_MESSAGES, pickNonRepeatingLoveMessage, resolvePalette } from '../../lib/themes';
import {
  cancelScheduledMessage,
  dispatchScheduledMessage,
  editMessage,
  ensureMemberStateDoc,
  getConversationLoveNickname,
  loadOlderMessages,
  markConversationRead,
  markMessagesReadByUser,
  parseDirectPeerUidFromConvId,
  sendMessage,
  setTypingStatus,
  softDeleteMessage,
  starMessage,
  toggleMessageReaction,
  unblockUser,
} from '../../lib/vibeService';
import {
  Conversation,
  ConversationMember,
  Message,
  MessageEffect,
  ThemeId,
  UserProfile,
} from '../../types/vibe';
import { Avatar } from '../common/Avatar';
import { ThemeDecorations } from '../themes/ThemeDecorations';
import { ChatImageViewer } from './ChatImageViewer';
import { ChatInfoDrawer } from './ChatInfoDrawer';
import { ChatVideoPlayer } from './ChatVideoPlayer';
import { LinkPreviewCard } from './LinkPreviewCard';
import { MessageDeliveryTicks } from './MessageDeliveryTicks';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';

interface ChatWindowProps {
  conversation: Conversation;
  onBack: () => void;
  onStartCall: (targetUid: string, targetName: string) => void;
}

const QUICK_EMOJIS = ['❤️', '😂', '😍', '🔥', '🥹', '👍', '✨', '🎉', '🫶', '🙏', '🥰', '🌹'];
const REACTION_BAR = ['❤️', '😂', '😮', '😢', '🔥', '👍'];

const ChatMessageImage: React.FC<{
  src: string;
  alt: string;
  onOpen: () => void;
}> = ({ src, alt, onOpen }) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        className="mb-1.5 w-48 h-32 rounded-xl flex flex-col items-center justify-center gap-1 text-center px-3 border border-white/10 bg-black/15 cursor-pointer"
      >
        <ImageIcon className="w-5 h-5 opacity-70" />
        <span className="text-[11px] opacity-80">Photo unavailable · Tap to retry</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className="relative block mb-1.5 rounded-xl overflow-hidden p-0.5 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
      style={{ backgroundColor: 'var(--vibe-media-bg)' }}
      aria-label={`View photo ${alt}`}
    >
      {!loaded && <div className="w-48 h-36 rounded-xl skeleton-shimmer" />}
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`max-h-72 rounded-xl object-contain transition-opacity ${
          loaded ? 'opacity-100' : 'opacity-0 absolute inset-0 w-full h-full'
        }`}
      />
    </button>
  );
};

const ChatMessageMedia: React.FC<{
  msg: Message;
  isMine: boolean;
  onOpenImage: (src: string, name?: string) => void;
}> = ({ msg, isMine, onOpenImage }) => {
  const resolvedURL = useResolvedMediaUrl(msg.mediaURL);
  if (!msg.mediaURL) return null;

  if (!resolvedURL) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-48 h-32 rounded-xl skeleton-shimmer mb-1.5"
      />
    );
  }

  if (msg.type === 'image') {
    return (
      <ChatMessageImage
        src={resolvedURL}
        alt={msg.mediaName || 'Shared photo'}
        onOpen={() => onOpenImage(resolvedURL, msg.mediaName)}
      />
    );
  }

  if (msg.type === 'video') {
    return <ChatVideoPlayer src={resolvedURL} fileName={msg.mediaName} />;
  }

  if (msg.type === 'voice') {
    return (
      <VoiceMessagePlayer
        src={resolvedURL}
        durationSec={msg.mediaDuration}
        messageId={msg.id}
        isMine={isMine}
      />
    );
  }

  if (msg.type === 'file') {
    const isDataUrl = resolvedURL.startsWith('data:');
    return (
      <a
        href={resolvedURL}
        target={isDataUrl ? undefined : '_blank'}
        download={isDataUrl ? msg.mediaName || 'attachment' : undefined}
        rel={isDataUrl ? undefined : 'noreferrer'}
        onClick={(e) => e.stopPropagation()}
        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:opacity-90 transition mb-1"
        style={{ backgroundColor: 'var(--vibe-file-bg)' }}
      >
        <FileText className="w-5 h-5 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate">{msg.mediaName}</p>
          <p className="vibe-msg-time opacity-75">{formatBytes(msg.mediaSize)}</p>
        </div>
      </a>
    );
  }

  return null;
};

const ChatHeaderAvatar = React.memo<{
  conversationType: Conversation['type'];
  avatarURL?: string;
  otherProfile: UserProfile | null;
  headerTitle: string;
  isChatBlocked: boolean;
}>(({ conversationType, avatarURL, otherProfile, headerTitle, isChatBlocked }) => {
  const presenceNow = usePresenceNow();
  const isOtherOnline = isChatBlocked ? false : isUserActuallyOnline(otherProfile, presenceNow);
  return (
    <Avatar
      src={conversationType === 'group' ? avatarURL : otherProfile?.photoURL}
      name={headerTitle}
      size="sm"
      kind={conversationType === 'self' ? 'self' : conversationType === 'group' ? 'group' : 'user'}
      isOnline={isOtherOnline}
      showOnlineDot={conversationType === 'direct' && !isChatBlocked}
    />
  );
});

const ChatHeaderSubline = React.memo<{
  conversationType: Conversation['type'];
  memberCount: number;
  isChatBlocked: boolean;
  isBlockedByMe: boolean;
  typingNames: string[];
  otherProfile: UserProfile | null;
  isOtherProfileMissing: boolean;
}>(({
  conversationType,
  memberCount,
  isChatBlocked,
  isBlockedByMe,
  typingNames,
  otherProfile,
  isOtherProfileMissing,
}) => {
  const presenceNow = usePresenceNow();
  const isOtherOnline = isChatBlocked ? false : isUserActuallyOnline(otherProfile, presenceNow);
  return (
    <p className="text-[11px] sm:text-xs text-[var(--vibe-text-muted)] truncate">
      {isChatBlocked ? (
        isBlockedByMe ? (
          'Blocked · History preserved'
        ) : (
          'Unavailable'
        )
      ) : typingNames.length > 0 ? (
        <span
          style={{ color: 'var(--vibe-typing-color)' }}
          className="font-medium inline-flex items-center gap-1.5"
        >
          <span className="truncate">
            {conversationType === 'direct'
              ? 'typing'
              : `${typingNames.join(', ')} typing`}
          </span>
          <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
            <span
              className="w-1 h-1 rounded-full animate-vibe-typing-dot"
              style={{ backgroundColor: 'var(--vibe-typing-color)', animationDelay: '0ms' }}
            />
            <span
              className="w-1 h-1 rounded-full animate-vibe-typing-dot"
              style={{ backgroundColor: 'var(--vibe-typing-color)', animationDelay: '160ms' }}
            />
            <span
              className="w-1 h-1 rounded-full animate-vibe-typing-dot"
              style={{ backgroundColor: 'var(--vibe-typing-color)', animationDelay: '320ms' }}
            />
          </span>
        </span>
      ) : conversationType === 'self' ? (
        'Private space · Only visible to you'
      ) : conversationType === 'group' ? (
        `${memberCount} members`
      ) : isOtherOnline ? (
        'Online now'
      ) : otherProfile?.showLastSeen && otherProfile?.lastSeen ? (
        `Last seen ${formatLastSeen(otherProfile.lastSeen, presenceNow)}`
      ) : otherProfile?.username ? (
        `@${otherProfile.username}`
      ) : isOtherProfileMissing ? (
        'Profile unavailable · History preserved'
      ) : (
        'Syncing profile...'
      )}
    </p>
  );
});

export const ChatWindow: React.FC<ChatWindowProps> = ({
  conversation,
  onBack,
  onStartCall,
}) => {
  const {
    profile,
    settings,
    blockedIds,
    conversations,
    memberStates,
    profilesCache,
    missingProfileUids,
    ensureProfilesLoaded,
    isNetworkOnline,
    colorMode,
    setActiveThemeOverride,
    notify,
  } = useVibe();

  const [liveMessages, setLiveMessages] = useState<Message[]>([]);
  const [olderMessages, setOlderMessages] = useState<Message[]>([]);
  const [oldestLiveDoc, setOldestLiveDoc] = useState<DocumentSnapshot | null>(null);
  const [oldestPageDoc, setOldestPageDoc] = useState<DocumentSnapshot | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [optimisticMessages, setOptimisticMessages] = useState<Message[]>([]);
  const [otherMemberDoc, setOtherMemberDoc] = useState<ConversationMember | null>(null);
  const [groupMembersMap, setGroupMembersMap] = useState<Record<string, ConversationMember>>({});
  const [typingTick, setTypingTick] = useState(0);

  // Composer & interactive states
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachSheet, setShowAttachSheet] = useState(false);
  const [attachSheetTab, setAttachSheetTab] = useState<'attachments' | 'reactions'>('attachments');
  const [activeReactionCat, setActiveReactionCat] = useState<QuickReactionCategoryId>('love');
  const [sendingQuickText, setSendingQuickText] = useState<string | null>(null);
  const [showScheduler, setShowScheduler] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [selectedEffect, setSelectedEffect] = useState<MessageEffect>('none');
  const [selectedActionMsg, setSelectedActionMsg] = useState<Message | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // In-chat search, media lightbox & info drawer
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showInfo, setShowInfo] = useState(false);
  const [viewingImage, setViewingImage] = useState<{ src: string; name?: string } | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [heartBurstVisible, setHeartBurstVisible] = useState(false);
  const [isBlockedByOther, setIsBlockedByOther] = useState(false);
  const [confirmUnblockOpen, setConfirmUnblockOpen] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return (
      document.visibilityState === 'visible' &&
      (isNativeAndroidApp() ||
        typeof document.hasFocus !== 'function' ||
        document.hasFocus())
    );
  });
  const { viewportHeight } = useMobileViewport();

  // Voice recording state (iOS Safari MP4/AAC + Android WebM/Opus compatible)
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordFormatRef = useRef<{ mimeType: string; extension: string }>({
    mimeType: 'audio/mp4',
    extension: 'm4a',
  });

  // Touch gesture refs (edge swipe back + message swipe-right to reply)
  const edgeSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const msgSwipeStartRef = useRef<{ id: string; x: number; y: number } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const pendingCreatedAtRef = useRef<Map<string, number>>(new Map());
  const initialScrollConvRef = useRef<string | null>(null);
  const lastTimelineTailIdRef = useRef<string | null>(null);
  const isPrependingOlderRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const ackedDeliveredIdsRef = useRef<Set<string>>(new Set());
  const ackedReadIdsRef = useRef<Set<string>>(new Set());
  const clearedUnreadConvRef = useRef<string | null>(null);
  const quickSendLockRef = useRef<number>(0);
  const loveHistoryRef = useRef<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`vibe_love_history_${conversation.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          loveHistoryRef.current = parsed.filter((x): x is string => typeof x === 'string');
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    loveHistoryRef.current = [];
  }, [conversation.id]);

  // Apply per-chat theme dynamically to whole UI while chat is open
  useEffect(() => {
    const convTheme = (conversation.themeId || '') as ThemeId | '';
    if (convTheme) {
      setActiveThemeOverride(convTheme as ThemeId);
    } else if (conversation.loveMode?.enabled) {
      setActiveThemeOverride('love');
    } else {
      setActiveThemeOverride(null);
    }
    return () => setActiveThemeOverride(null);
  }, [conversation.id, conversation.themeId, conversation.loveMode?.enabled, setActiveThemeOverride]);

  const effectiveThemeId: ThemeId =
    (conversation.themeId as ThemeId) ||
    (conversation.loveMode?.enabled ? 'love' : settings?.activeThemeId || 'default');

  const chatPalette = useMemo(
    () => resolvePalette(effectiveThemeId, colorMode, settings?.customTheme),
    [effectiveThemeId, colorMode, settings?.customTheme]
  );

  const isLoveMode = Boolean(conversation.loveMode?.enabled || effectiveThemeId === 'love');

  const repairedMemberConvRef = useRef<Set<string>>(new Set());

  const otherUid =
    conversation.type === 'direct'
      ? conversation.memberIds.find((id) => id !== profile?.uid) ||
        parseDirectPeerUidFromConvId(conversation.id, profile?.uid) ||
        ''
      : '';
  const otherProfile = otherUid ? profilesCache[otherUid] || null : null;
  const isOtherProfileMissing = Boolean(otherUid && missingProfileUids[otherUid] && !otherProfile);
  const isBlockedByMe = Boolean(otherUid && blockedIds.includes(otherUid));
  const isChatBlocked =
    conversation.type === 'direct' && (isBlockedByMe || isBlockedByOther);

  useEffect(() => {
    if (otherUid && !otherProfile && !missingProfileUids[otherUid]) {
      void ensureProfilesLoaded([otherUid]);
    }
  }, [otherUid, otherProfile, missingProfileUids, ensureProfilesLoaded]);

  useEffect(() => {
    if (conversation.type !== 'direct' || !otherUid || !profile?.uid) {
      setIsBlockedByOther(false);
      return;
    }
    const path = `users/${otherUid}/blocked/${profile.uid}`;
    const listenerId = trackListenerCreated('blocked', path);
    const unsub = onSnapshot(
      doc(db, 'users', otherUid, 'blocked', profile.uid),
      (snap) => {
        trackFirestoreRead('blocked', snap.exists() ? 1 : 0, path);
        setIsBlockedByOther(snap.exists());
      },
      () => setIsBlockedByOther(false)
    );
    return () => {
      trackListenerRemoved(listenerId);
      unsub();
    };
  }, [conversation.type, otherUid, profile?.uid]);

  // Track active focus & foreground visibility so backgrounded OR unfocused windows never prematurely mark messages read
  useEffect(() => {
    const checkWindowActive = () =>
      document.visibilityState === 'visible' &&
      (isNativeAndroidApp() ||
        typeof document.hasFocus !== 'function' ||
        document.hasFocus());
    const syncVis = () => setIsPageVisible(checkWindowActive());
    const onNativeLife = (ev: Event) => {
      const state = (ev as CustomEvent<string>).detail;
      if (state === 'active') setIsPageVisible(checkWindowActive());
      else if (state === 'background') setIsPageVisible(false);
    };
    syncVis();
    document.addEventListener('visibilitychange', syncVis);
    window.addEventListener('focus', syncVis);
    window.addEventListener('blur', syncVis);
    window.addEventListener('vibe-app-lifecycle', onNativeLife as EventListener);
    return () => {
      document.removeEventListener('visibilitychange', syncVis);
      window.removeEventListener('focus', syncVis);
      window.removeEventListener('blur', syncVis);
      window.removeEventListener('vibe-app-lifecycle', onNativeLife as EventListener);
    };
  }, []);

  const fallbackPeerName = useMemo(() => {
    if (!otherUid) return '';
    for (const m of liveMessages) {
      if (m.senderId === otherUid && m.senderName?.trim()) return m.senderName.trim();
    }
    for (const m of olderMessages) {
      if (m.senderId === otherUid && m.senderName?.trim()) return m.senderName.trim();
    }
    return '';
  }, [otherUid, liveMessages, olderMessages]);

  const headerTitle =
    conversation.type === 'self'
      ? conversation.name || 'Notes to Self'
      : conversation.type === 'group'
        ? conversation.name || 'Group Chat'
        : getConversationLoveNickname(conversation, otherUid) ||
          otherProfile?.displayName?.trim() ||
          (otherProfile?.username ? `@${otherProfile.username}` : '') ||
          fallbackPeerName ||
          (isOtherProfileMissing ? 'Account unavailable' : 'Loading contact...');

  // Live messages listener (latest 40 messages, deterministic newest-at-bottom ordering)
  useEffect(() => {
    setLoadingInitial(true);
    setLiveMessages([]);
    setOlderMessages([]);
    setOldestLiveDoc(null);
    setOldestPageDoc(null);
    setHasMoreOlder(true);
    setOptimisticMessages([]);
    pendingCreatedAtRef.current.clear();
    initialScrollConvRef.current = null;
    lastTimelineTailIdRef.current = null;

    const path = `conversations/${conversation.id}/messages`;
    const listenerId = trackListenerCreated('messages', path);
    const q = query(
      collection(db, 'conversations', conversation.id, 'messages'),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(40)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        trackFirestoreRead('messages', snap.size, path);
        const baseNow = Date.now();
        const docs = snap.docs.map((d, idx) => {
          const data = d.data() as Omit<Message, 'id'>;
          if (!data.createdAt && !pendingCreatedAtRef.current.has(d.id)) {
            // Keep pending local serverTimestamp writes at the newest end
            pendingCreatedAtRef.current.set(d.id, baseNow + (snap.docs.length - idx));
          }
          return {
            id: d.id,
            ...data,
            _pendingWrite: d.metadata.hasPendingWrites,
          };
        });
        setLiveMessages(docs);
        setOldestLiveDoc(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
        if (snap.docs.length < 40) setHasMoreOlder(false);
        setOptimisticMessages([]);
        setLoadingInitial(false);
      },
      (err) => {
        setLoadingInitial(false);
        handleFirestoreError(err, OperationType.LIST, path, false);
      }
    );

    return () => {
      trackListenerRemoved(listenerId);
      unsub();
    };
  }, [conversation.id]);

  const myVibeMember = memberStates[conversation.id];

  // Self-heal missing current-user member doc using VibeContext memberStates without an extra listener
  useEffect(() => {
    if (
      profile?.uid &&
      !myVibeMember &&
      !repairedMemberConvRef.current.has(conversation.id)
    ) {
      repairedMemberConvRef.current.add(conversation.id);
      void ensureMemberStateDoc(
        conversation.id,
        profile.uid,
        conversation.adminIds?.includes(profile.uid) ? 'admin' : 'member'
      );
    }
  }, [conversation.id, conversation.adminIds, myVibeMember, profile?.uid]);

  // Live peer/group member listener (avoids subscribing to the whole members subcollection in self/direct chats)
  useEffect(() => {
    setOtherMemberDoc(null);
    setGroupMembersMap({});

    if (conversation.type === 'self') {
      return;
    }

    if (conversation.type === 'direct') {
      if (!otherUid) return;
      const path = `conversations/${conversation.id}/members/${otherUid}`;
      const listenerId = trackListenerCreated('members', path);
      const unsub = onSnapshot(
        doc(db, 'conversations', conversation.id, 'members', otherUid),
        (snap) => {
          trackFirestoreRead('members', snap.exists() ? 1 : 0, path);
          setOtherMemberDoc(snap.exists() ? (snap.data() as ConversationMember) : null);
        },
        (err) => handleFirestoreError(err, OperationType.GET, path, false)
      );
      return () => {
        trackListenerRemoved(listenerId);
        unsub();
      };
    }

    const path = `conversations/${conversation.id}/members`;
    const listenerId = trackListenerCreated('members', path);
    const q = query(collection(db, 'conversations', conversation.id, 'members'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        trackFirestoreRead('members', snap.size, path);
        const map: Record<string, ConversationMember> = {};
        snap.forEach((d) => {
          map[d.id] = d.data() as ConversationMember;
        });
        setGroupMembersMap(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path, false)
    );
    return () => {
      trackListenerRemoved(listenerId);
      unsub();
    };
  }, [conversation.id, conversation.type, otherUid]);

  const membersMap = useMemo<Record<string, ConversationMember>>(() => {
    if (conversation.type === 'group') {
      const merged = { ...groupMembersMap };
      if (profile?.uid && myVibeMember && !merged[profile.uid]) {
        merged[profile.uid] = myVibeMember;
      }
      return merged;
    }
    const map: Record<string, ConversationMember> = {};
    if (profile?.uid && myVibeMember) {
      map[profile.uid] = myVibeMember;
    }
    if (conversation.type === 'direct' && otherUid && otherMemberDoc) {
      map[otherUid] = otherMemberDoc;
    }
    return map;
  }, [conversation.type, groupMembersMap, myVibeMember, otherMemberDoc, otherUid, profile?.uid]);

  const knownMemberIds = useMemo(() => {
    const ids = Object.keys(membersMap);
    return ids.length > 0 ? ids : conversation.memberIds;
  }, [membersMap, conversation.memberIds]);

  // Reset local receipt dedupe caches when switching conversations
  useEffect(() => {
    ackedDeliveredIdsRef.current.clear();
    ackedReadIdsRef.current.clear();
    clearedUnreadConvRef.current = null;
  }, [conversation.id]);

  // Mark conversation read + update granular delivered/read receipts (focus-aware, commit-verified & reconnect-safe)
  const myMember = profile?.uid ? membersMap[profile.uid] : undefined;
  const myMemberUnread = myMember?.unreadCount || 0;
  const myMemberLastReadMs = myMember?.lastReadAt?.toMillis?.() || 0;
  const convLastMessageMs = conversation.lastMessageAt?.toMillis?.() || 0;
  useEffect(() => {
    if (!profile || !isNetworkOnline) return;
    let cancelled = false;

    if (isPageVisible) {
      if (
        shouldMarkConversationReadOnOpen({
          memberUnreadCount: myMemberUnread,
          memberLastReadMs: myMemberLastReadMs,
          convLastMessageMs,
          lastMessageSenderId: conversation.lastMessageSenderId,
          myUid: profile.uid,
          alreadyClearedInSession: clearedUnreadConvRef.current === conversation.id,
        })
      ) {
        void markConversationRead(conversation.id, profile.uid).then((ok) => {
          if (!cancelled && ok) {
            clearedUnreadConvRef.current = conversation.id;
          }
        });
      }
      if (liveMessages.length > 0 && !isChatBlocked) {
        void markMessagesReadByUser(
          conversation.id,
          liveMessages,
          profile.uid,
          profile.showReadReceipts !== false,
          {
            markRead: true,
            excludeDeliveredIds: ackedDeliveredIdsRef.current,
            excludeReadIds: ackedReadIdsRef.current,
            onAcked: (dIds, rIds) => {
              dIds.forEach((id) => ackedDeliveredIdsRef.current.add(id));
              rIds.forEach((id) => ackedReadIdsRef.current.add(id));
            },
          }
        );
      }
    } else if (liveMessages.length > 0 && !isChatBlocked) {
      // Backgrounded or unfocused: record delivery only, never read receipts or clearing unreadCount
      void markMessagesReadByUser(conversation.id, liveMessages, profile.uid, false, {
        markRead: false,
        excludeDeliveredIds: ackedDeliveredIdsRef.current,
        onAcked: (dIds) => {
          dIds.forEach((id) => ackedDeliveredIdsRef.current.add(id));
        },
      });
    }

    return () => {
      cancelled = true;
    };
  }, [
    conversation.id,
    conversation.lastMessageSenderId,
    convLastMessageMs,
    liveMessages,
    profile?.uid,
    profile?.showReadReceipts,
    isPageVisible,
    isNetworkOnline,
    myMemberUnread,
    myMemberLastReadMs,
    isChatBlocked,
  ]);

  // Auto-dispatch sender's scheduled messages when due
  useEffect(() => {
    if (!profile) return;
    const dueCheck = () => {
      const now = Date.now();
      for (const m of liveMessages) {
        if (
          m.status === 'scheduled' &&
          m.senderId === profile.uid &&
          m.scheduledFor &&
          m.scheduledFor.toMillis() <= now
        ) {
          void dispatchScheduledMessage(conversation, m);
        }
      }
    };
    dueCheck();
    const timer = window.setInterval(dueCheck, 15000);
    return () => window.clearInterval(timer);
  }, [liveMessages, conversation, profile?.uid]);

  const allVisibleMessages = useMemo(() => {
    const nowMs = Date.now();
    const byId = new Map<string, Message>();
    // Merge older -> live -> optimistic so newer snapshots always overwrite stale entries
    for (const m of [...olderMessages, ...liveMessages, ...optimisticMessages]) {
      if (m.status === 'cancelled') continue;
      if (m.status === 'scheduled' && m.senderId !== profile?.uid) continue;
      if (m.expiresAt && m.expiresAt.toMillis() <= nowMs) continue;
      byId.set(m.id, m);
    }

    const getSortMs = (m: Message): number => {
      if (m.createdAt && typeof m.createdAt.toMillis === 'function') {
        return m.createdAt.toMillis();
      }
      const existing = pendingCreatedAtRef.current.get(m.id);
      if (existing !== undefined) return existing;
      const fallback = m._optimistic ? Date.now() + 5000 : Date.now();
      pendingCreatedAtRef.current.set(m.id, fallback);
      return fallback;
    };

    const list = Array.from(byId.values()).sort((a, b) => {
      const diff = getSortMs(a) - getSortMs(b);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return list.filter(
        (m) =>
          m.text.toLowerCase().includes(q) ||
          m.mediaName.toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q)
      );
    }
    return list;
  }, [olderMessages, liveMessages, optimisticMessages, profile?.uid, searchQuery]);

  const scheduledForMe = useMemo(
    () => allVisibleMessages.filter((m) => m.status === 'scheduled' && m.senderId === profile?.uid),
    [allVisibleMessages, profile?.uid]
  );

  const timelineMessages = useMemo(
    () => allVisibleMessages.filter((m) => m.status === 'sent'),
    [allVisibleMessages]
  );

  const scrollToBottom = (smooth = true) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };

  // Guarantee conversation always opens at latest (bottom) message and stays pinned on new messages
  useEffect(() => {
    if (loadingInitial) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    const latestId =
      timelineMessages.length > 0 ? timelineMessages[timelineMessages.length - 1].id : null;

    if (initialScrollConvRef.current !== conversation.id) {
      initialScrollConvRef.current = conversation.id;
      lastTimelineTailIdRef.current = latestId;
      isNearBottomRef.current = true;
      requestAnimationFrame(() => {
        scrollToBottom(false);
        window.setTimeout(() => scrollToBottom(false), 90);
      });
      return;
    }

    if (isPrependingOlderRef.current) {
      isPrependingOlderRef.current = false;
      return;
    }

    const tailChanged = latestId !== lastTimelineTailIdRef.current;
    lastTimelineTailIdRef.current = latestId;
    if (!tailChanged) return;

    const latestMsg = timelineMessages[timelineMessages.length - 1];
    const isOwnNewMessage = latestMsg?.senderId === profile?.uid;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (isOwnNewMessage || distanceFromBottom < 220) {
      requestAnimationFrame(() => scrollToBottom(true));
    }
  }, [conversation.id, loadingInitial, timelineMessages, profile?.uid]);

  // When mobile keyboard opens or closes (viewportHeight changes), keep latest messages pinned
  // ONLY if the user was already near the bottom; never force-scroll users reading older history.
  useLayoutEffect(() => {
    if (loadingInitial) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [viewportHeight, loadingInitial]);

  const handleLoadOlder = async () => {
    const cursor = oldestPageDoc || oldestLiveDoc;
    if (!cursor || loadingOlder || !hasMoreOlder) return;
    const el = scrollContainerRef.current;
    const prevScrollHeight = el ? el.scrollHeight : 0;
    const prevScrollTop = el ? el.scrollTop : 0;

    setLoadingOlder(true);
    isPrependingOlderRef.current = true;
    try {
      const res = await loadOlderMessages(conversation.id, cursor, 35);
      setOlderMessages((prev) => [...res.messages, ...prev]);
      if (res.oldestDoc) setOldestPageDoc(res.oldestDoc);
      setHasMoreOlder(res.hasMore);

      // Preserve exact viewport anchor after older messages prepend
      requestAnimationFrame(() => {
        const container = scrollContainerRef.current;
        if (container && prevScrollHeight > 0) {
          const delta = container.scrollHeight - prevScrollHeight;
          if (delta > 0) {
            container.scrollTop = prevScrollTop + delta;
          }
        }
      });
    } catch {
      isPrependingOlderRef.current = false;
      notify('Could not load older messages.', 'error');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 140;
    setShowScrollBottom(distanceFromBottom > 280);
    if (el.scrollTop < 72 && hasMoreOlder && !loadingOlder && !loadingInitial && !searchQuery) {
      void handleLoadOlder();
    }
  };

  const isMobileComposer = useMemo(() => {
    if (typeof window === 'undefined') return false;
    if (isNativeAndroidApp()) return true;
    const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const noHover = window.matchMedia?.('(hover: none)')?.matches ?? false;
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    const touchNarrow = navigator.maxTouchPoints > 0 && window.innerWidth < 1024;
    return coarsePointer || noHover || mobileUA || touchNarrow;
  }, []);

  // Auto-expand multiline textarea smoothly up to ~6 lines, then scroll internally
  const resizeComposer = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '0px';
    const maxHeight = 148;
    const nextHeight = Math.min(Math.max(el.scrollHeight, 44), maxHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, []);

  useLayoutEffect(() => {
    resizeComposer();
  }, [draft, resizeComposer]);

  // Allow Android back button to dismiss chat-local sheets/drawers before leaving conversation
  useEffect(() => {
    const onChatBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (viewingImage) {
        e.preventDefault();
        setViewingImage(null);
      } else if (showInfo) {
        e.preventDefault();
        setShowInfo(false);
      } else if (showAttachSheet) {
        e.preventDefault();
        setShowAttachSheet(false);
      } else if (selectedActionMsg) {
        e.preventDefault();
        setSelectedActionMsg(null);
      } else if (forwardingMsg) {
        e.preventDefault();
        setForwardingMsg(null);
      } else if (showEmojiPicker) {
        e.preventDefault();
        setShowEmojiPicker(false);
      } else if (showSearch) {
        e.preventDefault();
        setShowSearch(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('vibe-chat-back', onChatBack);
    return () => window.removeEventListener('vibe-chat-back', onChatBack);
  }, [viewingImage, showInfo, showAttachSheet, selectedActionMsg, forwardingMsg, showEmojiPicker, showSearch]);

  // Clean up any active voice recording stream/timer on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      const rec = mediaRecorderRef.current;
      if (rec) {
        try {
          if (rec.state !== 'inactive') rec.stop();
        } catch {
          // ignore
        }
        rec.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!profile || conversation.type === 'self' || isChatBlocked) return;
    if (!value.trim()) {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      lastTypingEmitRef.current = 0;
      void setTypingStatus(conversation.id, profile.uid, false);
      return;
    }
    const now = Date.now();
    if (now - lastTypingEmitRef.current > 1800) {
      lastTypingEmitRef.current = now;
      void setTypingStatus(conversation.id, profile.uid, true);
    }
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      lastTypingEmitRef.current = 0;
      void setTypingStatus(conversation.id, profile.uid, false);
    }, 3000);
  };

  // Clear own typing state on conversation change or unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (profile && conversation.type !== 'self') {
        void setTypingStatus(conversation.id, profile.uid, false);
      }
    };
  }, [conversation.id, conversation.type, profile?.uid]);

  const hasAnyRemoteTyping = useMemo(
    () => Object.values(membersMap).some((m) => m.uid !== profile?.uid && m.isTyping),
    [membersMap, profile?.uid]
  );

  // Periodically expire stale remote typing flags after 8.5s
  useEffect(() => {
    if (!hasAnyRemoteTyping) return;
    const timer = window.setInterval(() => setTypingTick((t) => t + 1), 2000);
    return () => window.clearInterval(timer);
  }, [hasAnyRemoteTyping]);

  const typingMembers = useMemo(() => {
    const now = Date.now();
    return Object.values(membersMap)
      .filter((m) => {
        if (m.uid === profile?.uid || !m.isTyping) return false;
        const ts = m.typingUpdatedAt?.toMillis?.() || 0;
        return now - ts < 8500;
      })
      .map((m) => {
        const p = profilesCache[m.uid];
        return {
          uid: m.uid,
          name:
            getConversationLoveNickname(conversation, m.uid) ||
            p?.displayName ||
            'Someone',
          photoURL: p?.photoURL || '',
        };
      });
  }, [
    membersMap,
    profile?.uid,
    profilesCache,
    typingTick,
    conversation,
  ]);

  const typingNames = useMemo(() => typingMembers.map((m) => m.name), [typingMembers]);

  // Smoothly scroll typing bubble into view when user is already near the bottom
  useEffect(() => {
    if (typingMembers.length === 0) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 220) {
      scrollToBottom(true);
    }
  }, [typingMembers.length]);

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!profile) return;
    if (isChatBlocked) {
      notify('Messaging is disabled in a blocked chat.', 'error');
      return;
    }
    const text = draft.trim();
    if (!text) return;

    if (editingMsg) {
      await editMessage(conversation.id, editingMsg.id, text);
      setEditingMsg(null);
      setDraft('');
      notify('Message updated', 'success');
      return;
    }

    const scheduledDate = showScheduler && scheduleDateTime ? new Date(scheduleDateTime) : null;
    if (scheduledDate && scheduledDate.getTime() <= Date.now()) {
      notify('Pick a future date and time for a scheduled message.', 'error');
      return;
    }

    const tempId = `opt_${Date.now()}`;
    if (!scheduledDate) {
      setOptimisticMessages((prev) => [
        ...prev,
        {
          id: tempId,
          conversationId: conversation.id,
          senderId: profile.uid,
          senderName: profile.displayName,
          type: 'text',
          text,
          mediaURL: '',
          mediaName: '',
          mediaSize: 0,
          mediaMime: '',
          mediaDuration: 0,
          replyTo: replyTo
            ? {
                messageId: replyTo.id,
                senderName: replyTo.senderName,
                text: formatReplyPreviewText(replyTo.text, replyTo.type),
                type: replyTo.type,
              }
            : null,
          forwarded: false,
          edited: false,
          deleted: false,
          reactions: {},
          readBy: [profile.uid],
          deliveredTo: [profile.uid],
          effect: selectedEffect,
          status: 'sent',
          _optimistic: true,
        },
      ]);
    }

    const currentReply = replyTo;
    const currentEffect = selectedEffect;
    setDraft('');
    setReplyTo(null);
    setSelectedEffect('none');
    setShowScheduler(false);
    setScheduleDateTime('');
    setShowEmojiPicker(false);
    setShowAttachSheet(false);
    void setTypingStatus(conversation.id, profile.uid, false);

    try {
      await sendMessage({
        conversation,
        senderId: profile.uid,
        senderName: profile.displayName,
        type: 'text',
        text,
        replyTo: currentReply
          ? {
              messageId: currentReply.id,
              senderName: currentReply.senderName,
              text: currentReply.text || currentReply.type,
              type: currentReply.type,
            }
          : null,
        effect: currentEffect,
        scheduledFor: scheduledDate,
        knownMemberIds,
      });
      if (scheduledDate) {
        notify(`Message scheduled for ${scheduledDate.toLocaleString()}`, 'success');
      } else {
        scrollToBottom(true);
      }
    } catch (err) {
      setOptimisticMessages((prev) => prev.filter((m) => m.id !== tempId));
      const msg =
        err instanceof Error && err.message.toLowerCase().includes('permission')
          ? 'Message blocked by privacy settings.'
          : 'Failed to send message.';
      notify(msg, 'error');
    }
  };

  const handleSendLittleLove = async () => {
    if (!profile) return;
    if (isChatBlocked) {
      notify('Messaging is disabled in a blocked chat.', 'error');
      return;
    }
    const now = Date.now();
    if (now - quickSendLockRef.current < 450) return;
    quickSendLockRef.current = now;

    setShowAttachSheet(false);
    const { message: randomLine, nextHistory } = pickNonRepeatingLoveMessage(
      loveHistoryRef.current,
      LITTLE_LOVE_MESSAGES
    );
    loveHistoryRef.current = nextHistory;
    try {
      localStorage.setItem(`vibe_love_history_${conversation.id}`, JSON.stringify(nextHistory));
    } catch {
      // ignore storage errors
    }

    setHeartBurstVisible(true);
    if (settings?.loveSoundEnabled !== false) playNotificationChime('love');
    if (settings?.vibrationEnabled !== false) triggerHaptic([35, 45, 35]);
    setTimeout(() => setHeartBurstVisible(false), 1600);

    try {
      await sendMessage({
        conversation,
        senderId: profile.uid,
        senderName: profile.displayName,
        type: 'love',
        text: randomLine,
        effect: 'love_burst',
        knownMemberIds,
      });
      scrollToBottom(true);
    } catch {
      notify('Could not send message.', 'error');
    }
  };

  const handleSendQuickReaction = async (
    reactionText: string,
    categoryId: QuickReactionCategoryId = activeReactionCat
  ) => {
    if (!profile || !reactionText.trim()) return;
    if (isChatBlocked) {
      notify('Messaging is disabled in a blocked chat.', 'error');
      return;
    }
    const now = Date.now();
    if (now - quickSendLockRef.current < 500 || sendingQuickText !== null) return;
    quickSendLockRef.current = now;
    setSendingQuickText(reactionText);
    setShowAttachSheet(false);

    try {
      await sendMessage({
        conversation,
        senderId: profile.uid,
        senderName: profile.displayName,
        type: 'text',
        text: reactionText,
        reactionCategory: categoryId,
        knownMemberIds,
      });
      scrollToBottom(true);
    } catch {
      notify('Could not send reaction.', 'error');
    } finally {
      setSendingQuickText(null);
    }
  };

  const uploadMediaFile = async (file: File, kind: 'image' | 'video' | 'file') => {
    if (!profile || isChatBlocked) return;
    if (file.size > 50 * 1024 * 1024) {
      notify('Please select a file under 50 MB.', 'error');
      return;
    }

    setUploadProgress(5);
    try {
      const resolvedKind = kind === 'video' || isVideoFile(file) ? 'video' : kind;
      const preserveOriginalImage =
        resolvedKind === 'image' &&
        (file.type === 'image/gif' ||
          file.type === 'image/webp' ||
          (file.type === 'image/png' && file.size < 1.5 * 1024 * 1024));
      const payloadBlob =
        resolvedKind === 'image' && !preserveOriginalImage
          ? await compressImage(file, 1440, 0.82)
          : file;
      const mime =
        resolvedKind === 'image' && !preserveOriginalImage
          ? 'image/jpeg'
          : resolvedKind === 'video'
            ? file.type || 'video/mp4'
            : file.type || 'application/octet-stream';
      const rawName = file.name || `sticker_${Date.now()}.${mime.split('/')[1] || 'png'}`;
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const url = await uploadMediaToStorage(
        payloadBlob,
        `conversations/${conversation.id}/${Date.now()}_${safeName}`,
        mime,
        (pct) => setUploadProgress(pct)
      );
      await sendMessage({
        conversation,
        senderId: profile.uid,
        senderName: profile.displayName,
        type: resolvedKind,
        text: '',
        mediaURL: url,
        mediaName: rawName,
        mediaSize: payloadBlob.size,
        mediaMime: mime,
        knownMemberIds,
      });
      notify(
        `${resolvedKind === 'image' ? 'Photo' : resolvedKind === 'video' ? 'Video' : 'File'} sent`,
        'success'
      );
      scrollToBottom(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Media upload failed. Please try again.';
      notify(msg, 'error');
    } finally {
      setUploadProgress(null);
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'video' | 'file'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachSheet(false);
    if (!file) return;
    await uploadMediaFile(file, kind);
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void uploadMediaFile(file, 'image');
          return;
        }
      }
    }
  };

  // Cross-platform iOS Safari (audio/mp4) & Android Chrome (audio/webm) voice recording
  const startVoiceRecording = async () => {
    if (isChatBlocked) return;
    if (typeof MediaRecorder === 'undefined') {
      notify('Voice recording is not supported in this browser.', 'error');
      return;
    }
    try {
      const { acquireVoiceCallMedia } = await import('../../lib/webrtc');
      const stream = await acquireVoiceCallMedia({ withConsent: true });
      const best = getBestAudioMimeType();
      recordFormatRef.current = best;
      const recorder = best.mimeType
        ? new MediaRecorder(stream, { mimeType: best.mimeType })
        : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordSeconds(0);
      if (settings?.vibrationEnabled !== false) triggerHaptic(25);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      const { mapCallMediaError } = await import('../../lib/callUtils');
      const { detectRuntimePlatform } = await import('../../lib/appVersion');
      const mapped = mapCallMediaError(err, detectRuntimePlatform());
      notify(mapped.message, 'error');
    }
  };

  const stopVoiceRecording = async (cancel: boolean) => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || !profile) return;
    if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    const finalDuration = recordSeconds;
    setIsRecording(false);
    setRecordSeconds(0);

    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      if (cancel || recordChunksRef.current.length === 0) return;
      const resolvedMime =
        recorder.mimeType || recordFormatRef.current.mimeType || 'audio/mp4';
      const ext = resolvedMime.includes('mp4') || resolvedMime.includes('aac') ? 'm4a' : 'webm';
      const audioBlob = new Blob(recordChunksRef.current, { type: resolvedMime });
      setUploadProgress(10);
      try {
        const url = await uploadMediaToStorage(
          audioBlob,
          `conversations/${conversation.id}/voice_${Date.now()}.${ext}`,
          resolvedMime,
          (pct) => setUploadProgress(pct)
        );
        await sendMessage({
          conversation,
          senderId: profile.uid,
          senderName: profile.displayName,
          type: 'voice',
          text: '',
          mediaURL: url,
          mediaName: 'Voice message',
          mediaSize: audioBlob.size,
          mediaMime: resolvedMime,
          mediaDuration: Math.max(1, finalDuration),
          knownMemberIds,
        });
        scrollToBottom(true);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Voice upload failed. Please try a shorter recording.';
        notify(msg, 'error');
      } finally {
        setUploadProgress(null);
      }
    };
    recorder.stop();
  };

  const handleForwardTo = async (targetConv: Conversation) => {
    if (!profile || !forwardingMsg) return;
    if (targetConv.type === 'direct') {
      const peerId =
        targetConv.memberIds.find((id) => id !== profile.uid) ||
        parseDirectPeerUidFromConvId(targetConv.id, profile.uid) ||
        '';
      if (peerId && blockedIds.includes(peerId)) {
        notify('Cannot forward messages to a blocked contact.', 'error');
        return;
      }
    }
    try {
      await sendMessage({
        conversation: targetConv,
        senderId: profile.uid,
        senderName: profile.displayName,
        type: forwardingMsg.type,
        text: forwardingMsg.text,
        mediaURL: forwardingMsg.mediaURL,
        mediaName: forwardingMsg.mediaName,
        mediaSize: forwardingMsg.mediaSize,
        mediaMime: forwardingMsg.mediaMime,
        mediaDuration: forwardingMsg.mediaDuration,
        forwarded: true,
        reactionCategory: forwardingMsg.reactionCategory || null,
      });
      setForwardingMsg(null);
      notify('Message forwarded', 'success');
    } catch {
      notify('Could not forward message.', 'error');
    }
  };

  // Edge swipe right from left 28px of screen to return to Chats (iOS native gesture)
  const handleContainerTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (t && t.clientX < 28) {
      edgeSwipeStartRef.current = { x: t.clientX, y: t.clientY };
    } else {
      edgeSwipeStartRef.current = null;
    }
  };

  const handleContainerTouchEnd = (e: React.TouchEvent) => {
    const start = edgeSwipeStartRef.current;
    edgeSwipeStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = Math.abs(t.clientY - start.y);
    if (dx > 80 && dy < 60) {
      onBack();
    }
  };

  const daysTogether = conversation.loveMode?.relationshipStartDate
    ? daysBetween(conversation.loveMode.relationshipStartDate)
    : 0;
  const daysToAnniversary = conversation.loveMode?.anniversaryDate
    ? daysUntilNextOccurrence(conversation.loveMode.anniversaryDate)
    : null;

  const resolvedChatWallpaper = useResolvedMediaUrl(chatPalette.wallpaper || '');

  return (
    <div
      onTouchStart={handleContainerTouchStart}
      onTouchEnd={handleContainerTouchEnd}
      className="relative h-full flex flex-col overflow-hidden bg-[var(--vibe-chat-bg)]"
    >
      {/* Chat Wallpaper Layer */}
      {resolvedChatWallpaper && (
        <div
          className="absolute inset-0 pointer-events-none bg-cover bg-center"
          style={{
            backgroundImage: `url(${resolvedChatWallpaper})`,
            opacity: chatPalette.wallpaperOpacity ?? 0.35,
          }}
        />
      )}
      {chatPalette.gradientBg && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: chatPalette.gradientBg }}
        />
      )}
      <ThemeDecorations
        themeId={effectiveThemeId}
        mode={colorMode}
        variant="stage"
        floatingHeartsEnabled={false}
      />

      {/* Optional Subtle Floating Hearts in Love Mode */}
      {isLoveMode && settings?.floatingHeartsEnabled !== false && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
          {[14, 38, 66, 84].map((leftPct, idx) => (
            <Heart
              key={leftPct}
              className="absolute -bottom-8 text-rose-400/25 fill-rose-400/20 animate-float-heart"
              style={{
                left: `${leftPct}%`,
                width: `${14 + idx * 3}px`,
                height: `${14 + idx * 3}px`,
                animationDelay: `${idx * 1.9}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Animated Heart Burst Overlay on Send a Little Love */}
      {heartBurstVisible && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div className="animate-heart-burst flex flex-col items-center gap-2 bg-rose-500/15 backdrop-blur-md px-7 py-5 rounded-3xl border border-rose-300/30">
            <Heart className="w-12 h-12 text-rose-500 fill-rose-500" />
            <span className="text-xs font-semibold text-rose-600 dark:text-rose-200">
              Sent a little love
            </span>
          </div>
        </div>
      )}

      {/* Top Chat Header (Safe-Area Aware for iPhone Notch / Dynamic Island) */}
      <header
        className="relative z-10 pt-safe backdrop-blur-md border-b border-[var(--vibe-border)] shrink-0"
        style={{ backgroundColor: 'var(--vibe-header-bg)', color: 'var(--vibe-header-text)' }}
      >
        <div className="h-14 sm:h-16 px-2.5 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <button
              onClick={onBack}
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-1 rounded-xl active:scale-95 hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Back to chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <button
              onClick={() => setShowInfo(true)}
              className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-left py-1 cursor-pointer"
            >
              <ChatHeaderAvatar
                conversationType={conversation.type}
                avatarURL={conversation.avatarURL}
                otherProfile={otherProfile}
                headerTitle={headerTitle}
                isChatBlocked={isChatBlocked}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="vibe-chat-header-title font-bold truncate">
                    {headerTitle}
                  </h2>
                  {isLoveMode && !isChatBlocked && (
                    <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" />
                  )}
                  {isBlockedByMe && (
                    <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-500 text-[10px] font-bold shrink-0">
                      Blocked
                    </span>
                  )}
                </div>
                <ChatHeaderSubline
                  conversationType={conversation.type}
                  memberCount={conversation.memberIds.length}
                  isChatBlocked={isChatBlocked}
                  isBlockedByMe={isBlockedByMe}
                  typingNames={typingNames}
                  otherProfile={otherProfile}
                  isOtherProfileMissing={isOtherProfileMissing}
                />
              </div>
            </button>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {conversation.type === 'direct' && otherUid && otherProfile && !isChatBlocked && (
              <button
                onClick={() => onStartCall(otherUid, headerTitle)}
                className="min-w-[44px] min-h-[44px] rounded-xl active:scale-95 hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center transition cursor-pointer"
                title="Voice call"
                aria-label="Start voice call"
              >
                <Phone className="w-[18px] h-[18px]" />
              </button>
            )}
            <button
              onClick={() => {
                setShowSearch((s) => !s);
                if (showSearch) setSearchQuery('');
              }}
              className="hidden sm:flex min-w-[44px] min-h-[44px] rounded-xl hover:bg-[var(--vibe-surface-elevated)] items-center justify-center transition cursor-pointer"
              title="Search in conversation"
              aria-label="Search messages"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
            <button
              onClick={() => setShowInfo(true)}
              className="min-w-[44px] min-h-[44px] rounded-xl active:scale-95 hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center transition cursor-pointer"
              title="Chat details & Love Mode"
              aria-label="Chat details"
            >
              <Info className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </header>

      {/* In-chat Search Bar */}
      {showSearch && (
        <div className="relative z-10 px-4 py-2 bg-[var(--vibe-surface)]/95 border-b border-[var(--vibe-border)] flex items-center gap-2">
          <Search className="w-4 h-4 text-[var(--vibe-text-muted)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search messages..."
            className="flex-1 bg-transparent text-base sm:text-sm focus:outline-none"
          />
          {searchQuery && (
            <span className="text-xs text-[var(--vibe-text-muted)] tabular-nums shrink-0">
              {timelineMessages.length}
            </span>
          )}
          <button
            onClick={() => {
              setShowSearch(false);
              setSearchQuery('');
            }}
            className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Love Mode / Disappearing Strip */}
      {(isLoveMode && (daysTogether > 0 || daysToAnniversary !== null)) ||
      conversation.disappearingSeconds > 0 ? (
        <div className="relative z-10 px-4 py-1.5 bg-[var(--vibe-surface)]/80 backdrop-blur-sm border-b border-[var(--vibe-border)] flex items-center justify-between gap-3 text-xs text-[var(--vibe-text-muted)]">
          <div className="flex items-center gap-2 truncate">
            {isLoveMode && daysTogether > 0 && (
              <span className="text-rose-600 dark:text-rose-300 font-medium tabular-nums">
                Day {daysTogether} together
              </span>
            )}
            {isLoveMode && daysTogether > 0 && daysToAnniversary !== null && (
              <span aria-hidden="true">·</span>
            )}
            {isLoveMode && daysToAnniversary !== null && (
              <span className="tabular-nums">
                {daysToAnniversary === 0
                  ? 'Happy Anniversary today!'
                  : `${daysToAnniversary}d to anniversary`}
              </span>
            )}
          </div>
          {conversation.disappearingSeconds > 0 && (
            <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
              <Timer className="w-3.5 h-3.5" />
              {conversation.disappearingSeconds === 3600
                ? '1h'
                : conversation.disappearingSeconds === 86400
                  ? '24h'
                  : '7d'}
            </span>
          )}
        </div>
      ) : null}

      {/* Scheduled Messages Queue Banner */}
      {scheduledForMe.length > 0 && (
        <div className="relative z-10 px-4 py-2 bg-[var(--vibe-surface)]/95 border-b border-[var(--vibe-border)] space-y-1.5">
          {scheduledForMe.map((sm) => (
            <div key={sm.id} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarClock
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: 'var(--vibe-accent)' }}
                />
                <span className="truncate">
                  Scheduled (
                  {sm.scheduledFor?.toDate().toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  ): &ldquo;{sm.text}&rdquo;
                </span>
              </div>
              <button
                onClick={async () => {
                  await cancelScheduledMessage(conversation.id, sm.id);
                  notify('Scheduled message cancelled');
                }}
                className="text-rose-500 font-semibold shrink-0 px-2 py-1 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Message Stream (Smooth iOS Momentum Scroll) */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto touch-scroll px-3 sm:px-6 py-4 space-y-2.5"
      >
        {hasMoreOlder && !loadingInitial && !searchQuery && (
          <div className="text-center pb-2">
            <button
              onClick={handleLoadOlder}
              disabled={loadingOlder}
              className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--vibe-surface)]/90 border border-[var(--vibe-border)] active:scale-95 transition cursor-pointer"
            >
              {loadingOlder ? 'Loading earlier messages...' : 'Load older messages'}
            </button>
          </div>
        )}

        {loadingInitial ? (
          <div className="space-y-3 py-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className={`flex ${i % 2 === 0 ? 'justify-end' : 'justify-start'}`}>
                <div className="h-11 w-52 rounded-2xl skeleton-shimmer" />
              </div>
            ))}
          </div>
        ) : timelineMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
            <div
              className="w-14 h-14 rounded-3xl flex items-center justify-center mb-3 bg-[var(--vibe-surface)]/90 border border-[var(--vibe-border)]"
              style={{ color: isLoveMode ? '#e11d48' : 'var(--vibe-accent)' }}
            >
              {isLoveMode ? (
                <Heart className="w-7 h-7 fill-rose-500/20" />
              ) : (
                <Send className="w-6 h-6" />
              )}
            </div>
            <h3 className="text-base font-bold font-display">
              {searchQuery ? 'No matching messages' : `Say hello to ${headerTitle}`}
            </h3>
            <p className="text-xs text-[var(--vibe-text-muted)] mt-1 max-w-xs leading-relaxed">
              {searchQuery
                ? 'Try a different word or clear search.'
                : 'Tap any message for reactions and actions, or swipe right on a message to reply.'}
            </p>
          </div>
        ) : (
          timelineMessages.map((msg, idx) => {
            const isMine = msg.senderId === profile?.uid;
            const fallbackNow = new Date();
            const fallbackTodayKey = getLocalCalendarDayKey(fallbackNow);
            const currentDayKey = getLocalCalendarDayKey(msg.createdAt) || fallbackTodayKey;
            const prevMsg = idx > 0 ? timelineMessages[idx - 1] : null;
            const prevDayKey = prevMsg
              ? getLocalCalendarDayKey(prevMsg.createdAt) || fallbackTodayKey
              : '';
            const showDateDivider = idx === 0 || currentDayKey !== prevDayKey;
            const dateLabel = showDateDivider
              ? formatChatDateSeparator(msg.createdAt || fallbackNow, fallbackNow)
              : '';

            const reactionEntries = Object.entries(msg.reactions || {}).filter(
              ([, users]) => users.length > 0
            );

            return (
              <React.Fragment key={msg.id}>
                {showDateDivider && dateLabel && (
                  <div className="flex justify-center my-3 first:mt-0.5">
                    <span className="px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide bg-[var(--vibe-surface)]/88 text-[var(--vibe-text-muted)] border border-[var(--vibe-border)] backdrop-blur-sm shadow-2xs">
                      {dateLabel}
                    </span>
                  </div>
                )}
                {msg.type === 'system' ? (
                  <div className="flex justify-center my-2 px-3">
                    <div
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-medium border backdrop-blur-sm shadow-2xs max-w-[90%] text-center ${
                        isLoveMode
                          ? 'bg-rose-50/90 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 border-rose-200/80 dark:border-rose-800/60'
                          : 'bg-[var(--vibe-surface)]/88 text-[var(--vibe-text-muted)] border-[var(--vibe-border)]'
                      }`}
                    >
                      {isLoveMode ? (
                        <Heart className="w-3 h-3 text-rose-500 fill-rose-500 shrink-0" />
                      ) : (
                        <Sparkles className="w-3 h-3 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
                      )}
                      <span className="leading-snug">{msg.text}</span>
                    </div>
                  </div>
                ) : (
                <div
                  onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (t && !msg.deleted) {
                    msgSwipeStartRef.current = { id: msg.id, x: t.clientX, y: t.clientY };
                  }
                }}
                onTouchEnd={(e) => {
                  const start = msgSwipeStartRef.current;
                  msgSwipeStartRef.current = null;
                  if (!start || start.id !== msg.id) return;
                  const t = e.changedTouches[0];
                  if (!t) return;
                  const dx = t.clientX - start.x;
                  const dy = Math.abs(t.clientY - start.y);
                  if (dx > 64 && dy < 45) {
                    setReplyTo(msg);
                    if (settings?.vibrationEnabled !== false) triggerHaptic(20);
                    inputRef.current?.focus();
                  }
                }}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} group`}
              >
                {conversation.type === 'group' && !isMine && (
                  <span className="text-[11px] font-medium text-[var(--vibe-text-muted)] ml-2 mb-0.5">
                    {msg.senderName}
                  </span>
                )}

                {(() => {
                  const quickReaction =
                    !msg.deleted && msg.type === 'text'
                      ? getQuickReactionCategory(msg.reactionCategory)
                      : null;

                  return (
                <div
                  className={`relative max-w-[85%] sm:max-w-[70%] flex items-end gap-1.5 ${
                    isMine ? 'flex-row-reverse' : 'flex-row'
                  } ${quickReaction ? 'mt-2 mr-1.5' : ''}`}
                >
                  <div
                    onClick={() => !msg.deleted && setSelectedActionMsg(msg)}
                    className={`relative min-w-0 max-w-full rounded-2xl px-3.5 py-2.5 shadow-xs active:scale-[0.985] transition cursor-pointer ${
                      isMine ? 'rounded-br-md' : 'rounded-bl-md'
                    } ${msg.type === 'love' ? 'ring-1 ring-rose-300/60' : ''} ${
                      msg._optimistic ? 'opacity-70' : ''
                    }`}
                    style={{
                      backgroundColor:
                        msg.type === 'love'
                          ? isMine
                            ? '#e11d48'
                            : 'var(--vibe-bubble-them)'
                          : isMine
                            ? 'var(--vibe-bubble-me)'
                            : 'var(--vibe-bubble-them)',
                      color:
                        msg.type === 'love' && isMine
                          ? '#ffffff'
                          : isMine
                            ? 'var(--vibe-bubble-me-text)'
                            : 'var(--vibe-bubble-them-text)',
                      ...(quickReaction
                        ? {
                            border: `1.5px solid ${quickReaction.borderColor}`,
                            boxShadow: `0 0 0 2px ${quickReaction.haloColor}`,
                            backgroundImage: `linear-gradient(135deg, ${quickReaction.tintColor}, ${quickReaction.tintColor})`,
                          }
                        : undefined),
                    }}
                  >
                    {quickReaction && (
                      <span
                        aria-label={`${quickReaction.label} quick reaction`}
                        title={`${quickReaction.label} quick reaction`}
                        className="pointer-events-none select-none absolute -top-2.5 -right-2.5 z-10 w-6 h-6 rounded-full flex items-center justify-center text-[12px] leading-none shadow-xs -rotate-12"
                        style={{
                          backgroundColor: 'var(--vibe-surface)',
                          border: `1.5px solid ${quickReaction.borderColor}`,
                        }}
                      >
                        {quickReaction.emoji}
                      </span>
                    )}
                    {msg.forwarded && !msg.deleted && (
                      <div className="flex items-center gap-1 text-[10px] opacity-75 mb-1 italic">
                        <Forward className="w-3 h-3" />
                        Forwarded
                      </div>
                    )}

                    {msg.replyTo && !msg.deleted && (
                      <div
                        className="mb-2 px-2.5 py-1.5 rounded-xl border-l-2 vibe-msg-reply min-w-0 max-w-full overflow-hidden"
                        style={{
                          backgroundColor: 'var(--vibe-reply-bg)',
                          borderLeftColor: 'var(--vibe-reply-border)',
                        }}
                      >
                        <p className="font-semibold opacity-95 truncate">{msg.replyTo.senderName}</p>
                        <p className="opacity-80 whitespace-pre-line break-words [overflow-wrap:anywhere] line-clamp-3">
                          {formatReplyPreviewText(msg.replyTo.text, msg.replyTo.type)}
                        </p>
                      </div>
                    )}

                    {msg.deleted ? (
                      <p className="text-xs italic opacity-70">This message was deleted</p>
                    ) : (
                      <>
                        {msg.type === 'love' && (
                          <div className="flex items-center gap-2 mb-1">
                            <Heart className="w-4 h-4 fill-current animate-heart-burst" />
                            <span className="text-[11px] font-semibold opacity-90">
                              A little love
                            </span>
                          </div>
                        )}

                        {(msg.type === 'image' ||
                          msg.type === 'video' ||
                          msg.type === 'voice' ||
                          msg.type === 'file') &&
                          msg.mediaURL && (
                            <ChatMessageMedia
                              msg={msg}
                              isMine={isMine}
                              onOpenImage={(src, name) => setViewingImage({ src, name })}
                            />
                          )}

                        {msg.text && (() => {
                          const segments = splitTextWithLinks(msg.text);
                          const previewLinks = extractLinksFromText(msg.text, 2);
                          return (
                            <>
                              <p
                                className={`whitespace-pre-wrap break-words ${
                                  isMine ? 'vibe-msg-sent' : 'vibe-msg-recv'
                                }`}
                              >
                                {segments.map((seg, sIdx) =>
                                  seg.type === 'link' && seg.link ? (
                                    <a
                                      key={`${msg.id}_link_${sIdx}`}
                                      href={seg.link.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        void openExternalLink(seg.link!.url);
                                      }}
                                      className={`underline underline-offset-2 decoration-1 font-medium break-all transition-opacity hover:opacity-80 ${
                                        isMine
                                          ? 'text-white decoration-white/70'
                                          : 'text-sky-600 dark:text-sky-300 decoration-sky-400/70'
                                      }`}
                                    >
                                      {seg.value}
                                    </a>
                                  ) : (
                                    <React.Fragment key={`${msg.id}_txt_${sIdx}`}>
                                      {seg.value}
                                    </React.Fragment>
                                  )
                                )}
                              </p>
                              {previewLinks.map((lnk) => (
                                <LinkPreviewCard
                                  key={`${msg.id}_pv_${lnk.url}`}
                                  link={lnk}
                                  isMine={isMine}
                                />
                              ))}
                            </>
                          );
                        })()}
                      </>
                    )}

                    {/* Message footer */}
                    <div
                      className="mt-1 flex items-center justify-end gap-1 vibe-msg-time opacity-80 tabular-nums shrink-0"
                      style={!isMine ? { color: 'var(--vibe-msg-time)' } : undefined}
                    >
                      {msg.edited && !msg.deleted && <span>Edited ·</span>}
                      <span className="whitespace-nowrap">{formatMessageTime(msg.createdAt)}</span>
                      {isMine && !msg.deleted && (
                        <span className="ml-0.5 inline-flex items-center">
                          <MessageDeliveryTicks
                            state={getMessageDeliveryState(msg, conversation, profile?.uid)}
                            message={msg}
                          />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                  );
                })()}

                {/* Reaction chips */}
                {reactionEntries.length > 0 && (
                  <div
                    className={`flex flex-wrap gap-1 mt-1 ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {reactionEntries.map(([emoji, users]) => {
                      const reactedByMe = profile ? users.includes(profile.uid) : false;
                      return (
                        <button
                          key={emoji}
                          onClick={() =>
                            profile && toggleMessageReaction(conversation.id, msg, emoji, profile.uid)
                          }
                          className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1 border active:scale-95 transition cursor-pointer ${
                            reactedByMe
                              ? 'bg-[var(--vibe-accent-soft)] border-[var(--vibe-accent)]'
                              : 'border-[var(--vibe-border)]'
                          }`}
                          style={
                            !reactedByMe ? { backgroundColor: 'var(--vibe-reaction-bg)' } : undefined
                          }
                        >
                          <span>{emoji}</span>
                          {users.length > 1 && (
                            <span className="text-[10px] font-semibold tabular-nums">
                              {users.length}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
                )}
              </React.Fragment>
            );
          })
        )}

        {/* Animated Typing Bubble */}
        {typingMembers.length > 0 && !searchQuery && (
          <div className="flex flex-col items-start pt-1">
            {conversation.type === 'group' && (
              <span className="text-[11px] font-medium text-[var(--vibe-text-muted)] ml-10 mb-0.5">
                {typingNames.join(', ')}
              </span>
            )}
            <div className="flex items-end gap-2">
              <Avatar
                src={typingMembers[0].photoURL}
                name={typingMembers[0].name}
                size="xs"
              />
              <div
                className="rounded-2xl rounded-bl-md px-4 py-3 shadow-xs inline-flex items-center gap-1.5"
                style={{
                  backgroundColor: 'var(--vibe-bubble-them)',
                  color: 'var(--vibe-bubble-them-text)',
                }}
                role="status"
                aria-label={`${typingNames.join(', ')} is typing`}
              >
                <span
                  className="w-2 h-2 rounded-full animate-vibe-typing-dot"
                  style={{ backgroundColor: 'currentColor', animationDelay: '0ms' }}
                />
                <span
                  className="w-2 h-2 rounded-full animate-vibe-typing-dot"
                  style={{ backgroundColor: 'currentColor', animationDelay: '160ms' }}
                />
                <span
                  className="w-2 h-2 rounded-full animate-vibe-typing-dot"
                  style={{ backgroundColor: 'currentColor', animationDelay: '320ms' }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Jump to latest button */}
      {showScrollBottom && (
        <button
          onClick={() => scrollToBottom(true)}
          className="absolute right-4 bottom-24 z-20 w-11 h-11 rounded-full border border-[var(--vibe-border)] shadow-md flex items-center justify-center active:scale-95 transition cursor-pointer"
          style={{ backgroundColor: 'var(--vibe-fab-bg)', color: 'var(--vibe-fab-text)' }}
          aria-label="Scroll to latest message"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}

      {/* Upload progress bar */}
      {uploadProgress !== null && (
        <div className="relative z-10 px-4 py-1.5 bg-[var(--vibe-surface)] border-t border-[var(--vibe-border)] flex items-center gap-3 text-xs">
          <span className="font-medium">Uploading...</span>
          <div className="flex-1 h-1.5 rounded-full bg-[var(--vibe-surface-elevated)] overflow-hidden">
            <div
              className="h-full transition-all"
              style={{ width: `${uploadProgress}%`, backgroundColor: 'var(--vibe-accent)' }}
            />
          </div>
          <span className="tabular-nums font-semibold">{uploadProgress}%</span>
        </div>
      )}

      {/* Composer Area (Blocked Banner when Blocked, or Mobile-Optimized Composer) */}
      {isChatBlocked ? (
        <div
          className="relative z-10 backdrop-blur-md border-t border-[var(--vibe-border)] px-4 py-3 pb-safe shrink-0"
          style={{ backgroundColor: 'var(--vibe-composer-bg)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-[var(--vibe-surface-elevated)] border border-[var(--vibe-border)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <Ban className="w-4 h-4 text-rose-500 shrink-0" />
              <p className="text-xs text-[var(--vibe-text-muted)] leading-snug">
                {isBlockedByMe
                  ? `You blocked ${headerTitle}. New messages and calls are disabled.`
                  : 'You cannot send messages or start calls in this conversation.'}
              </p>
            </div>
            {isBlockedByMe && (
              <button
                type="button"
                onClick={() => setConfirmUnblockOpen(true)}
                className="h-9 px-3.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer"
                style={{
                  backgroundColor: 'var(--vibe-accent)',
                  color: 'var(--vibe-accent-text)',
                }}
              >
                Unblock
              </button>
            )}
          </div>
        </div>
      ) : (
      <div
        className="relative z-10 backdrop-blur-md border-t border-[var(--vibe-border)] px-2.5 sm:px-4 pt-2 pb-safe shrink-0"
        style={{ backgroundColor: 'var(--vibe-composer-bg)' }}
      >
        {/* Reply / Edit Banner */}
        {(replyTo || editingMsg) && (
          <div className="mb-2 px-3 py-2 rounded-2xl bg-[var(--vibe-surface-elevated)] flex items-center justify-between gap-2 text-xs min-w-0 overflow-hidden">
            <div
              className="min-w-0 flex-1 border-l-2 pl-2.5 py-0.5 overflow-hidden"
              style={{
                borderLeftColor: editingMsg ? 'var(--vibe-accent)' : 'var(--vibe-reply-border)',
              }}
            >
              <p className="font-semibold truncate" style={{ color: 'var(--vibe-accent)' }}>
                {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
              </p>
              <p className="text-[var(--vibe-text-muted)] whitespace-pre-line break-words [overflow-wrap:anywhere] line-clamp-2">
                {editingMsg
                  ? formatReplyPreviewText(editingMsg.text, editingMsg.type)
                  : formatReplyPreviewText(replyTo?.text, replyTo?.type)}
              </p>
            </div>
            <button
              onClick={() => {
                setReplyTo(null);
                setEditingMsg(null);
                if (editingMsg) setDraft('');
              }}
              className="shrink-0 min-w-[36px] min-h-[36px] rounded-xl hover:bg-[var(--vibe-surface)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Schedule Picker Bar */}
        {showScheduler && (
          <div className="mb-2 px-3 py-2 rounded-2xl bg-[var(--vibe-surface-elevated)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <CalendarClock
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--vibe-accent)' }}
              />
              <input
                type="datetime-local"
                value={scheduleDateTime}
                onChange={(e) => setScheduleDateTime(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-base sm:text-xs"
              />
            </div>
            <button
              onClick={() => {
                setShowScheduler(false);
                setScheduleDateTime('');
              }}
              className="px-2 py-1 text-xs font-semibold text-[var(--vibe-text-muted)] cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

        {/* Emoji Picker Tray */}
        {showEmojiPicker && (
          <div className="mb-2 p-2.5 rounded-2xl bg-[var(--vibe-surface-elevated)] grid grid-cols-6 sm:flex sm:flex-wrap gap-1.5">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setDraft((d) => d + em)}
                className="min-h-[42px] sm:w-9 sm:h-9 rounded-xl hover:bg-[var(--vibe-surface)] active:scale-90 text-xl sm:text-lg flex items-center justify-center transition cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>
        )}

        {/* Voice Recording Active Bar */}
        {isRecording ? (
          <div className="flex items-center justify-between gap-3 h-12 px-3.5 rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span className="text-sm font-semibold tabular-nums">
                Recording · {formatDuration(recordSeconds)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => void stopVoiceRecording(true)}
                className="px-3 py-2 rounded-xl text-xs font-semibold hover:bg-rose-500/15 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void stopVoiceRecording(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white flex items-center gap-1.5 active:scale-95 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                Send
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-end gap-1.5 pb-1">
            {/* Unified + Attachment Trigger (Accessible on both iOS & Android!) */}
            <button
              type="button"
              onClick={() => {
                setShowAttachSheet(true);
                setShowEmojiPicker(false);
              }}
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-[var(--vibe-surface-elevated)] active:scale-95 flex items-center justify-center shrink-0 transition cursor-pointer"
              title="Attach media, schedule, or search"
              aria-label="Open attachments"
            >
              <Plus className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 relative flex items-end">
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  // On mobile/touch keyboards (Android APK, iOS, mobile web), Return/Enter always creates a new line
                  if (isMobileComposer) return;
                  // Respect active IME composition (CJK / predictive text)
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (draft.trim()) {
                      void handleSendText();
                    }
                  }
                }}
                onFocus={() => setShowEmojiPicker(false)}
                onPaste={handleComposerPaste}
                placeholder={isLoveMode ? 'Write something sweet...' : 'Message...'}
                maxLength={4000}
                inputMode="text"
                spellCheck
                autoCorrect="on"
                autoCapitalize="sentences"
                autoComplete="on"
                enterKeyHint={isMobileComposer ? 'enter' : 'send'}
                className="w-full min-h-[44px] max-h-[148px] py-2.5 pl-4 pr-11 rounded-2xl vibe-composer-text resize-none overflow-y-hidden focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                style={{
                  backgroundColor: 'var(--vibe-input-bg)',
                  color: 'var(--vibe-input-text)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowEmojiPicker((s) => !s)}
                className="absolute right-1 bottom-0.5 min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center cursor-pointer"
                title="Quick emoji"
                aria-label="Toggle quick emoji tray"
              >
                <Smile className="w-5 h-5 text-[var(--vibe-text-muted)]" />
              </button>
            </div>

            {/* Special "Send a Little Love" button in Love Mode */}
            {isLoveMode && !draft.trim() && (
              <button
                type="button"
                onClick={handleSendLittleLove}
                className="min-w-[44px] h-11 px-3 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-300 active:scale-95 hover:bg-rose-500/25 flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 transition cursor-pointer"
                title="Send a Little Love"
                aria-label="Send a Little Love"
              >
                <Heart className="w-4 h-4 fill-current" />
                <span className="hidden md:inline">Send a Little Love</span>
              </button>
            )}

            {draft.trim() ? (
              <button
                type="button"
                onClick={() => void handleSendText()}
                className="min-w-[44px] min-h-[44px] rounded-2xl flex items-center justify-center shrink-0 active:scale-95 transition hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--vibe-send-bg)', color: 'var(--vibe-send-text)' }}
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startVoiceRecording}
                className="min-w-[44px] min-h-[44px] rounded-2xl bg-[var(--vibe-surface-elevated)] active:scale-95 flex items-center justify-center shrink-0 transition cursor-pointer"
                title="Record voice message"
                aria-label="Record voice message"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </div>
        )}
      </div>
      )}

      {/* Mobile & Desktop Attachment + Quick Reactions Bottom Sheet */}
      {showAttachSheet && (
        <div
          onClick={() => setShowAttachSheet(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--vibe-surface)] border-t sm:border border-[var(--vibe-border)] p-5 pb-safe shadow-2xl"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden shrink-0" />
            <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
              <h3 className="text-base font-bold font-display">
                {attachSheetTab === 'attachments' ? 'Share & Tools' : 'Quick Reactions'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAttachSheet(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                aria-label="Close menu without sending"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Switcher between Existing Attachments & Quick Reactions */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--vibe-surface-elevated)] mb-4 shrink-0">
              <button
                type="button"
                onClick={() => setAttachSheetTab('attachments')}
                className={`min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer ${
                  attachSheetTab === 'attachments'
                    ? 'bg-[var(--vibe-card-bg)] text-[var(--vibe-text)] shadow-xs'
                    : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                }`}
              >
                Attachments
              </button>
              <button
                type="button"
                onClick={() => setAttachSheetTab('reactions')}
                className={`min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  attachSheetTab === 'reactions'
                    ? 'bg-[var(--vibe-card-bg)] text-[var(--vibe-text)] shadow-xs'
                    : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--vibe-accent)' }} />
                <span>Quick Reactions</span>
              </button>
            </div>

            {attachSheetTab === 'attachments' ? (
              <div className="grid grid-cols-3 gap-3 pb-2">
                <label className="flex flex-col items-center gap-2 p-3.5 rounded-2xl bg-[var(--vibe-surface-elevated)] active:scale-95 transition cursor-pointer">
                  <div className="w-11 h-11 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold">Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(e, 'image')}
                  />
                </label>

                <label className="flex flex-col items-center gap-2 p-3.5 rounded-2xl bg-[var(--vibe-surface-elevated)] active:scale-95 transition cursor-pointer">
                  <div className="w-11 h-11 rounded-2xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                    <Film className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold">Video</span>
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(e, 'video')}
                  />
                </label>

                <label className="flex flex-col items-center gap-2 p-3.5 rounded-2xl bg-[var(--vibe-surface-elevated)] active:scale-95 transition cursor-pointer">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <Paperclip className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold">File</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(e, 'file')}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachSheet(false);
                    setShowScheduler(true);
                  }}
                  className="flex flex-col items-center gap-2 p-3.5 rounded-2xl bg-[var(--vibe-surface-elevated)] active:scale-95 transition cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <CalendarClock className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold">Schedule</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachSheet(false);
                    setShowSearch(true);
                  }}
                  className="flex flex-col items-center gap-2 p-3.5 rounded-2xl bg-[var(--vibe-surface-elevated)] active:scale-95 transition cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-2xl bg-slate-500/15 text-[var(--vibe-text)] flex items-center justify-center">
                    <Search className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold">Search</span>
                </button>

                <button
                  type="button"
                  onClick={handleSendLittleLove}
                  className="flex flex-col items-center gap-2 p-3.5 rounded-2xl bg-rose-500/12 active:scale-95 transition cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-2xl bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                    <Heart className="w-5 h-5 fill-current" />
                  </div>
                  <span className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                    Little Love
                  </span>
                </button>
              </div>
            ) : (
              (() => {
                const selectedCategory =
                  QUICK_REACTION_CATEGORIES.find((c) => c.id === activeReactionCat) ||
                  QUICK_REACTION_CATEGORIES[0];
                return (
                  <div className="flex flex-col min-h-0 flex-1 space-y-3">
                    {/* 8 Emotion Categories */}
                    <div className="grid grid-cols-4 gap-1.5 shrink-0">
                      {QUICK_REACTION_CATEGORIES.map((cat) => {
                        const active = cat.id === selectedCategory.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setActiveReactionCat(cat.id)}
                            className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold border transition cursor-pointer truncate ${
                              active
                                ? 'text-white border-transparent shadow-xs'
                                : 'bg-[var(--vibe-surface-elevated)] border-[var(--vibe-border)] text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                            }`}
                            style={active ? { backgroundColor: cat.accentHex } : undefined}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Ready-to-Send One-Click Reactions */}
                    <div className="flex-1 overflow-y-auto touch-scroll pr-0.5 space-y-2 max-h-[42vh]">
                      <div className="grid grid-cols-2 gap-2 pb-1">
                        {selectedCategory.items.map((text) => (
                          <button
                            key={text}
                            type="button"
                            disabled={sendingQuickText !== null}
                            onClick={() => void handleSendQuickReaction(text, selectedCategory.id)}
                            className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] hover:border-[var(--vibe-accent)]/60 active:scale-[0.98] text-left text-xs font-semibold text-[var(--vibe-text)] transition cursor-pointer disabled:opacity-50"
                          >
                            {text}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Native Touch Bottom Sheet for Message Reactions & Actions */}
      {selectedActionMsg && profile && (
        <div
          onClick={() => setSelectedActionMsg(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--vibe-surface)] border-t sm:border border-[var(--vibe-border)] p-5 pb-safe shadow-2xl space-y-4"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

            {/* Message preview */}
            <p className="text-xs text-[var(--vibe-text-muted)] truncate px-1">
              {selectedActionMsg.text || `[${selectedActionMsg.type}]`}
            </p>

            {/* Quick Reaction Row (44px touch targets) */}
            <div className="grid grid-cols-6 gap-1.5 p-2 rounded-2xl bg-[var(--vibe-surface-elevated)]">
              {REACTION_BAR.map((emoji) => (
                <button
                  key={emoji}
                  onClick={async () => {
                    const target = selectedActionMsg;
                    setSelectedActionMsg(null);
                    await toggleMessageReaction(conversation.id, target, emoji, profile.uid);
                  }}
                  className="min-h-[44px] rounded-xl hover:bg-[var(--vibe-surface)] active:scale-90 text-xl flex items-center justify-center transition cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* Action List */}
            <div className="space-y-1">
              <button
                onClick={() => {
                  setReplyTo(selectedActionMsg);
                  setSelectedActionMsg(null);
                  inputRef.current?.focus();
                }}
                className="w-full h-12 px-4 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] flex items-center gap-3 text-sm font-semibold cursor-pointer"
              >
                <Reply className="w-4 h-4" />
                Reply
              </button>
              <button
                onClick={() => {
                  setForwardingMsg(selectedActionMsg);
                  setSelectedActionMsg(null);
                }}
                className="w-full h-12 px-4 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] flex items-center gap-3 text-sm font-semibold cursor-pointer"
              >
                <Forward className="w-4 h-4" />
                Forward
              </button>
              {selectedActionMsg.text && (
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(selectedActionMsg.text);
                    setSelectedActionMsg(null);
                    notify('Copied to clipboard');
                  }}
                  className="w-full h-12 px-4 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] flex items-center gap-3 text-sm font-semibold cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  Copy text
                </button>
              )}
              <button
                onClick={async () => {
                  const target = selectedActionMsg;
                  setSelectedActionMsg(null);
                  await starMessage(profile.uid, target);
                  notify('Saved to Starred Messages', 'success');
                }}
                className="w-full h-12 px-4 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] flex items-center gap-3 text-sm font-semibold cursor-pointer"
              >
                <Star className="w-4 h-4" />
                Star message
              </button>
              {selectedActionMsg.senderId === profile.uid && selectedActionMsg.type === 'text' && (
                <button
                  onClick={() => {
                    setEditingMsg(selectedActionMsg);
                    setDraft(selectedActionMsg.text);
                    setSelectedActionMsg(null);
                    inputRef.current?.focus();
                  }}
                  className="w-full h-12 px-4 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] flex items-center gap-3 text-sm font-semibold cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  Edit message
                </button>
              )}
              {selectedActionMsg.senderId === profile.uid && (
                <button
                  onClick={async () => {
                    const target = selectedActionMsg;
                    setSelectedActionMsg(null);
                    await softDeleteMessage(conversation.id, target.id);
                    notify('Message deleted');
                  }}
                  className="w-full h-12 px-4 rounded-2xl text-rose-500 hover:bg-rose-500/10 flex items-center gap-3 text-sm font-semibold cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete message
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Forward Message Bottom Sheet / Modal */}
      {forwardingMsg && (
        <div
          onClick={() => setForwardingMsg(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--vibe-surface)] border-t sm:border border-[var(--vibe-border)] p-5 pb-safe shadow-xl"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold font-display">Forward message</h3>
              <button
                onClick={() => setForwardingMsg(null)}
                className="min-w-[36px] min-h-[36px] rounded-full hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto touch-scroll space-y-1">
              {conversations
                .filter((c) => {
                  if (c.type !== 'direct') return true;
                  const oid =
                    c.memberIds.find((id) => id !== profile?.uid) ||
                    parseDirectPeerUidFromConvId(c.id, profile?.uid) ||
                    '';
                  return !oid || !blockedIds.includes(oid);
                })
                .map((c) => {
                const otherId =
                  c.memberIds.find((id) => id !== profile?.uid) ||
                  parseDirectPeerUidFromConvId(c.id, profile?.uid) ||
                  '';
                const label =
                  c.type === 'self'
                    ? 'Notes to Self'
                    : c.type === 'group'
                      ? c.name
                      : profilesCache[otherId]?.displayName ||
                        (profilesCache[otherId]?.username ? `@${profilesCache[otherId].username}` : 'Direct Chat');
                return (
                  <button
                    key={c.id}
                    onClick={() => void handleForwardTo(c)}
                    className="w-full min-h-[48px] px-3.5 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-between text-sm font-medium cursor-pointer"
                  >
                    <span className="truncate">{label}</span>
                    <Forward className="w-4 h-4 text-[var(--vibe-text-muted)]" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Unblock Confirmation Dialog */}
      {confirmUnblockOpen && isBlockedByMe && otherUid && profile && (
        <div
          onClick={() => !unblocking && setConfirmUnblockOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] p-5 shadow-2xl space-y-3"
          >
            <h4 className="text-base font-bold font-display">Unblock {headerTitle}?</h4>
            <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed">
              They will once again be able to send you messages, calls, and friend requests.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={unblocking}
                onClick={() => setConfirmUnblockOpen(false)}
                className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={unblocking}
                onClick={async () => {
                  setUnblocking(true);
                  try {
                    await unblockUser(profile.uid, otherUid);
                    notify(`Unblocked ${headerTitle}`, 'success');
                    setConfirmUnblockOpen(false);
                  } catch {
                    notify('Could not unblock contact.', 'error');
                  } finally {
                    setUnblocking(false);
                  }
                }}
                className="h-10 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                {unblocking ? 'Unblocking...' : 'Confirm Unblock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Zoomable Image Viewer */}
      {viewingImage && (
        <ChatImageViewer
          src={viewingImage.src}
          fileName={viewingImage.name}
          onClose={() => setViewingImage(null)}
        />
      )}

      {/* Slide-Over Chat Info, Group Management & Love Mode Drawer */}
      {showInfo && (
        <ChatInfoDrawer
          conversation={conversation}
          otherProfile={otherProfile}
          otherUid={otherUid}
          isOtherProfileMissing={isOtherProfileMissing}
          onClose={() => setShowInfo(false)}
          onDeleted={onBack}
        />
      )}
    </div>
  );
};
