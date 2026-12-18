import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Activity,
  ArrowLeft,
  Calendar,
  Edit3,
  Film,
  FolderHeart,
  Grid,
  Heart,
  Image as ImageIcon,
  LayoutList,
  MapPin,
  Plus,
  Search,
  Settings2,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { daysBetween, daysUntilNextOccurrence, formatConversationTime } from '../../lib/dateUtils';
import { db } from '../../lib/firebase';
import {
  trackFirestoreRead,
  trackListenerCreated,
  trackListenerRemoved,
} from '../../lib/firestoreDiagnostics';
import { useResolvedMediaUrl } from '../../lib/media';
import { getConversationLoveNickname, unstarMessage, updateMemory } from '../../lib/vibeService';
import {
  MemoryItem,
  MemoryMediaItem,
  MemorySpace,
  SpaceActivity,
  UserProfile,
} from '../../types/vibe';
import { Avatar } from '../common/Avatar';
import { MemoryDetailLightbox } from './MemoryDetailLightbox';
import { MemoryEditorModal, SCRAPBOOK_PAPER_STYLES } from './MemoryEditorModal';
import { MemoryShareModal } from './MemoryShareModal';
import { MemorySpaceModal } from './MemorySpaceModal';

interface MemoriesViewProps {
  onOpenChat: (conversationId: string) => void;
}

type MainFilter = 'all' | 'favorites' | 'shared' | 'photo' | 'milestone' | 'starred';
type ViewMode = 'timeline' | 'grid' | 'polaroid';

function getMemoryMedia(mem: MemoryItem): MemoryMediaItem[] {
  if (mem.mediaItems && mem.mediaItems.length > 0) return mem.mediaItems;
  if (mem.mediaURL) {
    return [{ id: 'legacy', url: mem.mediaURL, type: 'image', caption: '' }];
  }
  return [];
}

function formatMonthGroup(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Undated Moments';
  return parsed.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatReadableDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr || '';
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const ResolvedMediaTile: React.FC<{
  src: string;
  type?: 'image' | 'video';
  alt: string;
  className: string;
}> = ({ src, type = 'image', alt, className }) => {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) {
    return <div className={`${className} skeleton-shimmer`} />;
  }
  if (type === 'video') {
    return (
      <div className={`relative ${className}`}>
        <video src={resolved} muted playsInline className="w-full h-full object-cover" />
        <span className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center">
          <Film className="w-3.5 h-3.5" />
        </span>
      </div>
    );
  }
  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      className={className}
    />
  );
};

const SpaceShelfCard: React.FC<{
  space: MemorySpace;
  count: number;
  profilesCache: Record<string, UserProfile>;
  onOpen: () => void;
}> = ({ space, count, profilesCache, onOpen }) => {
  const resolvedCover = useResolvedMediaUrl(space.coverURL);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative w-60 sm:w-64 h-36 rounded-2xl overflow-hidden border border-[var(--vibe-border)] bg-[var(--vibe-card-bg)] text-left shrink-0 transition hover:-translate-y-0.5 hover:shadow-lg cursor-pointer"
    >
      {resolvedCover ? (
        <img
          src={resolvedCover}
          alt={space.name}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover transition duration-500 group-hover:scale-105"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, var(--vibe-accent) 0%, var(--vibe-surface-elevated) 100%)',
            opacity: 0.28,
          }}
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: resolvedCover
            ? 'linear-gradient(180deg, rgba(15,23,42,0.12) 0%, rgba(15,23,42,0.82) 100%)'
            : 'linear-gradient(180deg, transparent 0%, rgba(15,23,42,0.55) 100%)',
        }}
      />

      <div className="relative z-10 h-full p-4 flex flex-col justify-between text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold opacity-90 drop-shadow-sm">
            Shared Space
          </span>
          <div className="flex -space-x-2">
            {space.memberIds.slice(0, 3).map((uid) => (
              <div
                key={uid}
                className="w-6 h-6 rounded-full ring-2 ring-black/40 overflow-hidden bg-slate-700"
              >
                <Avatar
                  src={profilesCache[uid]?.photoURL}
                  name={profilesCache[uid]?.displayName || 'Member'}
                  size="xs"
                />
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-base font-bold font-display truncate drop-shadow-sm">{space.name}</h3>
          <p className="text-[11px] text-white/85 mt-0.5 tabular-nums">
            {count} {count === 1 ? 'memory' : 'memories'} · {space.memberIds.length}{' '}
            {space.memberIds.length === 1 ? 'member' : 'members'}
          </p>
        </div>
      </div>
    </button>
  );
};

const ScrapbookMemoryCard: React.FC<{
  memory: MemoryItem;
  viewMode: ViewMode;
  profile: UserProfile;
  profilesCache: Record<string, UserProfile>;
  spaceName?: string;
  onOpen: () => void;
  onEdit: () => void;
  onShare: () => void;
  onToggleFavorite: () => void;
}> = ({
  memory,
  viewMode,
  profile,
  profilesCache,
  spaceName,
  onOpen,
  onEdit,
  onShare,
  onToggleFavorite,
}) => {
  const media = useMemo(() => getMemoryMedia(memory), [memory]);
  const isOwner = memory.ownerId === profile.uid;
  const canEdit = isOwner || (memory.editorIds || []).includes(profile.uid);
  const authorName =
    memory.authorName ||
    (isOwner ? profile.displayName : profilesCache[memory.ownerId]?.displayName) ||
    'Member';

  const paper = memory.bgStyle && memory.bgStyle !== 'default'
    ? SCRAPBOOK_PAPER_STYLES[memory.bgStyle]
    : undefined;
  const effectiveLayout = viewMode === 'polaroid' ? 'polaroid' : memory.layout || 'editorial';
  const isPolaroid = effectiveLayout === 'polaroid';
  const isCollage = effectiveLayout === 'collage';
  const isJournal = effectiveLayout === 'grid';
  const reactionTotal = Object.values(memory.reactions || {}).reduce(
    (sum, arr) => sum + arr.length,
    0
  );

  const cardStyle: React.CSSProperties = paper
    ? {
        backgroundColor: paper.bg,
        color: paper.text,
        borderColor: paper.border,
      }
    : {
        backgroundColor: 'var(--vibe-card-bg)',
        color: 'var(--vibe-text)',
        borderColor: 'var(--vibe-border)',
      };

  const mutedStyle: React.CSSProperties = {
    color: paper ? paper.muted : 'var(--vibe-text-muted)',
  };

  const accentStyle: React.CSSProperties = {
    color: paper ? paper.accent : 'var(--vibe-accent)',
  };

  const borderColor = paper ? paper.border : 'var(--vibe-border)';
  const frameBg = paper ? paper.frameBg : 'var(--vibe-surface-elevated)';
  const iconHoverClass = paper
    ? paper.isDark
      ? 'hover:bg-white/10'
      : 'hover:bg-black/8'
    : 'hover:bg-[var(--vibe-surface-elevated)]';

  const renderFooter = (compact = false) => (
    <div
      className={`${compact ? 'mt-3 pt-2.5 px-1' : 'px-5 py-3'} border-t flex items-center justify-between gap-2`}
      style={{ borderColor }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="min-w-0 text-[11px] truncate" style={mutedStyle}>
        <span>By {authorName}</span>
        {memory.sharedWith.length > 1 && <span> · Shared ({memory.sharedWith.length - 1})</span>}
        {reactionTotal > 0 && <span> · {reactionTotal} ♥</span>}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {canEdit && (
          <button
            type="button"
            onClick={onToggleFavorite}
            className={`w-8 h-8 rounded-lg ${iconHoverClass} flex items-center justify-center transition cursor-pointer`}
            title="Toggle favourite"
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                memory.isFavorite ? 'fill-rose-500 text-rose-500' : ''
              }`}
            />
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={onEdit}
            className={`w-8 h-8 rounded-lg ${iconHoverClass} flex items-center justify-center transition cursor-pointer`}
            title="Edit memory"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
        )}
        {isOwner && (
          <button
            type="button"
            onClick={onShare}
            className={`w-8 h-8 rounded-lg ${iconHoverClass} flex items-center justify-center transition cursor-pointer`}
            title="Share memory"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  if (isPolaroid) {
    return (
      <article
        style={cardStyle}
        className="group min-w-0 rounded-2xl border p-3 pb-3.5 shadow-sm hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between cursor-pointer"
        onClick={onOpen}
      >
        <div className="min-w-0">
          {media.length > 0 ? (
            <div
              className="p-1.5 rounded-xl border"
              style={{ backgroundColor: frameBg, borderColor }}
            >
              <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-black/10">
                <ResolvedMediaTile
                  src={memory.coverURL || media[0].url}
                  type={media[0].type}
                  alt={memory.title}
                  className="w-full h-full object-cover transition duration-500 group-hover:scale-105"
                />
                {media.length > 1 && (
                  <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[11px] font-semibold tabular-nums">
                    +{media.length - 1}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div
              className="aspect-[4/3] rounded-xl border border-dashed p-4 flex items-center justify-center text-center"
              style={{ borderColor, backgroundColor: frameBg }}
            >
              <p className="text-sm italic leading-relaxed line-clamp-4">
                {memory.note || memory.title}
              </p>
            </div>
          )}

          <div className="pt-3.5 px-1 min-w-0">
            <h3 className="text-base font-bold font-display leading-snug line-clamp-1">
              {memory.title}
            </h3>
            <p className="text-xs mt-1 tabular-nums truncate" style={mutedStyle}>
              {formatReadableDate(memory.date)}
              {memory.location ? ` · ${memory.location}` : ''}
              {spaceName ? ` · ${spaceName}` : ''}
            </p>
            {memory.note && media.length > 0 && (
              <p className="mt-2 text-xs leading-relaxed line-clamp-2" style={mutedStyle}>
                {memory.note}
              </p>
            )}
            {(memory.tags?.length || 0) > 0 && (
              <p className="mt-2 text-[11px] font-semibold truncate" style={accentStyle}>
                {memory.tags!.slice(0, 3).map((t) => `#${t}`).join('  ')}
              </p>
            )}
          </div>
        </div>

        {renderFooter(true)}
      </article>
    );
  }

  if (isJournal) {
    return (
      <article
        style={cardStyle}
        className="group min-w-0 rounded-2xl border overflow-hidden shadow-sm hover:shadow-lg transition-all duration-200 flex flex-col justify-between cursor-pointer"
        onClick={onOpen}
      >
        <div className="p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-start gap-3.5 min-w-0">
            {media.length > 0 && (
              <div
                className="relative w-20 h-20 rounded-xl overflow-hidden border shrink-0 bg-black/10"
                style={{ borderColor }}
              >
                <ResolvedMediaTile
                  src={memory.coverURL || media[0].url}
                  type={media[0].type}
                  alt={memory.title}
                  className="w-full h-full object-cover transition duration-500 group-hover:scale-105"
                />
                {media.length > 1 && (
                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-semibold tabular-nums">
                    +{media.length - 1}
                  </span>
                )}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium truncate tabular-nums" style={mutedStyle}>
                {formatReadableDate(memory.date)}
                {memory.location ? ` · ${memory.location}` : ''}
              </p>
              <h3 className="mt-1 text-base font-bold font-display leading-snug line-clamp-2">
                {memory.title}
              </h3>
              {(spaceName || memory.albumName) && (
                <p className="mt-0.5 text-[11px] truncate" style={mutedStyle}>
                  {[spaceName, memory.albumName].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>

          {memory.note && (
            <p
              className="text-sm leading-relaxed line-clamp-3 whitespace-pre-wrap pl-3 border-l-2"
              style={{
                color: paper ? paper.muted : 'var(--vibe-text-muted)',
                borderColor: paper ? paper.accent : 'var(--vibe-accent)',
              }}
            >
              {memory.note}
            </p>
          )}

          {(memory.tags?.length || 0) > 0 && (
            <p className="text-xs font-semibold truncate" style={accentStyle}>
              {memory.tags!.slice(0, 4).map((t) => `#${t}`).join('  ')}
            </p>
          )}
        </div>

        {renderFooter(false)}
      </article>
    );
  }

  return (
    <article
      style={cardStyle}
      className="group min-w-0 rounded-3xl border overflow-hidden shadow-sm hover:shadow-lg transition-all duration-200 flex flex-col justify-between cursor-pointer"
      onClick={onOpen}
    >
      <div className="min-w-0">
        {/* Media Region */}
        {media.length > 0 && (
          <div className={isCollage ? 'p-3 pb-0' : 'relative overflow-hidden bg-black/5'}>
            {isCollage && media.length >= 2 ? (
              <div
                className="grid grid-cols-2 gap-1.5 aspect-[4/3] rounded-2xl overflow-hidden p-1 border"
                style={{ backgroundColor: frameBg, borderColor }}
              >
                {media.slice(0, 4).map((m, idx) => (
                  <div
                    key={m.id}
                    className={`relative rounded-xl overflow-hidden ${
                      media.length === 3 && idx === 0 ? 'row-span-2' : ''
                    }`}
                  >
                    <ResolvedMediaTile
                      src={m.url}
                      type={m.type}
                      alt={m.caption || memory.title}
                      className="w-full h-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    {idx === 3 && media.length > 4 && (
                      <div className="absolute inset-0 bg-black/60 text-white font-bold text-sm flex items-center justify-center">
                        +{media.length - 4}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : isCollage ? (
              <div
                className="relative aspect-[4/3] rounded-2xl overflow-hidden p-1.5 border"
                style={{ backgroundColor: frameBg, borderColor }}
              >
                <ResolvedMediaTile
                  src={memory.coverURL || media[0].url}
                  type={media[0].type}
                  alt={memory.title}
                  className="w-full h-full rounded-xl object-cover transition duration-500 group-hover:scale-105"
                />
              </div>
            ) : (
              <div className="relative aspect-[16/10] overflow-hidden">
                <ResolvedMediaTile
                  src={memory.coverURL || media[0].url}
                  type={media[0].type}
                  alt={memory.title}
                  className="w-full h-full object-cover transition duration-500 group-hover:scale-105"
                />
                {media.length > 1 && (
                  <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-black/70 text-white text-[11px] font-semibold tabular-nums">
                    {media.length} items
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Content Region */}
        <div className="p-5 min-w-0">
          <p className="text-[11px] font-medium truncate tabular-nums" style={mutedStyle}>
            {formatReadableDate(memory.date)}
            {memory.location ? ` · ${memory.location}` : ''}
            {spaceName ? ` · ${spaceName}` : ''}
            {memory.albumName ? ` · ${memory.albumName}` : ''}
          </p>

          <h3 className="mt-1.5 text-base font-bold font-display leading-snug line-clamp-2">
            {memory.title}
          </h3>

          {memory.note && (
            <p
              className="mt-2 text-sm leading-relaxed line-clamp-3 whitespace-pre-wrap"
              style={mutedStyle}
            >
              {memory.note}
            </p>
          )}

          {(memory.tags?.length || 0) > 0 && (
            <p className="mt-2.5 text-xs font-semibold truncate" style={accentStyle}>
              {memory.tags!.slice(0, 4).map((t) => `#${t}`).join('  ')}
            </p>
          )}
        </div>
      </div>

      {renderFooter(false)}
    </article>
  );
};

export const MemoriesView: React.FC<MemoriesViewProps> = ({ onOpenChat }) => {
  const {
    profile,
    conversations,
    friends,
    profilesCache,
    memories,
    memorySpaces,
    starredMessages,
    ensureMemoriesLoaded,
    ensureStarredLoaded,
    notify,
  } = useVibe();

  useEffect(() => {
    ensureMemoriesLoaded();
    ensureStarredLoaded();
  }, [ensureMemoriesLoaded, ensureStarredLoaded]);

  const [mainFilter, setMainFilter] = useState<MainFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('timeline');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null);
  const [activeAlbum, setActiveAlbum] = useState<string>('');
  const [showActivityDrawer, setShowActivityDrawer] = useState(false);
  const [spaceActivities, setSpaceActivities] = useState<SpaceActivity[]>([]);

  // Modal states
  const [editorState, setEditorState] = useState<{
    open: boolean;
    editing: MemoryItem | null;
    defaultSpaceId?: string;
    defaultAlbum?: string;
  }>({ open: false, editing: null });
  const [lightboxMemoryId, setLightboxMemoryId] = useState<string | null>(null);
  const [sharingMemoryId, setSharingMemoryId] = useState<string | null>(null);
  const [spaceModalState, setSpaceModalState] = useState<{
    open: boolean;
    editing: MemorySpace | null;
  }>({ open: false, editing: null });

  const friendProfiles = useMemo(
    () =>
      friends
        .map((f) => profilesCache[f.userA === profile?.uid ? f.userB : f.userA])
        .filter((p): p is UserProfile => !!p),
    [friends, profilesCache, profile?.uid]
  );

  const spaceNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    memorySpaces.forEach((sp) => {
      map[sp.id] = sp.name;
    });
    return map;
  }, [memorySpaces]);

  const activeSpace = useMemo(
    () => memorySpaces.find((s) => s.id === activeSpaceId) || null,
    [memorySpaces, activeSpaceId]
  );

  const resolvedSpaceCover = useResolvedMediaUrl(activeSpace?.coverURL || '');

  // Subscribe to Space Activity History when viewing a Combined Space
  useEffect(() => {
    if (!activeSpaceId) {
      setSpaceActivities([]);
      return;
    }
    const path = `memorySpaces/${activeSpaceId}/activities`;
    const listenerId = trackListenerCreated('memory_activities', path);
    const q = query(
      collection(db, 'memorySpaces', activeSpaceId, 'activities'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        trackFirestoreRead('memory_activities', snap.size, path);
        setSpaceActivities(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SpaceActivity, 'id'>) }))
        );
      },
      () => setSpaceActivities([])
    );
    return () => {
      trackListenerRemoved(listenerId);
      unsub();
    };
  }, [activeSpaceId]);

  const loveChats = useMemo(
    () => conversations.filter((c) => c.loveMode?.enabled),
    [conversations]
  );

  // Count memories per space
  const spaceCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    memories.forEach((m) => {
      if (m.spaceId) counts[m.spaceId] = (counts[m.spaceId] || 0) + 1;
    });
    return counts;
  }, [memories]);

  // All unique tags
  const allTags = useMemo(() => {
    const set = new Set<string>();
    memories.forEach((m) => {
      if (activeSpaceId && m.spaceId !== activeSpaceId) return;
      (m.tags || []).forEach((t) => set.add(t));
    });
    return Array.from(set).slice(0, 14);
  }, [memories, activeSpaceId]);

  // Featured memory hero (dashboard only)
  const featuredMemory = useMemo(() => {
    if (activeSpaceId || searchQuery.trim() || activeTag || mainFilter !== 'all') return null;
    const withMedia = memories.filter((m) => getMemoryMedia(m).length > 0);
    return withMedia.find((m) => m.isFavorite) || withMedia[0] || null;
  }, [memories, activeSpaceId, searchQuery, activeTag, mainFilter]);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories
      .filter((m) => {
        if (activeSpaceId) {
          if (m.spaceId !== activeSpaceId) return false;
          if (activeAlbum && (m.albumName || '') !== activeAlbum) return false;
        }
        if (mainFilter === 'favorites' && !m.isFavorite) return false;
        if (mainFilter === 'shared' && m.sharedWith.length <= 1) return false;
        if (mainFilter === 'photo' && getMemoryMedia(m).length === 0 && m.kind !== 'photo') {
          return false;
        }
        if (mainFilter === 'milestone' && m.kind !== 'milestone') return false;
        if (activeTag && !(m.tags || []).includes(activeTag)) return false;
        if (q) {
          const hay = [
            m.title,
            m.note,
            m.location || '',
            m.authorName || '',
            m.albumName || '',
            ...(m.tags || []),
            ...(m.people || []),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [memories, activeSpaceId, activeAlbum, mainFilter, activeTag, searchQuery]);

  const timelineGroups = useMemo(() => {
    const groups: { label: string; items: MemoryItem[] }[] = [];
    const indexMap = new Map<string, number>();
    filteredMemories.forEach((m) => {
      const label = formatMonthGroup(m.date);
      const existing = indexMap.get(label);
      if (existing === undefined) {
        indexMap.set(label, groups.length);
        groups.push({ label, items: [m] });
      } else {
        groups[existing].items.push(m);
      }
    });
    return groups;
  }, [filteredMemories]);

  const activeLightboxMemory = useMemo(
    () => memories.find((m) => m.id === lightboxMemoryId) || null,
    [memories, lightboxMemoryId]
  );

  const activeSharingMemory = useMemo(
    () => memories.find((m) => m.id === sharingMemoryId) || null,
    [memories, sharingMemoryId]
  );

  const canAddToActiveSpace = useMemo(() => {
    if (!activeSpace || !profile) return true;
    return (
      activeSpace.ownerId === profile.uid ||
      (activeSpace.editorIds || []).includes(profile.uid)
    );
  }, [activeSpace, profile]);

  const handleToggleFavorite = async (mem: MemoryItem) => {
    try {
      await updateMemory(mem.id, { isFavorite: !mem.isFavorite });
    } catch {
      notify('Could not update favourite.', 'error');
    }
  };

  if (!profile) return null;

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-6xl mx-auto space-y-7 pb-28 lg:pb-10">
      {/* Combined Space Detail Header OR Main Journal Header */}
      {activeSpace ? (
        <section className="rounded-3xl overflow-hidden border border-[var(--vibe-border)] bg-[var(--vibe-surface)]">
          <div className="relative h-44 sm:h-52 bg-[var(--vibe-surface-elevated)]">
            {resolvedSpaceCover ? (
              <img
                src={resolvedSpaceCover}
                alt={activeSpace.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full"
                style={{
                  background:
                    'linear-gradient(135deg, var(--vibe-accent) 0%, var(--vibe-secondary-bg) 100%)',
                  opacity: 0.3,
                }}
              />
            )}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(15,23,42,0.35) 0%, rgba(15,23,42,0.82) 100%)',
              }}
            />

            <div className="absolute inset-x-0 top-0 p-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveSpaceId(null);
                  setActiveAlbum('');
                  setShowActivityDrawer(false);
                }}
                className="h-9 px-3 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                All Memories
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowActivityDrawer((v) => !v)}
                  className="h-9 px-3 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5" />
                  Activity
                </button>
                <button
                  type="button"
                  onClick={() => setSpaceModalState({ open: true, editing: activeSpace })}
                  className="h-9 px-3 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Manage
                </button>
              </div>
            </div>

            <div className="absolute inset-x-0 bottom-0 p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-white">
              <div className="min-w-0">
                <p className="text-xs text-white/80">
                  Combined Memory Space · {activeSpace.memberIds.length}{' '}
                  {activeSpace.memberIds.length === 1 ? 'member' : 'members'} ·{' '}
                  {spaceCounts[activeSpace.id] || 0}{' '}
                  {(spaceCounts[activeSpace.id] || 0) === 1 ? 'memory' : 'memories'}
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight mt-0.5 truncate">
                  {activeSpace.name}
                </h1>
                {activeSpace.description && (
                  <p className="text-xs sm:text-sm text-white/85 mt-1 max-w-xl line-clamp-2">
                    {activeSpace.description}
                  </p>
                )}
              </div>

              {canAddToActiveSpace && (
                <button
                  type="button"
                  onClick={() =>
                    setEditorState({
                      open: true,
                      editing: null,
                      defaultSpaceId: activeSpace.id,
                      defaultAlbum: activeAlbum,
                    })
                  }
                  className="h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-md"
                  style={{
                    backgroundColor: 'var(--vibe-accent)',
                    color: 'var(--vibe-accent-text)',
                  }}
                >
                  <Plus className="w-4 h-4" />
                  Add Memory Here
                </button>
              )}
            </div>
          </div>

          {/* Space Albums & Members Strip */}
          <div className="px-5 py-3.5 border-t border-[var(--vibe-border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setActiveAlbum('')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
                  activeAlbum === ''
                    ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                    : 'text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
                }`}
              >
                All Albums
              </button>
              {(activeSpace.albums || []).map((alb) => (
                <button
                  type="button"
                  key={alb}
                  onClick={() => setActiveAlbum(activeAlbum === alb ? '' : alb)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
                    activeAlbum === alb
                      ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                      : 'text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
                  }`}
                >
                  {alb}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs text-[var(--vibe-text-muted)]">
              <div className="flex -space-x-2">
                {activeSpace.memberIds.slice(0, 5).map((uid) => (
                  <div
                    key={uid}
                    className="w-7 h-7 rounded-full ring-2 ring-[var(--vibe-surface)] overflow-hidden"
                    title={profilesCache[uid]?.displayName || 'Member'}
                  >
                    <Avatar
                      src={
                        uid === profile.uid ? profile.photoURL : profilesCache[uid]?.photoURL
                      }
                      name={
                        uid === profile.uid
                          ? profile.displayName
                          : profilesCache[uid]?.displayName || 'Member'
                      }
                      size="xs"
                    />
                  </div>
                ))}
              </div>
              <span>
                {activeSpace.ownerId === profile.uid
                  ? 'Owner'
                  : (activeSpace.editorIds || []).includes(profile.uid)
                    ? 'Editor'
                    : 'Viewer'}
              </span>
            </div>
          </div>

          {/* Activity History Drawer */}
          {showActivityDrawer && (
            <div className="px-5 py-4 border-t border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[var(--vibe-accent)]" />
                  Recent Space Activity
                </h3>
                <button
                  type="button"
                  onClick={() => setShowActivityDrawer(false)}
                  className="text-xs text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
                >
                  Close
                </button>
              </div>
              {spaceActivities.length === 0 ? (
                <p className="text-xs text-[var(--vibe-text-muted)]">
                  Activity will appear here as members add or update memories.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {spaceActivities.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between gap-3 text-xs py-1"
                    >
                      <p className="truncate">
                        <span className="font-semibold">{act.actorName}</span> {act.action}
                        {act.targetTitle ? (
                          <span className="font-medium"> “{act.targetTitle}”</span>
                        ) : null}
                      </p>
                      <span className="text-[11px] text-[var(--vibe-text-muted)] shrink-0">
                        {formatConversationTime(act.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      ) : (
        /* Main Journal Top Bar */
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight">
              Memories
            </h1>
            <p className="text-sm text-[var(--vibe-text-muted)] mt-1">
              Your digital scrapbook, shared albums, and moments kept close.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setSpaceModalState({ open: true, editing: null })}
              className="h-10 px-3.5 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderHeart className="w-4 h-4 text-[var(--vibe-accent)]" />
              New Space
            </button>
            <button
              type="button"
              onClick={() => setEditorState({ open: true, editing: null })}
              className="h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              style={{
                backgroundColor: 'var(--vibe-button-bg)',
                color: 'var(--vibe-button-text)',
              }}
            >
              <Plus className="w-4 h-4" />
              New Memory
            </button>
          </div>
        </header>
      )}

      {/* Combined Memory Spaces Shelf (Main Dashboard Only) */}
      {!activeSpace && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold font-display">Combined Memory Spaces</h2>
              <p className="text-xs text-[var(--vibe-text-muted)]">
                Co-curate shared timelines &amp; photo albums with partners, friends, or trips.
              </p>
            </div>
          </div>

          <div className="flex items-stretch gap-3.5 overflow-x-auto pb-2">
            {memorySpaces.map((sp) => (
              <SpaceShelfCard
                key={sp.id}
                space={sp}
                count={spaceCounts[sp.id] || 0}
                profilesCache={profilesCache}
                onOpen={() => {
                  setActiveSpaceId(sp.id);
                  setActiveAlbum('');
                  setMainFilter('all');
                }}
              />
            ))}

            <button
              type="button"
              onClick={() => setSpaceModalState({ open: true, editing: null })}
              className="w-56 h-36 rounded-2xl border border-dashed border-[var(--vibe-border)] bg-[var(--vibe-surface)]/70 hover:bg-[var(--vibe-surface-elevated)] transition flex flex-col items-center justify-center gap-2 text-center p-4 shrink-0 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold">Create a Shared Space</p>
                <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5">
                  e.g. “Us ❤️” or “Summer Trip”
                </p>
              </div>
            </button>
          </div>
        </section>
      )}

      {/* Love Mode Milestones Banner (Main Dashboard Only) */}
      {!activeSpace && mainFilter !== 'starred' && loveChats.length > 0 && (
        <section className="grid sm:grid-cols-2 gap-4">
          {loveChats.map((lc) => {
            const otherId = lc.memberIds.find((id) => id !== profile.uid) || '';
            const label =
              getConversationLoveNickname(lc, otherId) ||
              profilesCache[otherId]?.displayName ||
              'Love Chat';
            const togetherDays = lc.loveMode?.relationshipStartDate
              ? daysBetween(lc.loveMode.relationshipStartDate)
              : 0;
            const nextAnniv = lc.loveMode?.anniversaryDate
              ? daysUntilNextOccurrence(lc.loveMode.anniversaryDate)
              : null;

            return (
              <div
                key={lc.id}
                className="rounded-3xl p-5 bg-[var(--vibe-card-bg)] border border-rose-300/50 dark:border-rose-900/50 flex items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-rose-500 text-xs font-semibold">
                    <Heart className="w-3.5 h-3.5 fill-rose-500" />
                    <span>Love Mode · {label}</span>
                  </div>
                  <p className="mt-1.5 text-2xl font-extrabold font-display tabular-nums">
                    {togetherDays > 0 ? `${togetherDays} days together` : 'Together'}
                  </p>
                  {nextAnniv !== null && (
                    <p className="text-xs text-[var(--vibe-text-muted)] mt-0.5 tabular-nums">
                      {nextAnniv === 0
                        ? 'Happy Anniversary today!'
                        : `${nextAnniv} days until next anniversary`}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChat(lc.id)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/12 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer shrink-0"
                >
                  Open Chat
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* Featured Memory Hero (Main Dashboard Only) */}
      {featuredMemory && (
        <section
          onClick={() => setLightboxMemoryId(featuredMemory.id)}
          className="group relative rounded-3xl overflow-hidden border border-[var(--vibe-border)] bg-[var(--vibe-card-bg)] grid md:grid-cols-12 cursor-pointer hover:shadow-xl transition"
        >
          <div className="md:col-span-7 aspect-[16/10] md:aspect-auto md:min-h-[260px] overflow-hidden bg-black/10">
            <ResolvedMediaTile
              src={featuredMemory.coverURL || getMemoryMedia(featuredMemory)[0]?.url || ''}
              type={getMemoryMedia(featuredMemory)[0]?.type || 'image'}
              alt={featuredMemory.title}
              className="w-full h-full object-cover transition duration-500 group-hover:scale-105"
            />
          </div>
          <div className="md:col-span-5 p-6 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-semibold" style={{ color: 'var(--vibe-accent)' }}>
                {featuredMemory.isFavorite ? 'Featured Favourite' : 'Latest Highlight'}
              </p>
              <h2 className="mt-2 text-2xl font-extrabold font-display leading-tight">
                {featuredMemory.title}
              </h2>
              <p className="mt-2 text-xs text-[var(--vibe-text-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatReadableDate(featuredMemory.date)}
                </span>
                {featuredMemory.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {featuredMemory.location}
                  </span>
                )}
              </p>
              {featuredMemory.note && (
                <p className="mt-3 text-sm text-[var(--vibe-text-muted)] leading-relaxed line-clamp-3">
                  {featuredMemory.note}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[var(--vibe-border)] text-xs">
              <span className="text-[var(--vibe-text-muted)]">
                {getMemoryMedia(featuredMemory).length}{' '}
                {getMemoryMedia(featuredMemory).length === 1 ? 'photo' : 'photos'}
              </span>
              <span className="font-semibold" style={{ color: 'var(--vibe-accent)' }}>
                Open story →
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Search, Filter Tabs & View Mode Controls */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--vibe-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, stories, places, #tags, or people..."
              className="w-full h-11 pl-10 pr-9 rounded-xl bg-[var(--vibe-search-bg)] text-[var(--vibe-text)] border border-[var(--vibe-border)] text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* View Mode Switcher */}
          {mainFilter !== 'starred' && (
            <div className="inline-flex p-1 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shrink-0 self-start sm:self-auto">
              {[
                { id: 'timeline', label: 'Timeline', Icon: LayoutList },
                { id: 'grid', label: 'Grid', Icon: Grid },
                { id: 'polaroid', label: 'Polaroid', Icon: ImageIcon },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id as ViewMode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                    viewMode === id
                      ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                      : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'all', label: 'All Memories' },
            { id: 'favorites', label: 'Favourites' },
            { id: 'shared', label: 'Shared' },
            { id: 'photo', label: 'Photos & Videos' },
            { id: 'milestone', label: 'Milestones' },
            ...(!activeSpace
              ? [{ id: 'starred', label: `Starred Messages (${starredMessages.length})` }]
              : []),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMainFilter(item.id as MainFilter)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                mainFilter === item.id
                  ? 'bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)]'
                  : 'text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Tag Filter Strip */}
        {mainFilter !== 'starred' && allTags.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {activeTag && (
              <button
                type="button"
                onClick={() => setActiveTag('')}
                className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-500 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
                Clear #{activeTag}
              </button>
            )}
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setActiveTag(activeTag === tag ? '' : tag)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 ${
                  activeTag === tag
                    ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                    : 'bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Main Content Area: Starred Messages OR Scrapbook Memories */}
      {mainFilter === 'starred' ? (
        <section>
          {starredMessages.length === 0 ? (
            <div className="rounded-3xl p-12 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-center">
              <Star className="w-8 h-8 mx-auto mb-3 text-amber-500" />
              <h3 className="text-base font-bold font-display">No starred messages yet</h3>
              <p className="mt-1 text-sm text-[var(--vibe-text-muted)]">
                Star any meaningful message inside a chat to keep it preserved here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {starredMessages.map((sm) => (
                <div
                  key={sm.id}
                  className="rounded-2xl p-4 bg-[var(--vibe-card-bg)] border border-[var(--vibe-border)] flex items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold" style={{ color: 'var(--vibe-accent)' }}>
                      {sm.senderName}
                    </p>
                    {sm.mediaURL && sm.type === 'image' && (
                      <ResolvedMediaTile
                        src={sm.mediaURL}
                        alt="Starred attachment"
                        className="max-h-44 rounded-xl object-cover my-1.5"
                      />
                    )}
                    <p className="text-sm leading-relaxed break-words">
                      {sm.text || `[${sm.type}]`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChat(sm.conversationId)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                    >
                      Open Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => void unstarMessage(profile.uid, sm.id)}
                      className="p-2 rounded-xl text-[var(--vibe-text-muted)] hover:text-rose-500 cursor-pointer"
                      title="Remove star"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : filteredMemories.length === 0 ? (
        <div className="rounded-3xl p-12 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] flex items-center justify-center mx-auto mb-3">
            {activeSpace ? <Users className="w-6 h-6" /> : <Sparkles className="w-6 h-6" />}
          </div>
          <h3 className="text-base font-bold font-display">
            {searchQuery || activeTag || mainFilter !== 'all'
              ? 'No memories match this filter'
              : activeSpace
                ? `Start filling “${activeSpace.name}”`
                : 'Your scrapbook is waiting'}
          </h3>
          <p className="mt-1.5 text-sm text-[var(--vibe-text-muted)] max-w-md mx-auto">
            {searchQuery || activeTag || mainFilter !== 'all'
              ? 'Try clearing your search or switching tabs to explore all moments.'
              : 'Save multi-photo stories, journal reflections, Polaroid keepsakes, or share a memory space with someone special.'}
          </p>
          {canAddToActiveSpace && (
            <button
              type="button"
              onClick={() =>
                setEditorState({
                  open: true,
                  editing: null,
                  defaultSpaceId: activeSpace?.id || '',
                  defaultAlbum: activeAlbum,
                })
              }
              className="mt-5 h-10 px-5 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--vibe-button-bg)',
                color: 'var(--vibe-button-text)',
              }}
            >
              Create First Memory
            </button>
          )}
        </div>
      ) : viewMode === 'timeline' ? (
        <div className="space-y-8">
          {timelineGroups.map((group) => (
            <section key={group.label} className="space-y-4">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-bold font-display tracking-tight">{group.label}</h2>
                <div className="h-px flex-1 bg-[var(--vibe-border)]" />
                <span className="text-xs text-[var(--vibe-text-muted)] tabular-nums">
                  {group.items.length}
                </span>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {group.items.map((mem) => (
                  <ScrapbookMemoryCard
                    key={mem.id}
                    memory={mem}
                    viewMode={viewMode}
                    profile={profile}
                    profilesCache={profilesCache}
                    spaceName={!activeSpace && mem.spaceId ? spaceNameMap[mem.spaceId] : undefined}
                    onOpen={() => setLightboxMemoryId(mem.id)}
                    onEdit={() => setEditorState({ open: true, editing: mem })}
                    onShare={() => setSharingMemoryId(mem.id)}
                    onToggleFavorite={() => void handleToggleFavorite(mem)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div
          className={`grid gap-5 ${
            viewMode === 'polaroid'
              ? 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
              : 'sm:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {filteredMemories.map((mem) => (
            <ScrapbookMemoryCard
              key={mem.id}
              memory={mem}
              viewMode={viewMode}
              profile={profile}
              profilesCache={profilesCache}
              spaceName={!activeSpace && mem.spaceId ? spaceNameMap[mem.spaceId] : undefined}
              onOpen={() => setLightboxMemoryId(mem.id)}
              onEdit={() => setEditorState({ open: true, editing: mem })}
              onShare={() => setSharingMemoryId(mem.id)}
              onToggleFavorite={() => void handleToggleFavorite(mem)}
            />
          ))}
        </div>
      )}

      {/* Modals */}
      {editorState.open && (
        <MemoryEditorModal
          profile={profile}
          friends={friendProfiles}
          spaces={memorySpaces}
          editingMemory={editorState.editing}
          defaultSpaceId={editorState.defaultSpaceId}
          defaultAlbumName={editorState.defaultAlbum}
          onClose={() => setEditorState({ open: false, editing: null })}
          onSaved={(msg) => notify(msg, 'love')}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {activeLightboxMemory && (
        <MemoryDetailLightbox
          memory={activeLightboxMemory}
          profile={profile}
          profilesCache={profilesCache}
          spaceName={
            activeLightboxMemory.spaceId ? spaceNameMap[activeLightboxMemory.spaceId] : undefined
          }
          onClose={() => setLightboxMemoryId(null)}
          onEdit={() => {
            const target = activeLightboxMemory;
            setLightboxMemoryId(null);
            setEditorState({ open: true, editing: target });
          }}
          onShare={() => {
            const targetId = activeLightboxMemory.id;
            setLightboxMemoryId(null);
            setSharingMemoryId(targetId);
          }}
          onDeleted={() => notify('Memory deleted')}
          onNotify={notify}
        />
      )}

      {activeSharingMemory && (
        <MemoryShareModal
          memory={activeSharingMemory}
          owner={profile}
          friends={friendProfiles}
          profilesCache={profilesCache}
          onClose={() => setSharingMemoryId(null)}
          onUpdated={(msg) => notify(msg, 'success')}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {spaceModalState.open && (
        <MemorySpaceModal
          profile={profile}
          friends={friendProfiles}
          editingSpace={spaceModalState.editing}
          onClose={() => setSpaceModalState({ open: false, editing: null })}
          onSaved={(msg, createdId) => {
            notify(msg, 'love');
            if (createdId) {
              setActiveSpaceId(createdId);
              setActiveAlbum('');
            }
          }}
          onDeleted={() => {
            setActiveSpaceId(null);
            setActiveAlbum('');
            notify('Space updated');
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}
    </div>
  );
};
