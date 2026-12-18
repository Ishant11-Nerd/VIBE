import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Heart,
  MapPin,
  MessageCircle,
  Send,
  Share2,
  Trash2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  trackFirestoreRead,
  trackListenerCreated,
  trackListenerRemoved,
} from '../../lib/firestoreDiagnostics';
import { formatConversationTime } from '../../lib/dateUtils';
import { useResolvedMediaUrl } from '../../lib/media';
import {
  addMemoryComment,
  deleteMemory,
  deleteMemoryComment,
  toggleMemoryReaction,
  updateMemory,
} from '../../lib/vibeService';
import { MemoryComment, MemoryItem, MemoryMediaItem, UserProfile } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface MemoryDetailLightboxProps {
  memory: MemoryItem;
  profile: UserProfile;
  profilesCache: Record<string, UserProfile>;
  spaceName?: string;
  onClose: () => void;
  onEdit: () => void;
  onShare: () => void;
  onDeleted: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error' | 'love') => void;
}

const REACTION_EMOJIS = ['❤️', '🥹', '🔥', '✨', '😍', '🎉'];

const LightboxSlide: React.FC<{
  item: MemoryMediaItem;
  zoomed: boolean;
  onToggleZoom: () => void;
}> = ({ item, zoomed, onToggleZoom }) => {
  const resolved = useResolvedMediaUrl(item.url);

  if (!resolved) {
    return <div className="w-full h-full min-h-[260px] skeleton-shimmer" />;
  }

  if (item.type === 'video') {
    return (
      <video
        src={resolved}
        controls
        playsInline
        className="max-h-[65vh] max-w-full rounded-xl object-contain"
      />
    );
  }

  return (
    <div
      className={`w-full h-full flex items-center justify-center overflow-auto ${
        zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
      }`}
      onClick={onToggleZoom}
    >
      <img
        src={resolved}
        alt={item.caption || 'Memory photo'}
        referrerPolicy="no-referrer"
        className={`transition-transform duration-200 select-none ${
          zoomed ? 'scale-175 origin-center' : 'max-h-[65vh] max-w-full object-contain rounded-xl'
        }`}
      />
    </div>
  );
};

const ThumbStripItem: React.FC<{
  item: MemoryMediaItem;
  active: boolean;
  onClick: () => void;
}> = ({ item, active, onClick }) => {
  const resolved = useResolvedMediaUrl(item.url);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition cursor-pointer ${
        active ? 'border-[var(--vibe-accent)] scale-105' : 'border-transparent opacity-65 hover:opacity-100'
      }`}
    >
      {resolved ? (
        item.type === 'video' ? (
          <video src={resolved} muted playsInline className="w-full h-full object-cover" />
        ) : (
          <img
            src={resolved}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        )
      ) : (
        <div className="w-full h-full skeleton-shimmer" />
      )}
    </button>
  );
};

export const MemoryDetailLightbox: React.FC<MemoryDetailLightboxProps> = ({
  memory,
  profile,
  profilesCache,
  spaceName,
  onClose,
  onEdit,
  onShare,
  onDeleted,
  onNotify,
}) => {
  const mediaList = useMemo<MemoryMediaItem[]>(() => {
    if (memory.mediaItems && memory.mediaItems.length > 0) return memory.mediaItems;
    if (memory.mediaURL) {
      return [{ id: 'legacy', url: memory.mediaURL, type: 'image', caption: '' }];
    }
    return [];
  }, [memory]);

  const [slideIdx, setSlideIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [comments, setComments] = useState<MemoryComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const safeIdx = Math.min(slideIdx, Math.max(0, mediaList.length - 1));
  const activeSlide = mediaList[safeIdx] || null;

  const isOwner = memory.ownerId === profile.uid;
  const canEdit = isOwner || (memory.editorIds || []).includes(profile.uid);
  const authorDisplay =
    memory.authorName ||
    (isOwner ? profile.displayName : profilesCache[memory.ownerId]?.displayName) ||
    'VIBE Member';

  useEffect(() => {
    const path = `memories/${memory.id}/comments`;
    const listenerId = trackListenerCreated('memory_comments', path);
    const q = query(
      collection(db, 'memories', memory.id, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        trackFirestoreRead('memory_comments', snap.size, path);
        setComments(
          [...snap.docs]
            .reverse()
            .map((d) => ({ id: d.id, ...(d.data() as Omit<MemoryComment, 'id'>) }))
        );
      },
      () => {
        setComments([]);
      }
    );
    return () => {
      trackListenerRemoved(listenerId);
      unsub();
    };
  }, [memory.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && mediaList.length > 1) {
        setZoomed(false);
        setSlideIdx((i) => (i - 1 + mediaList.length) % mediaList.length);
      }
      if (e.key === 'ArrowRight' && mediaList.length > 1) {
        setZoomed(false);
        setSlideIdx((i) => (i + 1) % mediaList.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mediaList.length, onClose]);

  const goPrev = () => {
    setZoomed(false);
    setSlideIdx((i) => (i - 1 + mediaList.length) % mediaList.length);
  };

  const goNext = () => {
    setZoomed(false);
    setSlideIdx((i) => (i + 1) % mediaList.length);
  };

  const handleToggleFavorite = async () => {
    if (!canEdit) return;
    try {
      await updateMemory(memory.id, { isFavorite: !memory.isFavorite });
    } catch {
      onNotify('Could not update favourite.', 'error');
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      await addMemoryComment({
        memoryId: memory.id,
        author: profile,
        text: commentText.trim(),
      });
      setCommentText('');
    } catch {
      onNotify('Could not post comment.', 'error');
    } finally {
      setSendingComment(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteMemory(memory.id);
      onDeleted();
      onClose();
    } catch {
      onNotify('Could not delete memory.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-5xl max-h-[94vh] rounded-3xl bg-[var(--vibe-dialog-bg)] text-[var(--vibe-text)] border border-[var(--vibe-border)] shadow-2xl overflow-hidden flex flex-col lg:grid lg:grid-cols-12">
        {/* Left / Top Media Stage */}
        {mediaList.length > 0 && (
          <div
            className="lg:col-span-7 bg-black/95 relative flex flex-col justify-between min-h-[280px] sm:min-h-[380px] lg:min-h-[540px]"
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null || mediaList.length <= 1) return;
              const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(delta) > 45) {
                if (delta < 0) goNext();
                else goPrev();
              }
            }}
          >
            {/* Media top bar */}
            <div className="p-3 flex items-center justify-between text-white/90 text-xs z-10">
              <span className="tabular-nums font-medium">
                {mediaList.length > 1 ? `${safeIdx + 1} / ${mediaList.length}` : '1 photo'}
              </span>
              <div className="flex items-center gap-1.5">
                {activeSlide?.type === 'image' && (
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                    title={zoomed ? 'Zoom out' : 'Zoom in'}
                  >
                    {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="lg:hidden w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                  aria-label="Close viewer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active Slide */}
            <div className="flex-1 flex items-center justify-center px-3 relative overflow-hidden">
              {activeSlide && (
                <LightboxSlide
                  item={activeSlide}
                  zoomed={zoomed}
                  onToggleZoom={() => setZoomed((z) => !z)}
                />
              )}

              {mediaList.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Next slide"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {/* Caption & Filmstrip */}
            <div className="p-3 space-y-2.5 bg-gradient-to-t from-black/85 to-transparent">
              {activeSlide?.caption && (
                <p className="text-xs text-white/90 text-center leading-relaxed">
                  {activeSlide.caption}
                </p>
              )}
              {mediaList.length > 1 && (
                <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
                  {mediaList.map((item, idx) => (
                    <ThumbStripItem
                      key={item.id}
                      item={item}
                      active={idx === safeIdx}
                      onClick={() => {
                        setZoomed(false);
                        setSlideIdx(idx);
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right / Details & Discussion Panel */}
        <div
          className={`${
            mediaList.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
          } flex flex-col max-h-[52vh] lg:max-h-[94vh] overflow-hidden`}
        >
          {/* Header Actions */}
          <div className="px-5 py-3.5 border-b border-[var(--vibe-border)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {canEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
              )}
              {isOwner && (
                <button
                  type="button"
                  onClick={onShare}
                  className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void handleToggleFavorite()}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                    memory.isFavorite
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                      : 'border-[var(--vibe-border)] text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
                  }`}
                  title="Toggle favourite"
                >
                  <Heart className={`w-4 h-4 ${memory.isFavorite ? 'fill-rose-500' : ''}`} />
                </button>
              )}
              {isOwner && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-9 h-9 rounded-xl border border-[var(--vibe-border)] text-[var(--vibe-text-muted)] hover:text-rose-500 hover:border-rose-500/40 flex items-center justify-center cursor-pointer"
                  title="Delete memory"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Delete Confirmation Bar */}
          {confirmDelete && (
            <div className="px-5 py-3 bg-rose-500/10 border-b border-rose-500/25 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                Permanently delete this memory?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--vibe-border)] text-xs font-semibold cursor-pointer"
                >
                  Keep
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={deleting}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          )}

          {/* Story, Metadata, Reactions & Comments */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            <div>
              <p className="text-xs text-[var(--vibe-text-muted)]">
                Added by <span className="font-semibold text-[var(--vibe-text)]">{authorDisplay}</span>
                {spaceName ? ` · ${spaceName}` : ''}
                {memory.albumName ? ` · ${memory.albumName}` : ''}
              </p>
              <h2 className="mt-1.5 text-xl font-bold font-display leading-snug">
                {memory.title}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--vibe-text-muted)]">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="w-3.5 h-3.5" />
                  {memory.date}
                </span>
                {memory.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {memory.location}
                  </span>
                )}
                {memory.sharedWith.length > 1 && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    Shared with {memory.sharedWith.length - 1}
                  </span>
                )}
              </div>
            </div>

            {memory.note && (
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{memory.note}</p>
            )}

            {(memory.people?.length || 0) > 0 && (
              <p className="text-xs text-[var(--vibe-text-muted)]">
                <span className="font-semibold text-[var(--vibe-text)]">With:</span>{' '}
                {memory.people!.join(', ')}
              </p>
            )}

            {(memory.tags?.length || 0) > 0 && (
              <p className="text-xs text-[var(--vibe-accent)] font-medium">
                {memory.tags!.map((t) => `#${t}`).join('  ')}
              </p>
            )}

            {/* Reactions */}
            <div className="pt-3 border-t border-[var(--vibe-border)] space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {REACTION_EMOJIS.map((emoji) => {
                  const users = memory.reactions?.[emoji] || [];
                  const reacted = users.includes(profile.uid);
                  return (
                    <button
                      type="button"
                      key={emoji}
                      onClick={() => void toggleMemoryReaction(memory, emoji, profile.uid)}
                      className={`h-8 px-2.5 rounded-xl border text-xs flex items-center gap-1 transition cursor-pointer ${
                        reacted
                          ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)] font-bold'
                          : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
                      }`}
                    >
                      <span>{emoji}</span>
                      {users.length > 0 && <span className="tabular-nums">{users.length}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Comments */}
            <div className="pt-3 border-t border-[var(--vibe-border)] space-y-3">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-[var(--vibe-accent)]" />
                Comments ({comments.length})
              </h4>

              {comments.length === 0 ? (
                <p className="text-xs text-[var(--vibe-text-muted)]">
                  Leave a note or reflection on this memory.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {comments.map((c) => {
                    const canDeleteComment = c.authorId === profile.uid || isOwner;
                    return (
                      <div key={c.id} className="flex items-start gap-2.5 group">
                        <Avatar src={c.authorPhotoURL} name={c.authorName} size="sm" />
                        <div className="flex-1 min-w-0 rounded-2xl px-3 py-2 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">{c.authorName}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] text-[var(--vibe-text-muted)]">
                                {formatConversationTime(c.createdAt)}
                              </span>
                              {canDeleteComment && (
                                <button
                                  type="button"
                                  onClick={() => void deleteMemoryComment(memory.id, c.id)}
                                  className="text-[var(--vibe-text-muted)] hover:text-rose-500 cursor-pointer"
                                  title="Delete comment"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed break-words">{c.text}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Comment Composer */}
          <form
            onSubmit={handleSendComment}
            className="p-3.5 border-t border-[var(--vibe-border)] flex items-center gap-2 shrink-0 bg-[var(--vibe-surface)]"
          >
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment..."
              maxLength={500}
              className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
            />
            <button
              type="submit"
              disabled={!commentText.trim() || sendingComment}
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
              style={{ backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }}
              aria-label="Send comment"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
