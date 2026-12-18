import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BellOff,
  Bookmark,
  Heart,
  MoreVertical,
  Pin,
  Search,
  Trash2,
} from 'lucide-react';
import { usePresenceNow, useVibe } from '../../context/VibeContext';
import { formatConversationTime, isUserActuallyOnline } from '../../lib/dateUtils';
import { filterAndSortConversations, getArchivedSummary } from '../../lib/messagingUtils';
import {
  deleteConversationForUser,
  getConversationLoveNickname,
  parseDirectPeerUidFromConvId,
  updateMemberPreferences,
} from '../../lib/vibeService';
import { Conversation } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface ArchivedChatsViewProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
  onBack: () => void;
}

export const ArchivedChatsView: React.FC<ArchivedChatsViewProps> = ({
  selectedId,
  onSelect,
  onBack,
}) => {
  const {
    profile,
    settings,
    blockedIds,
    conversations,
    memberStates,
    profilesCache,
    missingProfileUids,
    notify,
  } = useVibe();
  const presenceNow = usePresenceNow();

  const [search, setSearch] = useState('');
  const [actionConv, setActionConv] = useState<Conversation | null>(null);
  const homeEffectsEnabled = settings?.homeEffectsEnabled !== false;

  const getConversationDisplay = (conv: Conversation) => {
    if (conv.type === 'self') {
      return {
        title: conv.name || 'Notes to Self',
        avatar: '',
        isOnline: false,
        kind: 'self' as const,
        isBlocked: false,
      };
    }
    if (conv.type === 'group') {
      return {
        title: conv.name || 'Group Chat',
        avatar: conv.avatarURL,
        isOnline: false,
        kind: 'group' as const,
        isBlocked: false,
      };
    }
    const otherUid =
      conv.memberIds.find((m) => m !== profile?.uid) ||
      parseDirectPeerUidFromConvId(conv.id, profile?.uid) ||
      '';
    const other = otherUid ? profilesCache[otherUid] : undefined;
    const isMissingProfile = Boolean(otherUid && missingProfileUids[otherUid] && !other);
    const isBlocked = Boolean(otherUid && blockedIds.includes(otherUid));
    const nickname = getConversationLoveNickname(conv, otherUid);
    return {
      title:
        nickname ||
        other?.displayName?.trim() ||
        (other?.username ? `@${other.username}` : '') ||
        conv.name?.trim() ||
        (isMissingProfile ? 'Account unavailable' : 'Loading contact...'),
      avatar: other?.photoURL || '',
      isOnline: isBlocked ? false : isUserActuallyOnline(other, presenceNow),
      kind: 'user' as const,
      isBlocked,
    };
  };

  const { archivedCount, archivedUnreadCount } = useMemo(
    () => getArchivedSummary(conversations, memberStates, profile?.uid, blockedIds),
    [conversations, memberStates, profile?.uid, blockedIds]
  );

  const archivedConversations = useMemo(
    () =>
      filterAndSortConversations({
        conversations,
        memberStates,
        filter: 'archived',
        search,
        getTitle: (conv) => getConversationDisplay(conv).title,
      }),
    [conversations, memberStates, profilesCache, missingProfileUids, profile?.uid, search, blockedIds]
  );

  const handleUnarchive = async (conv: Conversation) => {
    if (!profile) return;
    try {
      await updateMemberPreferences(conv.id, profile.uid, { archived: false });
      notify('Conversation unarchived');
    } catch {
      notify('Could not unarchive conversation.', 'error');
    }
  };

  const actionMeta = actionConv ? memberStates[actionConv.id] : undefined;

  return (
    <div
      className="h-full flex flex-col border-r border-[var(--vibe-border)]"
      style={{ backgroundColor: 'var(--vibe-surface)' }}
    >
      {/* Header */}
      <div
        className="shrink-0 pt-safe border-b border-[var(--vibe-border)]"
        style={{ backgroundColor: 'var(--vibe-header-bg)', color: 'var(--vibe-header-text)' }}
      >
        <div className="px-2.5 sm:px-3.5 py-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[var(--vibe-surface-elevated)] active:scale-95 flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="Back to chats"
            title="Back to chats"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-extrabold font-display tracking-tight truncate leading-tight">
              Archived Chats
            </h1>
            <p className="text-[11px] opacity-75 truncate tabular-nums">
              {archivedCount === 0
                ? 'No archived conversations'
                : `${archivedCount} ${archivedCount === 1 ? 'conversation' : 'conversations'}${
                    archivedUnreadCount > 0 ? ` · ${archivedUnreadCount} unread` : ''
                  }`}
            </p>
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="px-4 pt-3 pb-3 shrink-0">
        <div className="relative">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--vibe-icon)' }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search archived conversations"
            className="w-full h-11 pl-10 pr-3 rounded-xl text-base sm:text-sm placeholder:text-[var(--vibe-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
            style={{ backgroundColor: 'var(--vibe-search-bg)', color: 'var(--vibe-input-text)' }}
          />
        </div>
      </div>

      {/* Archived List */}
      <div className="flex-1 overflow-y-auto touch-scroll px-2 pb-24 lg:pb-4 space-y-1">
        {archivedConversations.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[var(--vibe-surface-elevated)] text-[var(--vibe-text-muted)] flex items-center justify-center mx-auto mb-3">
              <Archive className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold">
              {search ? 'No matching archived chats' : 'No archived chats'}
            </p>
            <p className="text-xs text-[var(--vibe-text-muted)] mt-1 leading-relaxed">
              {search
                ? 'Try a different keyword.'
                : 'Chats you archive from your main list stay tucked away safely here.'}
            </p>
          </div>
        ) : (
          archivedConversations.map((conv) => {
            const disp = getConversationDisplay(conv);
            const meta = memberStates[conv.id];
            const isSelected = selectedId === conv.id;
            const isBlocked = disp.isBlocked;
            const unread = isBlocked ? 0 : meta?.unreadCount || 0;
            const isLove = conv.loveMode?.enabled || conv.themeId === 'love';

            return (
              <div
                key={conv.id}
                className={`relative group rounded-2xl transition-all duration-200 flex items-center ${
                  isSelected
                    ? 'bg-[var(--vibe-accent-soft)] ring-1 ring-[var(--vibe-accent)]/25'
                    : 'hover:bg-[var(--vibe-surface-elevated)] active:bg-[var(--vibe-surface-elevated)]'
                } ${homeEffectsEnabled && !isSelected ? 'hover:translate-x-[2px]' : ''}`}
                style={!isSelected ? { backgroundColor: 'var(--vibe-card-bg)' } : undefined}
              >
                <button
                  onClick={() => onSelect(conv.id)}
                  className="flex-1 min-w-0 min-h-[68px] p-3 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Avatar
                    src={disp.avatar}
                    name={disp.title}
                    size="md"
                    isOnline={disp.isOnline}
                    showOnlineDot={disp.kind === 'user' && !isBlocked}
                    kind={disp.kind}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-semibold truncate">{disp.title}</span>
                        {isBlocked && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-500 text-[10px] font-bold shrink-0">
                            Blocked
                          </span>
                        )}
                        {isLove && !isBlocked && (
                          <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" />
                        )}
                        {conv.type === 'self' && (
                          <Bookmark className="w-3 h-3 text-[var(--vibe-text-muted)] shrink-0" />
                        )}
                      </div>
                      <span className="text-[11px] text-[var(--vibe-text-muted)] tabular-nums shrink-0">
                        {formatConversationTime(conv.lastMessageAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                        {isBlocked
                          ? 'Blocked · Chat history preserved'
                          : `${
                              conv.lastMessageSenderId === profile?.uid &&
                              conv.lastMessageType !== 'system'
                                ? 'You: '
                                : ''
                            }${conv.lastMessageText || 'Say hello'}`}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {meta?.muted && <BellOff className="w-3 h-3 text-[var(--vibe-text-muted)]" />}
                        {meta?.pinned && <Pin className="w-3 h-3 text-[var(--vibe-text-muted)]" />}
                        {unread > 0 && (
                          <span
                            className="min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums"
                            style={{
                              backgroundColor: 'var(--vibe-accent)',
                              color: 'var(--vibe-accent-text)',
                            }}
                          >
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleUnarchive(conv);
                  }}
                  className="min-w-[40px] min-h-[44px] rounded-xl text-[var(--vibe-text-muted)] hover:text-[var(--vibe-accent)] hover:bg-[var(--vibe-surface)]/80 flex items-center justify-center shrink-0 transition cursor-pointer"
                  aria-label={`Unarchive ${disp.title}`}
                  title="Unarchive chat"
                >
                  <ArchiveRestore className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActionConv(conv);
                  }}
                  className="min-w-[40px] min-h-[44px] mr-1 rounded-xl text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] hover:bg-[var(--vibe-surface)]/80 flex items-center justify-center shrink-0 transition cursor-pointer"
                  aria-label={`Options for ${disp.title}`}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Action Sheet */}
      {actionConv && profile && (
        <div
          onClick={() => setActionConv(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xs rounded-t-3xl sm:rounded-3xl border-t sm:border border-[var(--vibe-border)] p-5 pb-safe shadow-2xl space-y-1.5"
            style={{ backgroundColor: 'var(--vibe-dialog-bg)' }}
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
            <p className="text-xs font-semibold text-[var(--vibe-text-muted)] px-3 pb-2 truncate">
              {getConversationDisplay(actionConv).title}
            </p>
            <button
              onClick={async () => {
                const target = actionConv;
                setActionConv(null);
                await handleUnarchive(target);
              }}
              className="w-full h-12 px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
            >
              <ArchiveRestore className="w-4 h-4" />
              Unarchive chat
            </button>
            <button
              onClick={async () => {
                const target = actionConv;
                setActionConv(null);
                await updateMemberPreferences(target.id, profile.uid, {
                  pinned: !actionMeta?.pinned,
                });
              }}
              className="w-full h-12 px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
            >
              <Pin className="w-4 h-4" />
              {actionMeta?.pinned ? 'Unpin chat' : 'Pin chat'}
            </button>
            <button
              onClick={async () => {
                const target = actionConv;
                setActionConv(null);
                await updateMemberPreferences(target.id, profile.uid, {
                  muted: !actionMeta?.muted,
                });
              }}
              className="w-full h-12 px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
            >
              <BellOff className="w-4 h-4" />
              {actionMeta?.muted ? 'Unmute notifications' : 'Mute notifications'}
            </button>
            {actionConv.type !== 'self' && (
              <button
                onClick={async () => {
                  const target = actionConv;
                  setActionConv(null);
                  await deleteConversationForUser(target, profile.uid);
                  notify('Conversation removed');
                }}
                className="w-full h-12 px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {actionConv.type === 'group' ? 'Leave group' : 'Delete chat'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
