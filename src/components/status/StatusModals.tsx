import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  Plus,
  Star,
  Trash2,
  Type,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { formatLastSeen, formatMessageTime } from '../../lib/dateUtils';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  trackFirestoreRead,
  trackListenerCreated,
  trackListenerRemoved,
} from '../../lib/firestoreDiagnostics';
import {
  compressImage,
  isVideoFile,
  uploadMediaToStorage,
  useResolvedMediaUrl,
} from '../../lib/media';
import {
  getStatusTimestampMs,
  GroupedAuthorStatuses,
  isStatusActive,
} from '../../lib/statusUtils';
import {
  createDailyStatus,
  deleteDailyStatus,
  markStatusViewed,
  unstarMessage,
} from '../../lib/vibeService';
import { DailyStatus, StatusViewRecord } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

const STATUS_COLORS = ['#2563eb', '#e11d48', '#7c3aed', '#0891b2', '#15803d', '#18181b'];
const MAX_BATCH_SLIDES = 10;
const PHOTO_TEXT_DURATION_MS = 6000;

interface StatusDraftSlide {
  id: string;
  type: 'text' | 'image' | 'video';
  text: string;
  bgColor: string;
  mediaURL: string;
  uploading: boolean;
  uploadPct: number;
}

function makeEmptySlide(colorIndex = 0): StatusDraftSlide {
  return {
    id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'text',
    text: '',
    bgColor: STATUS_COLORS[colorIndex % STATUS_COLORS.length],
    mediaURL: '',
    uploading: false,
    uploadPct: 0,
  };
}

const SlideMediaPreview: React.FC<{ mediaURL: string; type: 'image' | 'video' | 'text' }> = ({
  mediaURL,
  type,
}) => {
  const resolved = useResolvedMediaUrl(mediaURL);
  if (!mediaURL || type === 'text') return null;
  if (!resolved) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black/40">
        <Loader2 className="w-6 h-6 text-white animate-spin" />
      </div>
    );
  }
  if (type === 'video') {
    return (
      <video
        src={resolved}
        controls
        playsInline
        muted
        className="w-full h-full object-contain bg-black"
      />
    );
  }
  return (
    <img
      src={resolved}
      alt="Status slide preview"
      referrerPolicy="no-referrer"
      className="w-full h-full object-contain bg-[#060913]"
    />
  );
};

const SlideThumbnail: React.FC<{
  slide: StatusDraftSlide;
  index: number;
  active: boolean;
  onSelect: () => void;
  onRemove?: () => void;
}> = ({ slide, index, active, onSelect, onRemove }) => {
  const resolved = useResolvedMediaUrl(slide.mediaURL);
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={onSelect}
        className={`w-12 h-14 rounded-xl overflow-hidden border-2 flex items-center justify-center text-[11px] font-bold text-white cursor-pointer transition ${
          active
            ? 'border-[var(--vibe-accent)] scale-105'
            : 'border-[var(--vibe-border)] opacity-75 hover:opacity-100'
        }`}
        style={{ backgroundColor: slide.bgColor }}
        aria-label={`Select update slide ${index + 1}`}
      >
        {slide.uploading ? (
          <Loader2 className="w-4 h-4 animate-spin text-white" />
        ) : slide.type === 'image' && resolved ? (
          <img src={resolved} alt="" className="w-full h-full object-cover" />
        ) : slide.type === 'video' ? (
          <span>VID</span>
        ) : (
          <span className="px-1 truncate">{slide.text.trim() ? slide.text.trim().slice(0, 6) : `T${index + 1}`}</span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
          aria-label={`Remove slide ${index + 1}`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};

export const StatusCreatorModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { profile, friends, notify } = useVibe();
  const [slides, setSlides] = useState<StatusDraftSlide[]>(() => [makeEmptySlide(0)]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [privacy, setPrivacy] = useState<'friends' | 'everyone' | 'only_me'>('friends');
  const [posting, setPosting] = useState(false);

  const safeIdx = Math.min(activeSlideIdx, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeIdx] || slides[0];
  const anyUploading = slides.some((s) => s.uploading);
  const readySlides = slides.filter((s) => !s.uploading && (s.text.trim() || s.mediaURL));

  const updateSlide = useCallback((slideId: string, patch: Partial<StatusDraftSlide>) => {
    setSlides((prev) => prev.map((s) => (s.id === slideId ? { ...s, ...patch } : s)));
  }, []);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0 || !profile) return;

    const currentEmpty =
      slides.length === 1 &&
      slides[0].type === 'text' &&
      !slides[0].text.trim() &&
      !slides[0].mediaURL;

    const availableSlots = currentEmpty ? MAX_BATCH_SLIDES : MAX_BATCH_SLIDES - slides.length;
    if (availableSlots <= 0) {
      notify(`You can queue up to ${MAX_BATCH_SLIDES} updates at once.`, 'info');
      return;
    }

    const pickedFiles = fileList.slice(0, availableSlots);
    if (fileList.length > availableSlots) {
      notify(`Added first ${availableSlots} items (max ${MAX_BATCH_SLIDES} per batch).`, 'info');
    }

    const newDrafts: StatusDraftSlide[] = pickedFiles.map((file, i) => ({
      id: `slide_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      type: isVideoFile(file) ? 'video' : 'image',
      text: '',
      bgColor: '#060913',
      mediaURL: '',
      uploading: true,
      uploadPct: 5,
    }));

    setSlides((prev) => (currentEmpty ? newDrafts : [...prev, ...newDrafts]));
    setActiveSlideIdx(currentEmpty ? 0 : slides.length);

    for (let i = 0; i < pickedFiles.length; i++) {
      const file = pickedFiles[i];
      const draft = newDrafts[i];
      try {
        const isVideo = isVideoFile(file);
        const blob = isVideo ? file : await compressImage(file, 1440, 0.85);
        const contentType = isVideo
          ? file.type || 'video/mp4'
          : file.type === 'image/gif'
            ? 'image/gif'
            : 'image/jpeg';
        const safeName =
          file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || (isVideo ? 'clip.mp4' : 'photo.jpg');
        const url = await uploadMediaToStorage(
          blob,
          `statuses/${profile.uid}/${Date.now()}_${i}_${safeName}`,
          contentType,
          (pct) => updateSlide(draft.id, { uploadPct: pct })
        );
        updateSlide(draft.id, {
          mediaURL: url,
          type: isVideo ? 'video' : 'image',
          uploading: false,
          uploadPct: 100,
        });
      } catch (err) {
        const msg =
          err instanceof Error && err.message ? err.message : 'Media upload failed for one item.';
        notify(msg, 'error');
        updateSlide(draft.id, { uploading: false, uploadPct: 0, type: 'text' });
      }
    }
  };

  const handleAddTextSlide = () => {
    if (slides.length >= MAX_BATCH_SLIDES) {
      notify(`You can queue up to ${MAX_BATCH_SLIDES} updates at once.`, 'info');
      return;
    }
    const nextSlide = makeEmptySlide(slides.length);
    setSlides((prev) => [...prev, nextSlide]);
    setActiveSlideIdx(slides.length);
  };

  const handleRemoveSlide = (slideId: string) => {
    setSlides((prev) => {
      if (prev.length <= 1) {
        return [makeEmptySlide(0)];
      }
      const next = prev.filter((s) => s.id !== slideId);
      setActiveSlideIdx((idx) => Math.min(idx, next.length - 1));
      return next;
    });
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || readySlides.length === 0 || anyUploading) return;
    setPosting(true);
    try {
      const friendUids = friends.map((f) => (f.userA === profile.uid ? f.userB : f.userA));
      for (let i = 0; i < readySlides.length; i++) {
        const slide = readySlides[i];
        await createDailyStatus({
          author: profile,
          type: slide.mediaURL ? slide.type : 'text',
          text: slide.text.trim(),
          bgColor: slide.bgColor,
          mediaURL: slide.mediaURL,
          privacy,
          friendUids,
        });
      }
      notify(
        readySlides.length > 1
          ? `Published ${readySlides.length} updates (visible for 24h)`
          : 'Daily update published (visible for 24h)',
        'success'
      );
      onClose();
    } catch {
      notify('Could not publish update. Please try again.', 'error');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[92vh] rounded-3xl overflow-hidden bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-2xl flex flex-col">
        <div className="px-4 py-3.5 flex items-center justify-between border-b border-[var(--vibe-border)] shrink-0">
          <div>
            <h3 className="text-base font-bold font-display">Share Daily Updates</h3>
            <p className="text-[11px] text-[var(--vibe-text-muted)]">
              Add multiple photos, videos, or text updates · Lasts 24h
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
            aria-label="Close status creator"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handlePublish} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          {/* Active Slide Preview (uncropped object-contain for media) */}
          <div
            className="h-64 rounded-2xl relative overflow-hidden flex items-center justify-center border border-[var(--vibe-border)]"
            style={{
              backgroundColor: currentSlide.mediaURL ? '#060913' : currentSlide.bgColor,
            }}
          >
            <SlideMediaPreview mediaURL={currentSlide.mediaURL} type={currentSlide.type} />

            {currentSlide.mediaURL && !currentSlide.uploading && (
              <button
                type="button"
                onClick={() =>
                  updateSlide(currentSlide.id, { mediaURL: '', type: 'text', bgColor: STATUS_COLORS[0] })
                }
                title="Remove photo or video"
                className="absolute top-2.5 right-2.5 z-20 px-2.5 py-1.5 rounded-xl bg-black/65 hover:bg-black/85 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                Remove media
              </button>
            )}

            {currentSlide.uploading && (
              <div className="absolute inset-0 z-20 bg-black/65 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-white">
                <Loader2 className="w-6 h-6 animate-spin" />
                <span className="text-xs font-semibold tabular-nums">
                  Preparing media... {currentSlide.uploadPct > 0 ? `${currentSlide.uploadPct}%` : ''}
                </span>
              </div>
            )}

            <div
              className={`relative z-10 w-full px-4 ${
                currentSlide.mediaURL ? 'self-end pb-3' : 'my-auto'
              }`}
            >
              <textarea
                value={currentSlide.text}
                onChange={(e) => updateSlide(currentSlide.id, { text: e.target.value })}
                placeholder={
                  currentSlide.mediaURL
                    ? 'Add a caption for this slide (optional)...'
                    : 'Share a quick update (24h)...'
                }
                maxLength={280}
                rows={currentSlide.mediaURL ? 2 : 3}
                spellCheck
                autoCorrect="on"
                autoCapitalize="sentences"
                className="w-full bg-black/45 backdrop-blur-xs rounded-xl p-2.5 text-center text-white placeholder:text-white/75 text-sm sm:text-base font-semibold focus:outline-none resize-none"
              />
            </div>
          </div>

          {/* Multi-Slide Queue Strip */}
          {slides.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              {slides.map((sl, idx) => (
                <SlideThumbnail
                  key={sl.id}
                  slide={sl}
                  index={idx}
                  active={idx === safeIdx}
                  onSelect={() => setActiveSlideIdx(idx)}
                  onRemove={slides.length > 1 ? () => handleRemoveSlide(sl.id) : undefined}
                />
              ))}
              {slides.length < MAX_BATCH_SLIDES && (
                <button
                  type="button"
                  onClick={handleAddTextSlide}
                  className="w-12 h-14 rounded-xl border border-dashed border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-[var(--vibe-text-muted)] shrink-0 cursor-pointer"
                  title="Add text update slide"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Text</span>
                </button>
              )}
            </div>
          )}

          {/* Background Colors & Multi-File Picker */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {STATUS_COLORS.map((hex) => (
                <button
                  type="button"
                  key={hex}
                  onClick={() => updateSlide(currentSlide.id, { bgColor: hex })}
                  className={`w-7 h-7 rounded-full cursor-pointer transition ${
                    currentSlide.bgColor === hex
                      ? 'ring-2 ring-offset-2 ring-[var(--vibe-accent)]'
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Color ${hex}`}
                />
              ))}
            </div>
            <label className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Add Photos / Videos</span>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={handleFilesSelected}
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--vibe-text-muted)]">Visible to:</span>
            <select
              value={privacy}
              onChange={(e) => setPrivacy(e.target.value as 'friends' | 'everyone' | 'only_me')}
              className="h-10 px-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] font-semibold"
            >
              <option value="friends">Friends only</option>
              <option value="everyone">Everyone in circle</option>
              <option value="only_me">Only me</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={posting || anyUploading || readySlides.length === 0}
            className="w-full h-12 rounded-2xl text-sm font-bold cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            {posting
              ? 'Publishing...'
              : anyUploading
                ? 'Waiting for media...'
                : readySlides.length > 1
                  ? `Publish ${readySlides.length} Updates (24h)`
                  : 'Publish for 24 Hours'}
          </button>
        </form>
      </div>
    </div>
  );
};

export const StatusViewerModal: React.FC<{
  group: GroupedAuthorStatuses;
  onClose: () => void;
}> = ({ group, onClose }) => {
  const {
    profile,
    statuses,
    profilesCache,
    missingProfileUids,
    ensureProfilesLoaded,
    markLocalStatusSeen,
    notify,
  } = useVibe();

  // Keep author's active statuses synced live in chronological order (oldest -> newest)
  const authorStatuses = useMemo(() => {
    const live = statuses
      .filter((s) => s.authorId === group.authorId && isStatusActive(s))
      .sort((a, b) => {
        const diff = getStatusTimestampMs(a.createdAt) - getStatusTimestampMs(b.createdAt);
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    return live.length > 0 ? live : group.statuses;
  }, [statuses, group.authorId, group.statuses]);

  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.min(Math.max(0, group.initialIndex), Math.max(0, authorStatuses.length - 1))
  );

  // Clamp index if statuses are deleted while viewing
  useEffect(() => {
    setActiveIndex((idx) => Math.min(idx, Math.max(0, authorStatuses.length - 1)));
  }, [authorStatuses.length]);

  const liveStatus = authorStatuses[activeIndex] || authorStatuses[0];
  const isOwner = Boolean(profile && liveStatus && profile.uid === liveStatus.authorId);
  const resolvedMediaURL = useResolvedMediaUrl(liveStatus?.mediaURL || '');

  const [viewerRecords, setViewerRecords] = useState<StatusViewRecord[]>([]);
  const [showViewersSheet, setShowViewersSheet] = useState(false);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isHoldingPause, setIsHoldingPause] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [progressRatio, setProgressRatio] = useState(0);

  const recordedStatusIdsRef = useRef<Set<string>>(new Set());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const elapsedMsRef = useRef(0);

  const goNext = useCallback(() => {
    setProgressRatio(0);
    elapsedMsRef.current = 0;
    setShowViewersSheet(false);
    if (activeIndex < authorStatuses.length - 1) {
      setActiveIndex((prev) => prev + 1);
    } else {
      onClose();
    }
  }, [activeIndex, authorStatuses.length, onClose]);

  const goPrev = useCallback(() => {
    setProgressRatio(0);
    elapsedMsRef.current = 0;
    setShowViewersSheet(false);
    if (activeIndex > 0) {
      setActiveIndex((prev) => prev - 1);
    } else {
      // Restart first slide cleanly
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
      }
    }
  }, [activeIndex]);

  // Reset per-slide timers when active status changes
  useEffect(() => {
    setProgressRatio(0);
    elapsedMsRef.current = 0;
  }, [liveStatus?.id]);

  // Keyboard shortcuts (Left / Right / Escape / Space)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showViewersSheet) {
          setShowViewersSheet(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, onClose, showViewersSheet]);

  // Auto-advance timer for text and image updates
  const mediaReady = !liveStatus?.mediaURL || Boolean(resolvedMediaURL);
  const effectivePaused = isPaused || isHoldingPause || showViewersSheet || !mediaReady;

  useEffect(() => {
    if (!liveStatus || liveStatus.type === 'video' || effectivePaused) return;
    let rafId = 0;
    let lastTick = performance.now();

    const step = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTick));
      lastTick = now;
      elapsedMsRef.current += dt;
      const ratio = Math.min(1, elapsedMsRef.current / PHOTO_TEXT_DURATION_MS);
      setProgressRatio(ratio);
      if (ratio >= 1) {
        goNext();
        return;
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveStatus?.id, liveStatus?.type, effectivePaused, goNext]);

  // Sync video play/pause with effectivePaused
  useEffect(() => {
    if (liveStatus?.type !== 'video' || !videoRef.current) return;
    if (effectivePaused) {
      videoRef.current.pause();
    } else {
      void videoRef.current.play().catch(() => {
        // Autoplay fallback if browser blocks unmuted playback
        if (videoRef.current) {
          videoRef.current.muted = true;
          setIsMuted(true);
          void videoRef.current.play().catch(() => {});
        }
      });
    }
  }, [effectivePaused, liveStatus?.id, liveStatus?.type, resolvedMediaURL]);

  // Record a unique non-owner view atomically and mark seen locally
  useEffect(() => {
    if (!profile || !liveStatus) return;
    markLocalStatusSeen(liveStatus.id);
    if (profile.uid === liveStatus.authorId) return;
    if (recordedStatusIdsRef.current.has(liveStatus.id)) return;
    recordedStatusIdsRef.current.add(liveStatus.id);
    void markStatusViewed(liveStatus.id, liveStatus.authorId, profile);
  }, [liveStatus?.id, liveStatus?.authorId, profile, markLocalStatusSeen]);

  // Real-time viewer list subscription ONLY for the status owner
  useEffect(() => {
    if (!isOwner || !liveStatus) {
      setViewerRecords([]);
      return;
    }
    setLoadingViewers(true);
    const path = `statuses/${liveStatus.id}/views`;
    const listenerId = trackListenerCreated('status_views', path);
    const q = query(
      collection(db, 'statuses', liveStatus.id, 'views'),
      orderBy('viewedAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        trackFirestoreRead('status_views', snap.size, path);
        const list = snap.docs
          .map((d) => d.data() as StatusViewRecord)
          .filter((v) => v.viewerId && v.viewerId !== liveStatus.authorId);
        setViewerRecords(list);
        setLoadingViewers(false);
      },
      (err) => {
        setLoadingViewers(false);
        handleFirestoreError(err, OperationType.LIST, path, false);
      }
    );
    return () => {
      trackListenerRemoved(listenerId);
      unsub();
    };
  }, [isOwner, liveStatus?.id, liveStatus?.authorId]);

  const uniqueNonOwnerIds = useMemo(
    () =>
      Array.from(
        new Set(
          (liveStatus?.viewedBy || []).filter(
            (id) => Boolean(id) && id !== liveStatus?.authorId
          )
        )
      ),
    [liveStatus?.viewedBy, liveStatus?.authorId]
  );

  useEffect(() => {
    if (!isOwner) return;
    const recordIds = new Set(viewerRecords.map((v) => v.viewerId));
    const missing = uniqueNonOwnerIds.filter(
      (uid) => !recordIds.has(uid) && !profilesCache[uid] && !missingProfileUids[uid]
    );
    if (missing.length === 0) return;
    void ensureProfilesLoaded(missing);
  }, [isOwner, uniqueNonOwnerIds, viewerRecords, profilesCache, missingProfileUids, ensureProfilesLoaded]);

  const combinedViewers = useMemo<StatusViewRecord[]>(() => {
    if (!isOwner || !liveStatus) return [];
    const byUid = new Map<string, StatusViewRecord>();
    for (const rec of viewerRecords) {
      if (rec.viewerId === liveStatus.authorId) continue;
      const liveProf = profilesCache[rec.viewerId];
      byUid.set(rec.viewerId, {
        ...rec,
        displayName: liveProf?.displayName || rec.displayName,
        username: liveProf?.username || rec.username,
        photoURL: liveProf ? liveProf.photoURL : rec.photoURL,
      });
    }
    for (const uid of uniqueNonOwnerIds) {
      if (byUid.has(uid) || uid === liveStatus.authorId) continue;
      const prof = profilesCache[uid];
      byUid.set(uid, {
        viewerId: uid,
        displayName: prof?.displayName || 'VIBE Friend',
        username: prof?.username || 'friend',
        photoURL: prof?.photoURL || '',
        viewedAt: null,
      });
    }
    return Array.from(byUid.values());
  }, [isOwner, viewerRecords, uniqueNonOwnerIds, profilesCache, liveStatus]);

  if (!liveStatus) return null;

  const ownerViewCount = isOwner ? combinedViewers.length : 0;
  const isTextOnly = liveStatus.type === 'text' || !liveStatus.mediaURL;
  const authorProfile = profilesCache[liveStatus.authorId];
  const authorDisplayName = authorProfile?.displayName || liveStatus.authorName;
  const authorAvatar =
    authorProfile !== undefined ? authorProfile.photoURL : liveStatus.authorPhotoURL;

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (showViewersSheet) return;
    pointerDownRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      setIsHoldingPause(true);
    }, 180);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const wasHolding = isHoldingPause;
    setIsHoldingPause(false);

    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!start || wasHolding || showViewersSheet) return;

    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    const dt = Date.now() - start.time;
    if (dt < 260 && dx < 12 && dy < 12) {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX < 0.32) {
        goPrev();
      } else {
        goNext();
      }
    }
  };

  const handleStagePointerCancel = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pointerDownRef.current = null;
    setIsHoldingPause(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between pt-safe pb-safe select-none overflow-hidden"
      style={{
        backgroundColor: isTextOnly ? liveStatus.bgColor || '#1e293b' : '#05070d',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${authorDisplayName} daily status viewer`}
    >
      {/* Subtle protective backdrop gradient for text updates */}
      {isTextOnly && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.32) 100%)',
          }}
        />
      )}

      {/* Top Overlay: Segmented Progress Bars + Header Controls */}
      <div className="relative z-20 px-3 sm:px-6 pt-3 pb-4 bg-gradient-to-b from-black/75 via-black/35 to-transparent text-white shrink-0">
        {/* Progress Indicators */}
        <div className="max-w-3xl mx-auto flex items-center gap-1.5 mb-3">
          {authorStatuses.map((st, idx) => {
            const widthPct =
              idx < activeIndex ? 100 : idx === activeIndex ? Math.round(progressRatio * 1000) / 10 : 0;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setActiveIndex(idx);
                  elapsedMsRef.current = 0;
                  setProgressRatio(0);
                }}
                className="flex-1 py-2 -my-1.5 cursor-pointer group"
                aria-label={`View update ${idx + 1} of ${authorStatuses.length}`}
              >
                <div className="h-1 rounded-full bg-white/30 overflow-hidden group-hover:h-1.5 transition-all">
                  <div
                    className="h-full rounded-full bg-white transition-[width] duration-75"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Author Row + Controls */}
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Avatar src={authorAvatar} name={authorDisplayName} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold leading-tight truncate">{authorDisplayName}</p>
                {authorStatuses.length > 1 && (
                  <span className="text-[11px] font-semibold text-white/75 tabular-nums shrink-0">
                    {activeIndex + 1} / {authorStatuses.length}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-white/75 truncate">
                @{liveStatus.authorUsername} · {formatLastSeen(liveStatus.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className="min-w-[44px] min-h-[44px] rounded-full bg-black/35 hover:bg-black/60 flex items-center justify-center cursor-pointer"
              title={isPaused ? 'Resume' : 'Pause'}
              aria-label={isPaused ? 'Resume status' : 'Pause status'}
            >
              {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            {liveStatus.type === 'video' && liveStatus.mediaURL && (
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-black/35 hover:bg-black/60 flex items-center justify-center cursor-pointer"
                title={isMuted ? 'Unmute video' : 'Mute video'}
                aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}

            {isOwner && (
              <button
                type="button"
                onClick={async () => {
                  const targetId = liveStatus.id;
                  const remainingCount = authorStatuses.length - 1;
                  await deleteDailyStatus(targetId);
                  notify('Status deleted');
                  if (remainingCount <= 0) {
                    onClose();
                  } else if (activeIndex >= remainingCount) {
                    setActiveIndex(Math.max(0, remainingCount - 1));
                  }
                }}
                className="min-w-[44px] min-h-[44px] rounded-full bg-black/35 hover:bg-rose-600/85 flex items-center justify-center cursor-pointer"
                title="Delete status"
                aria-label="Delete status"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] rounded-full bg-black/35 hover:bg-black/60 flex items-center justify-center cursor-pointer"
              aria-label="Close status viewer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Immersive Stage — NEVER crops media or text */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerCancel}
        className="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden px-2 sm:px-14"
      >
        {/* Loading spinner while media blob resolves */}
        {liveStatus.mediaURL && !resolvedMediaURL && (
          <div className="flex flex-col items-center justify-center gap-2 text-white">
            <Loader2 className="w-8 h-8 animate-spin" />
            <span className="text-xs text-white/75">Loading update...</span>
          </div>
        )}

        {/* Fullscreen uncropped image */}
        {resolvedMediaURL && liveStatus.type === 'image' && (
          <img
            src={resolvedMediaURL}
            alt={liveStatus.text ? liveStatus.text : `Update by ${authorDisplayName}`}
            referrerPolicy="no-referrer"
            draggable={false}
            className="max-w-full max-h-full w-auto h-auto object-contain select-none"
          />
        )}

        {/* Fullscreen uncropped video */}
        {resolvedMediaURL && liveStatus.type === 'video' && (
          <video
            key={liveStatus.id}
            ref={videoRef}
            src={resolvedMediaURL}
            autoPlay
            playsInline
            muted={isMuted}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
                setProgressRatio(Math.min(1, el.currentTime / el.duration));
              }
            }}
            onEnded={goNext}
            className="max-w-full max-h-full w-auto h-auto object-contain"
          />
        )}

        {/* Fullscreen scrollable text update (never cropped on any viewport) */}
        {isTextOnly && liveStatus.text && (
          <div className="w-full max-w-2xl max-h-full overflow-y-auto px-4 sm:px-8 py-6 flex items-center justify-center text-center">
            <p className="text-xl sm:text-3xl font-bold text-white drop-shadow-md leading-relaxed break-words whitespace-pre-wrap">
              {liveStatus.text}
            </p>
          </div>
        )}

        {/* Desktop Previous / Next Arrow Controls */}
        {activeIndex > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] rounded-full bg-black/45 hover:bg-black/70 text-white items-center justify-center backdrop-blur-xs cursor-pointer transition"
            aria-label="Previous update"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] rounded-full bg-black/45 hover:bg-black/70 text-white items-center justify-center backdrop-blur-xs cursor-pointer transition"
          aria-label={
            activeIndex < authorStatuses.length - 1 ? 'Next update' : 'Finish updates'
          }
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Bottom Caption (for Image/Video) + Owner View Count Footer */}
      <div className="relative z-20 px-4 sm:px-6 pt-6 pb-4 bg-gradient-to-t from-black/85 via-black/50 to-transparent text-white shrink-0">
        <div className="max-w-3xl mx-auto space-y-3">
          {!isTextOnly && liveStatus.text && (
            <p className="text-center text-sm sm:text-base font-medium text-white leading-relaxed break-words max-h-28 overflow-y-auto px-2">
              {liveStatus.text}
            </p>
          )}

          <div className="flex items-center justify-between text-xs text-white/90">
            {isOwner ? (
              <button
                type="button"
                onClick={() => setShowViewersSheet(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-xs font-semibold tabular-nums transition cursor-pointer"
                aria-label="Inspect viewers"
              >
                <Eye className="w-4 h-4" />
                <span>
                  {ownerViewCount} {ownerViewCount === 1 ? 'view' : 'views'}
                </span>
                <ChevronUp className="w-3.5 h-3.5 opacity-80" />
              </button>
            ) : (
              <span className="text-white/65 text-[11px]">
                Tap sides to navigate · Hold to pause
              </span>
            )}
            <span className="text-white/75 text-[11px]">Disappears after 24h</span>
          </div>
        </div>
      </div>

      {/* Owner-only Slide-up Viewer List Sheet */}
      {isOwner && showViewersSheet && (
        <div
          onClick={() => setShowViewersSheet(false)}
          className="fixed inset-0 z-30 flex flex-col justify-end items-center bg-black/60 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg text-[var(--vibe-text)] rounded-t-3xl max-h-[72%] flex flex-col border-t sm:border-x border-[var(--vibe-border)] shadow-2xl pb-safe"
            style={{ backgroundColor: 'var(--vibe-dialog-bg)' }}
          >
            <div className="px-4 py-3.5 border-b border-[var(--vibe-border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
                <h4 className="text-sm font-bold font-display">
                  Viewed by ({ownerViewCount})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowViewersSheet(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                aria-label="Close viewers list"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {loadingViewers && combinedViewers.length === 0 ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--vibe-text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading viewers...</span>
                </div>
              ) : combinedViewers.length === 0 ? (
                <div className="py-10 px-4 text-center">
                  <p className="text-sm font-semibold">No views yet</p>
                  <p className="text-xs text-[var(--vibe-text-muted)] mt-1">
                    When friends open your update, their name and view time will appear here. Your own views are never counted.
                  </p>
                </div>
              ) : (
                combinedViewers.map((viewer) => (
                  <div
                    key={viewer.viewerId}
                    className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]"
                  >
                    <Avatar src={viewer.photoURL} name={viewer.displayName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">{viewer.displayName}</p>
                      <p className="text-[11px] text-[var(--vibe-text-muted)] truncate">
                        @{viewer.username}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {viewer.viewedAt ? (
                        <>
                          <p className="text-[11px] font-semibold tabular-nums">
                            {formatMessageTime(viewer.viewedAt)}
                          </p>
                          <p className="text-[10px] text-[var(--vibe-text-muted)]">
                            {formatLastSeen(viewer.viewedAt)}
                          </p>
                        </>
                      ) : (
                        <p className="text-[11px] text-[var(--vibe-text-muted)]">Viewed</p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const StarredMessagesModal: React.FC<{
  onClose: () => void;
  onOpenChat: (convId: string) => void;
}> = ({ onClose, onOpenChat }) => {
  const { profile, starredMessages, ensureStarredLoaded } = useVibe();

  useEffect(() => {
    ensureStarredLoaded();
  }, [ensureStarredLoaded]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md max-h-[80vh] rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex flex-col shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-[var(--vibe-border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
            <h3 className="text-base font-bold font-display">Starred Messages</h3>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {starredMessages.length === 0 ? (
            <p className="text-sm text-[var(--vibe-text-muted)] text-center py-10">
              No starred messages yet. Tap any message in a chat to save it here.
            </p>
          ) : (
            starredMessages.map((sm) => (
              <div
                key={sm.id}
                className="p-3.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold" style={{ color: 'var(--vibe-accent)' }}>
                    {sm.senderName}
                  </p>
                  <p className="text-sm mt-0.5 break-words">{sm.text || `[${sm.type}]`}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => {
                      onOpenChat(sm.conversationId);
                      onClose();
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--vibe-border)] cursor-pointer"
                  >
                    Jump
                  </button>
                  <button
                    onClick={() => profile && unstarMessage(profile.uid, sm.id)}
                    className="p-1.5 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
