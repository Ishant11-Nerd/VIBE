import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BellOff,
  Bookmark,
  Heart,
  MoreVertical,
  Pin,
  Plus,
  Search,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { usePresenceNow, useVibe } from '../../context/VibeContext';
import { formatConversationTime, isUserActuallyOnline } from '../../lib/dateUtils';
import { filterAndSortConversations, getArchivedSummary } from '../../lib/messagingUtils';
import { GroupedAuthorStatuses, groupStatusesByAuthor } from '../../lib/statusUtils';
import { deleteConversationForUser, getConversationLoveNickname, parseDirectPeerUidFromConvId, updateMemberPreferences } from '../../lib/vibeService';
import { Conversation } from '../../types/vibe';
import { Avatar } from '../common/Avatar';
import { VibeMark } from '../common/VibeLogo';
import { THEME_DECOR_META, ThemeDecorations } from '../themes/ThemeDecorations';

interface ConversationListProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenNewGroup: () => void;
  onOpenStarred: () => void;
  onOpenArchived: () => void;
  onOpenStatusCreator: () => void;
  onViewStatus: (group: GroupedAuthorStatuses) => void;
}

type FilterMode = 'all' | 'pinned' | 'groups';

export const ConversationList: React.FC<ConversationListProps> = ({
  selectedId,
  onSelect,
  onOpenNewGroup,
  onOpenStarred,
  onOpenArchived,
  onOpenStatusCreator,
  onViewStatus,
}) => {
  const {
    profile,
    settings,
    blockedIds,
    conversations,
    memberStates,
    profilesCache,
    missingProfileUids,
    statuses,
    seenStatusIds,
    activeThemeId,
    colorMode,
    notify,
  } = useVibe();
  const presenceNow = usePresenceNow();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [actionConv, setActionConv] = useState<Conversation | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as Node;
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(target) &&
        !menuButtonRef.current?.contains(target)
      ) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const homeEffectsEnabled = settings?.homeEffectsEnabled !== false;
  const decorMeta = THEME_DECOR_META[activeThemeId] || THEME_DECOR_META.default;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const greetingName = profile?.displayName?.trim() || profile?.username || '';

  const getConversationDisplay = (conv: Conversation) => {
    if (conv.type === 'self') {
      return {
        title: conv.name || 'Notes to Self',
        avatar: '',
        isOnline: false,
        kind: 'self' as const,
        otherUid: null,
      };
    }
    if (conv.type === 'group') {
      return {
        title: conv.name || 'Group Chat',
        avatar: conv.avatarURL,
        isOnline: false,
        kind: 'group' as const,
        otherUid: null,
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
      otherUid,
      isBlocked,
    };
  };

  // Group all active 24h statuses by author in chronological order (oldest -> newest)
  const groupedStatusesByAuthor = useMemo(
    () => groupStatusesByAuthor(statuses, seenStatusIds, profile?.uid),
    [statuses, seenStatusIds, profile?.uid]
  );

  const { archivedCount, archivedUnreadCount } = useMemo(
    () => getArchivedSummary(conversations, memberStates, profile?.uid, blockedIds),
    [conversations, memberStates, profile?.uid, blockedIds]
  );

  const filteredConversations = useMemo(
    () =>
      filterAndSortConversations({
        conversations,
        memberStates,
        filter,
        search,
        getTitle: (conv) => getConversationDisplay(conv).title,
      }),
    [conversations, memberStates, profilesCache, missingProfileUids, profile?.uid, search, filter, blockedIds]
  );

  const actionMeta = actionConv ? memberStates[actionConv.id] : undefined;

  return (
    <div
      className="relative h-full flex flex-col border-r border-[var(--vibe-border)]"
      style={{ backgroundColor: 'var(--vibe-surface)' }}
    >
      {/* Theme-Decorated Homescreen Header + Story Strip */}
      <div
        className="relative overflow-hidden shrink-0 border-b border-[var(--vibe-border)]/70"
        style={{ backgroundColor: 'var(--vibe-header-bg)', color: 'var(--vibe-header-text)' }}
      >
        <ThemeDecorations
          themeId={activeThemeId}
          mode={colorMode}
          variant="header"
          floatingHeartsEnabled={settings?.floatingHeartsEnabled !== false}
          effectsEnabled={homeEffectsEnabled}
        />

        {/* Header (Safe-Area Aware for iOS & Android) */}
        <div className="relative z-10 pt-safe">
          <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden">
                <VibeMark size={30} />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl font-extrabold font-display tracking-tight truncate leading-tight">
                  Chats
                </h1>
                <p className="text-[11px] opacity-75 truncate">
                  {greetingName ? `${greeting}, ${greetingName}` : greeting}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={onOpenStarred}
                className="min-w-[44px] min-h-[44px] rounded-xl active:scale-95 hover:bg-[var(--vibe-surface-elevated)]/80 flex items-center justify-center transition cursor-pointer"
                title="Starred messages"
                aria-label="Starred messages"
              >
                <Star className="w-[18px] h-[18px]" />
              </button>
              <button
                onClick={onOpenNewGroup}
                className="min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }}
                title="Create group chat"
              >
                <Users className="w-4 h-4" />
                <span>Group</span>
              </button>
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="relative min-w-[44px] min-h-[44px] rounded-xl active:scale-95 hover:bg-[var(--vibe-surface-elevated)]/80 flex items-center justify-center transition cursor-pointer"
                title="More chat options"
                aria-label="More chat options"
                aria-expanded={menuOpen}
              >
                <MoreVertical className="w-[18px] h-[18px]" />
                {archivedUnreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full"
                    style={{ backgroundColor: 'var(--vibe-accent)' }}
                  />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Daily Status Strip (24h ephemeral stories with theme-matched rings) */}
        <div className="relative z-10 px-4 pb-3 pt-1">
          <div className="flex items-start gap-2.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              onClick={onOpenStatusCreator}
              className="flex flex-col items-center gap-1.5 w-[76px] shrink-0 active:scale-95 transition cursor-pointer"
            >
              <div className="relative p-[4px]">
                <Avatar src={profile?.photoURL} name={profile?.displayName || 'You'} size="md" />
                <span
                  className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded-full flex items-center justify-center ring-2 ring-[var(--vibe-header-bg)]"
                  style={{ backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }}
                >
                  <Plus className="w-3 h-3" />
                </span>
              </div>
              <span className="w-full text-[11px] font-medium leading-[1.2] text-center opacity-75 line-clamp-2 break-words">
                Your story
              </span>
            </button>

            {groupedStatusesByAuthor.map((group) => {
              const isOwnStatus = group.isOwn;
              const seen = isOwnStatus || !group.hasUnviewed;
              const authorLabel = isOwnStatus
                ? group.totalCount > 1
                  ? `My updates (${group.totalCount})`
                  : 'My update'
                : group.totalCount > 1
                  ? `${group.authorName} (${group.totalCount})`
                  : group.authorName;

              const totalSegments = Math.min(group.statuses.length, 12);
              const radius = 25;
              const circumference = 2 * Math.PI * radius;
              const gapLen = totalSegments > 1 ? 3.5 : 0;
              const segLen = Math.max(
                2,
                (circumference - gapLen * totalSegments) / Math.max(1, totalSegments)
              );

              return (
                <button
                  key={group.authorId}
                  onClick={() => onViewStatus(group)}
                  className="flex flex-col items-center gap-1.5 w-[76px] shrink-0 active:scale-95 transition cursor-pointer"
                  title={authorLabel}
                >
                  <div
                    className={`relative w-[56px] h-[56px] rounded-full flex items-center justify-center ${
                      !seen && homeEffectsEnabled ? 'animate-vibe-ring-pulse' : ''
                    }`}
                  >
                    {totalSegments === 1 ? (
                      <div
                        className="absolute inset-0 rounded-full p-[2.5px]"
                        style={{
                          background: seen ? 'var(--vibe-border)' : decorMeta.storyGradient,
                        }}
                      >
                        <div
                          className="w-full h-full rounded-full"
                          style={{ backgroundColor: 'var(--vibe-header-bg)' }}
                        />
                      </div>
                    ) : (
                      <svg
                        viewBox="0 0 56 56"
                        className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                        aria-hidden="true"
                      >
                        {group.statuses.slice(-12).map((st, idx) => {
                          const itemSeen = isOwnStatus || seenStatusIds.includes(st.id);
                          const dashOffset = -(idx * (segLen + gapLen));
                          return (
                            <circle
                              key={st.id}
                              cx="28"
                              cy="28"
                              r={radius}
                              fill="none"
                              stroke={itemSeen ? 'var(--vibe-border)' : 'var(--vibe-accent)'}
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeDasharray={`${segLen} ${circumference - segLen}`}
                              strokeDashoffset={dashOffset}
                            />
                          );
                        })}
                      </svg>
                    )}

                    <div className="relative z-10 p-[3px] rounded-full">
                      <Avatar
                        src={
                          profilesCache[group.authorId] !== undefined
                            ? profilesCache[group.authorId].photoURL
                            : group.authorPhotoURL
                        }
                        name={profilesCache[group.authorId]?.displayName || group.authorName}
                        size="md"
                      />
                    </div>
                  </div>
                  <span className="w-full text-[11px] font-medium leading-[1.2] text-center line-clamp-2 break-words">
                    {authorLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Overflow Menu (placed outside overflow-hidden theme header so menu never clips) */}
      {menuOpen && (
        <div
          ref={menuContainerRef}
          role="menu"
          aria-label="Chats menu"
          className="absolute right-3 top-[calc(env(safe-area-inset-top,0px)+58px)] z-50 w-56 rounded-2xl border border-[var(--vibe-border)] p-1.5 shadow-xl backdrop-blur-md"
          style={{ backgroundColor: 'var(--vibe-dialog-bg)', color: 'var(--vibe-text)' }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenArchived();
            }}
            className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] transition cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Archive className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-icon)' }} />
              <span className="truncate">Archived Chats</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0 tabular-nums text-[var(--vibe-text-muted)]">
              {archivedUnreadCount > 0 && (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--vibe-accent)' }}
                  aria-label={`${archivedUnreadCount} unread`}
                />
              )}
              <span>{archivedCount}</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenStarred();
            }}
            className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] transition cursor-pointer"
          >
            <Star className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-icon)' }} />
            <span className="truncate">Starred Messages</span>
          </button>
        </div>
      )}

      {/* Search & Filter Tabs */}
      <div className="px-4 pt-3 pb-3 space-y-2.5 shrink-0">
        <div className="relative">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--vibe-icon)' }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations"
            className="w-full h-11 pl-10 pr-3 rounded-xl text-base sm:text-sm placeholder:text-[var(--vibe-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
            style={{ backgroundColor: 'var(--vibe-search-bg)', color: 'var(--vibe-input-text)' }}
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--vibe-surface-elevated)]">
          {(['all', 'pinned', 'groups'] as FilterMode[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`flex-1 min-h-[36px] text-xs font-semibold rounded-lg capitalize transition cursor-pointer whitespace-nowrap ${
                filter === tab
                  ? 'bg-[var(--vibe-card-bg)] text-[var(--vibe-text)] shadow-xs'
                  : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto touch-scroll px-2 pb-24 lg:pb-4 space-y-1">
        {filteredConversations.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold">
              {filter === 'pinned'
                ? 'No pinned chats'
                : filter === 'groups'
                  ? 'No group chats'
                  : 'No conversations found'}
            </p>
            <p className="text-xs text-[var(--vibe-text-muted)] mt-1 leading-relaxed">
              {search
                ? 'Try a different keyword.'
                : 'Add friends by @username in the Friends tab to start chatting.'}
            </p>
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const disp = getConversationDisplay(conv);
            const meta = memberStates[conv.id];
            const isSelected = selectedId === conv.id;
            const isBlocked = Boolean((disp as { isBlocked?: boolean }).isBlocked);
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

                {/* Always-reachable touch button for chat actions (Pin / Mute / Archive / Delete) */}
                <button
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

      {/* Touch-Optimized Conversation Action Bottom Sheet */}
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
            <button
              onClick={async () => {
                const target = actionConv;
                const willArchive = !actionMeta?.archived;
                setActionConv(null);
                await updateMemberPreferences(target.id, profile.uid, {
                  archived: willArchive,
                });
                notify(willArchive ? 'Conversation archived' : 'Conversation unarchived');
              }}
              className="w-full h-12 px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
            >
              <Archive className="w-4 h-4" />
              {actionMeta?.archived ? 'Unarchive chat' : 'Archive chat'}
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
