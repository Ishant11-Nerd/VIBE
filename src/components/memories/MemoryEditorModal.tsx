import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  Film,
  FolderHeart,
  Heart,
  Image as ImageIcon,
  MapPin,
  MessageSquareHeart,
  Plus,
  RefreshCw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { compressImage, isVideoFile, uploadMediaToStorage, useResolvedMediaUrl } from '../../lib/media';
import { createMemory, logSpaceActivity, updateMemory } from '../../lib/vibeService';
import {
  MemoryItem,
  MemoryLayoutStyle,
  MemoryMediaItem,
  MemorySpace,
  UserProfile,
  VIBE_LIMITS,
} from '../../types/vibe';

interface MemoryEditorModalProps {
  profile: UserProfile;
  friends: UserProfile[];
  spaces: MemorySpace[];
  editingMemory: MemoryItem | null;
  defaultSpaceId?: string;
  defaultAlbumName?: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

const LAYOUT_OPTIONS: { id: MemoryLayoutStyle; label: string; hint: string }[] = [
  { id: 'editorial', label: 'Editorial', hint: 'Wide cover & story' },
  { id: 'polaroid', label: 'Polaroid', hint: 'Classic framed print' },
  { id: 'collage', label: 'Collage', hint: 'Multi-photo mosaic' },
  { id: 'grid', label: 'Journal', hint: 'Compact clean card' },
];

export interface ScrapbookPaperStyle {
  id: string;
  label: string;
  swatch: string;
  bg: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  frameBg: string;
  isDark: boolean;
}

export const SCRAPBOOK_PAPER_STYLES: Record<string, ScrapbookPaperStyle> = {
  warm: {
    id: 'warm',
    label: 'Warm Linen',
    swatch: '#FDF4E3',
    bg: '#FDF4E3',
    text: '#2B1F14',
    muted: '#6E553E',
    border: '#EAD5B3',
    accent: '#9A4D10',
    frameBg: '#FFFBF3',
    isDark: false,
  },
  blush: {
    id: 'blush',
    label: 'Rose Petal',
    swatch: '#FFF0F5',
    bg: '#FFF0F5',
    text: '#381525',
    muted: '#7E455F',
    border: '#F2C9DA',
    accent: '#BE185D',
    frameBg: '#FFF9FB',
    isDark: false,
  },
  sage: {
    id: 'sage',
    label: 'Soft Sage',
    swatch: '#EDF6F0',
    bg: '#EDF6F0',
    text: '#16291D',
    muted: '#456650',
    border: '#CBE2D3',
    accent: '#166534',
    frameBg: '#F8FCF9',
    isDark: false,
  },
  cream: {
    id: 'cream',
    label: 'Vintage Paper',
    swatch: '#F8F3E6',
    bg: '#F8F3E6',
    text: '#292319',
    muted: '#695E4C',
    border: '#E2D6BE',
    accent: '#7C4A15',
    frameBg: '#FCF9F2',
    isDark: false,
  },
  midnight: {
    id: 'midnight',
    label: 'Deep Velvet',
    swatch: '#141928',
    bg: '#141928',
    text: '#F8FAFC',
    muted: '#A3B3CC',
    border: '#2B3654',
    accent: '#93C5FD',
    frameBg: '#1D253B',
    isDark: true,
  },
};

export const MEMORY_BG_STYLES: { id: string; label: string; swatch: string }[] = [
  { id: 'default', label: 'Theme Surface', swatch: 'var(--vibe-card-bg)' },
  ...Object.values(SCRAPBOOK_PAPER_STYLES).map((p) => ({
    id: p.id,
    label: p.label,
    swatch: p.swatch,
  })),
];

const ScrapbookStyleMiniPreview: React.FC<{
  title: string;
  date: string;
  location: string;
  note: string;
  layout: MemoryLayoutStyle;
  bgStyle: string;
  coverUrl: string;
  mediaCount: number;
}> = ({ title, date, location, note, layout, bgStyle, coverUrl, mediaCount }) => {
  const resolvedCover = useResolvedMediaUrl(coverUrl);
  const paper = bgStyle !== 'default' ? SCRAPBOOK_PAPER_STYLES[bgStyle] : undefined;

  const cardStyle: React.CSSProperties = paper
    ? { backgroundColor: paper.bg, color: paper.text, borderColor: paper.border }
    : {
        backgroundColor: 'var(--vibe-card-bg)',
        color: 'var(--vibe-text)',
        borderColor: 'var(--vibe-border)',
      };

  const mutedColor = paper ? paper.muted : 'var(--vibe-text-muted)';
  const accentColor = paper ? paper.accent : 'var(--vibe-accent)';
  const borderColor = paper ? paper.border : 'var(--vibe-border)';
  const frameBg = paper ? paper.frameBg : 'var(--vibe-surface-elevated)';

  const displayTitle = title.trim() || 'Golden hour by the coast';
  const displayMeta = [date || 'Today', location.trim() || 'Memory Journal'].filter(Boolean).join(' · ');

  return (
    <div className="rounded-2xl p-3 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-2">
      <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--vibe-text-muted)]">
        <span>Live Scrapbook Preview</span>
        <span className="capitalize">{layout === 'grid' ? 'Journal' : layout}</span>
      </div>

      <div
        style={cardStyle}
        className={`mx-auto max-w-xs border shadow-sm overflow-hidden transition-all ${
          layout === 'polaroid' ? 'rounded-2xl p-2.5 pb-3.5' : 'rounded-2xl'
        }`}
      >
        {layout === 'polaroid' ? (
          <>
            <div
              className="aspect-[4/3] rounded-xl overflow-hidden border p-1"
              style={{ backgroundColor: frameBg, borderColor }}
            >
              {resolvedCover ? (
                <img
                  src={resolvedCover}
                  alt="Preview"
                  className="w-full h-full object-cover rounded-lg"
                />
              ) : (
                <div
                  className="w-full h-full rounded-lg flex items-center justify-center text-[11px] font-medium"
                  style={{ color: mutedColor }}
                >
                  Photo frame preview
                </div>
              )}
            </div>
            <div className="pt-2.5 px-1">
              <p className="text-xs font-bold font-display truncate">{displayTitle}</p>
              <p className="text-[10px] truncate mt-0.5" style={{ color: mutedColor }}>
                {displayMeta}
              </p>
            </div>
          </>
        ) : layout === 'grid' ? (
          <div className="p-3 flex items-center gap-3">
            <div
              className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border flex items-center justify-center"
              style={{ backgroundColor: frameBg, borderColor }}
            >
              {resolvedCover ? (
                <img src={resolvedCover} alt="Preview" className="w-full h-full object-cover" />
              ) : (
                <ImageIcon className="w-5 h-5 opacity-45" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] truncate" style={{ color: mutedColor }}>
                {displayMeta}
              </p>
              <p className="text-xs font-bold font-display truncate mt-0.5">{displayTitle}</p>
              <p
                className="text-[10px] line-clamp-2 mt-1 pl-2 border-l-2"
                style={{ color: mutedColor, borderColor: accentColor }}
              >
                {note.trim() || 'Compact journal layout with crisp side thumbnail.'}
              </p>
            </div>
          </div>
        ) : layout === 'collage' ? (
          <>
            <div className="p-2 pb-0">
              <div className="grid grid-cols-2 gap-1 aspect-[16/9] rounded-xl overflow-hidden">
                <div
                  className="h-full overflow-hidden flex items-center justify-center"
                  style={{ backgroundColor: frameBg }}
                >
                  {resolvedCover ? (
                    <img src={resolvedCover} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px]" style={{ color: mutedColor }}>
                      Photo 1
                    </span>
                  )}
                </div>
                <div
                  className="h-full overflow-hidden flex items-center justify-center border-l"
                  style={{ backgroundColor: frameBg, borderColor }}
                >
                  <span className="text-[10px] font-medium" style={{ color: mutedColor }}>
                    {mediaCount > 1 ? `+${mediaCount - 1} more` : 'Mosaic tile'}
                  </span>
                </div>
              </div>
            </div>
            <div className="p-3">
              <p className="text-xs font-bold font-display truncate">{displayTitle}</p>
              <p className="text-[10px] truncate mt-0.5" style={{ color: mutedColor }}>
                {displayMeta}
              </p>
            </div>
          </>
        ) : (
          <>
            <div
              className="aspect-[16/9] overflow-hidden flex items-center justify-center"
              style={{ backgroundColor: frameBg }}
            >
              {resolvedCover ? (
                <img src={resolvedCover} alt="Preview" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[11px]" style={{ color: mutedColor }}>
                  Editorial cover banner
                </span>
              )}
            </div>
            <div className="p-3">
              <p className="text-[10px] truncate" style={{ color: mutedColor }}>
                {displayMeta}
              </p>
              <p className="text-xs font-bold font-display truncate mt-0.5">{displayTitle}</p>
              <p className="text-[10px] truncate mt-1 font-medium" style={{ color: accentColor }}>
                #memories · #vibe
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const EditableMediaThumb: React.FC<{
  item: MemoryMediaItem;
  isCover: boolean;
  index: number;
  total: number;
  replacing: boolean;
  onCaptionChange: (caption: string) => void;
  onSetCover: () => void;
  onMove: (dir: -1 | 1) => void;
  onReplace: (file: File) => void;
  onRemove: () => void;
}> = ({
  item,
  isCover,
  index,
  total,
  replacing,
  onCaptionChange,
  onSetCover,
  onMove,
  onReplace,
  onRemove,
}) => {
  const resolved = useResolvedMediaUrl(item.url);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] overflow-hidden flex flex-col">
      <div className="relative aspect-[4/3] bg-[var(--vibe-surface-elevated)] overflow-hidden">
        {resolved ? (
          item.type === 'video' ? (
            <video src={resolved} muted playsInline className="w-full h-full object-cover" />
          ) : (
            <img
              src={resolved}
              alt={item.caption || `Memory media ${index + 1}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )
        ) : (
          <div className="w-full h-full skeleton-shimmer" />
        )}

        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          {isCover && (
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-bold shadow-sm flex items-center gap-1"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              <Star className="w-2.5 h-2.5 fill-current" />
              Cover
            </span>
          )}
          {item.type === 'video' && (
            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-black/70 text-white flex items-center gap-1">
              <Film className="w-2.5 h-2.5" />
              Video
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onRemove}
          className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/65 text-white hover:bg-rose-600 flex items-center justify-center transition cursor-pointer"
          title="Remove item"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>

        {replacing && (
          <div className="absolute inset-0 bg-black/55 text-white text-xs font-semibold flex items-center justify-center">
            Replacing...
          </div>
        )}
      </div>

      <div className="p-2.5 space-y-2">
        <input
          type="text"
          value={item.caption}
          onChange={(e) => onCaptionChange(e.target.value)}
          placeholder="Add a caption for this moment..."
          maxLength={200}
          className="w-full h-9 px-2.5 rounded-lg bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
        />

        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              className="w-7 h-7 rounded-lg border border-[var(--vibe-border)] flex items-center justify-center hover:bg-[var(--vibe-surface-elevated)] disabled:opacity-35 cursor-pointer"
              title="Move left"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={index === total - 1}
              className="w-7 h-7 rounded-lg border border-[var(--vibe-border)] flex items-center justify-center hover:bg-[var(--vibe-surface-elevated)] disabled:opacity-35 cursor-pointer"
              title="Move right"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {!isCover && (
              <button
                type="button"
                onClick={onSetCover}
                className="px-2 h-7 rounded-lg border border-[var(--vibe-border)] text-[11px] font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
              >
                Set Cover
              </button>
            )}
            <button
              type="button"
              onClick={() => replaceInputRef.current?.click()}
              disabled={replacing}
              className="px-2 h-7 rounded-lg border border-[var(--vibe-border)] text-[11px] font-semibold hover:bg-[var(--vibe-surface-elevated)] flex items-center gap-1 cursor-pointer"
              title="Replace photo or video"
            >
              <RefreshCw className="w-3 h-3" />
              Replace
            </button>
            <input
              ref={replaceInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onReplace(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const MemoryEditorModal: React.FC<MemoryEditorModalProps> = ({
  profile,
  friends,
  spaces,
  editingMemory,
  defaultSpaceId = '',
  defaultAlbumName = '',
  onClose,
  onSaved,
  onError,
}) => {
  const initialMedia = useMemo<MemoryMediaItem[]>(() => {
    if (!editingMemory) return [];
    if (editingMemory.mediaItems && editingMemory.mediaItems.length > 0) {
      return editingMemory.mediaItems;
    }
    if (editingMemory.mediaURL) {
      return [
        {
          id: 'legacy-0',
          url: editingMemory.mediaURL,
          type: 'image',
          caption: '',
        },
      ];
    }
    return [];
  }, [editingMemory]);

  const editableSpaces = useMemo(
    () =>
      spaces.filter(
        (sp) => sp.ownerId === profile.uid || (sp.editorIds || []).includes(profile.uid)
      ),
    [spaces, profile.uid]
  );

  const [title, setTitle] = useState(editingMemory?.title || '');
  const [note, setNote] = useState(editingMemory?.note || '');
  const [date, setDate] = useState(
    editingMemory?.date || new Date().toISOString().slice(0, 10)
  );
  const [location, setLocation] = useState(editingMemory?.location || '');
  const [kind, setKind] = useState<'photo' | 'message' | 'milestone'>(
    editingMemory?.kind || 'photo'
  );
  const [layout, setLayout] = useState<MemoryLayoutStyle>(
    editingMemory?.layout || 'editorial'
  );
  const [bgStyle, setBgStyle] = useState(editingMemory?.bgStyle || 'default');
  const [isFavorite, setIsFavorite] = useState(Boolean(editingMemory?.isFavorite));
  const [spaceId, setSpaceId] = useState(editingMemory?.spaceId || defaultSpaceId);
  const [albumName, setAlbumName] = useState(editingMemory?.albumName || defaultAlbumName);
  const [mediaItems, setMediaItems] = useState<MemoryMediaItem[]>(initialMedia);
  const [coverURL, setCoverURL] = useState(
    editingMemory?.coverURL || editingMemory?.mediaURL || initialMedia[0]?.url || ''
  );
  const [tags, setTags] = useState<string[]>(editingMemory?.tags || []);
  const [tagDraft, setTagDraft] = useState('');
  const [people, setPeople] = useState<string[]>(editingMemory?.people || []);
  const [personDraft, setPersonDraft] = useState('');
  const [uploadingCount, setUploadingCount] = useState(0);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedSpace = useMemo(
    () => editableSpaces.find((sp) => sp.id === spaceId) || null,
    [editableSpaces, spaceId]
  );

  const uploadSingleFile = async (file: File): Promise<MemoryMediaItem> => {
    const video = isVideoFile(file);
    let blob: Blob = file;
    let mime = file.type || (video ? 'video/mp4' : 'image/jpeg');
    let ext = video ? 'mp4' : 'jpg';
    if (!video) {
      blob = await compressImage(file, 1440, 0.84);
      mime = blob.type || 'image/jpeg';
    } else if (mime.includes('webm')) {
      ext = 'webm';
    }
    const path = `memories/${profile.uid}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const url = await uploadMediaToStorage(blob, path, mime);
    return {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      url,
      type: video ? 'video' : 'image',
      caption: '',
    };
  };

  const handleMultiUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remaining = Math.max(0, 20 - mediaItems.length);
    const batch = fileList.slice(0, remaining);
    if (batch.length === 0) {
      onError('You can attach up to 20 photos or videos per memory.');
      return;
    }

    setUploadingCount(batch.length);
    const uploaded: MemoryMediaItem[] = [];
    for (const file of batch) {
      try {
        const item = await uploadSingleFile(file);
        uploaded.push(item);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'One of the files failed to upload.';
        onError(msg);
      }
    }
    if (uploaded.length > 0) {
      setMediaItems((prev) => {
        const next = [...prev, ...uploaded];
        if (!coverURL && next[0]) setCoverURL(next[0].url);
        return next;
      });
      setKind('photo');
    }
    setUploadingCount(0);
  };

  const handleReplaceItem = async (itemId: string, file: File) => {
    setReplacingId(itemId);
    try {
      const replacement = await uploadSingleFile(file);
      setMediaItems((prev) =>
        prev.map((it) => {
          if (it.id !== itemId) return it;
          if (coverURL === it.url) setCoverURL(replacement.url);
          return { ...it, url: replacement.url, type: replacement.type };
        })
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not replace media.');
    } finally {
      setReplacingId(null);
    }
  };

  const handleMoveItem = (index: number, dir: -1 | 1) => {
    setMediaItems((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRemoveItem = (itemId: string) => {
    setMediaItems((prev) => {
      const next = prev.filter((it) => it.id !== itemId);
      const removed = prev.find((it) => it.id === itemId);
      if (removed && coverURL === removed.url) {
        setCoverURL(next[0]?.url || '');
      }
      return next;
    });
  };

  const addTag = () => {
    const clean = tagDraft.trim().toLowerCase().replace(/^#+/, '').slice(0, 28);
    if (!clean) return;
    if (!tags.includes(clean) && tags.length < 15) {
      setTags((prev) => [...prev, clean]);
    }
    setTagDraft('');
  };

  const addPerson = (name: string) => {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    if (!people.includes(clean) && people.length < 25) {
      setPeople((prev) => [...prev, clean]);
    }
    setPersonDraft('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const resolvedCover =
        coverURL && mediaItems.some((m) => m.url === coverURL)
          ? coverURL
          : mediaItems[0]?.url || '';

      if (editingMemory) {
        await updateMemory(editingMemory.id, {
          title: title.trim(),
          note: note.trim(),
          date,
          location: location.trim(),
          kind,
          layout,
          bgStyle,
          isFavorite,
          tags,
          people,
          mediaItems,
          coverURL: resolvedCover,
          mediaURL: resolvedCover,
          spaceId,
          albumName: albumName.trim(),
        });
        if (spaceId) {
          await logSpaceActivity({
            spaceId,
            actor: profile,
            action: 'edited a memory',
            targetTitle: title.trim(),
          });
        }
        onSaved('Memory updated');
      } else {
        const targetSpace = spaces.find((s) => s.id === spaceId);
        const sharedWith = targetSpace ? targetSpace.memberIds : [profile.uid];
        const editorIds = targetSpace
          ? Array.from(new Set([targetSpace.ownerId, ...(targetSpace.editorIds || [])])).filter(
              (id) => id !== profile.uid
            )
          : [];
        const viewerIds = targetSpace
          ? (targetSpace.viewerIds || []).filter((id) => id !== profile.uid)
          : [];

        await createMemory({
          ownerId: profile.uid,
          authorName: profile.displayName || profile.username,
          sharedWith,
          editorIds,
          viewerIds,
          spaceId,
          albumName: albumName.trim(),
          title: title.trim(),
          note: note.trim(),
          date,
          location: location.trim(),
          mediaURL: resolvedCover,
          coverURL: resolvedCover,
          mediaItems,
          tags,
          people,
          layout,
          bgStyle,
          isFavorite,
          privacy: sharedWith.length > 1 ? 'shared' : 'private',
          kind,
        });

        if (spaceId) {
          await logSpaceActivity({
            spaceId,
            actor: profile,
            action: 'added a memory',
            targetTitle: title.trim(),
          });
        }
        onSaved('Memory saved to your scrapbook');
      }
      onClose();
    } catch {
      onError(editingMemory ? 'Could not update memory.' : 'Could not save memory.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-2xl max-h-[92vh] rounded-3xl bg-[var(--vibe-dialog-bg)] text-[var(--vibe-text)] border border-[var(--vibe-border)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--vibe-border)] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-lg font-bold font-display">
              {editingMemory ? 'Edit Memory' : 'Create a Memory'}
            </h3>
            <p className="text-xs text-[var(--vibe-text-muted)]">
              {editingMemory
                ? 'Update photos, captions, story, tags, or scrapbook layout.'
                : 'Preserve photos, videos, stories, and milestones in your journal.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
            aria-label="Close editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* Kind & Favorite Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-3 gap-2 flex-1 min-w-[220px]">
              {[
                { id: 'photo', label: 'Photo Story', Icon: ImageIcon },
                { id: 'message', label: 'Journal Note', Icon: MessageSquareHeart },
                { id: 'milestone', label: 'Milestone', Icon: Sparkles },
              ].map(({ id, label, Icon }) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => setKind(id as 'photo' | 'message' | 'milestone')}
                  className={`h-11 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    kind === id
                      ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)]'
                      : 'border-[var(--vibe-border)] text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsFavorite((prev) => !prev)}
              className={`h-11 px-4 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                isFavorite
                  ? 'border-rose-500/50 bg-rose-500/12 text-rose-500'
                  : 'border-[var(--vibe-border)] text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-500' : ''}`} />
              <span>{isFavorite ? 'Favourited' : 'Favourite'}</span>
            </button>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold mb-1.5">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Golden hour by the coast"
              maxLength={VIBE_LIMITS.MEMORY_TITLE_MAX}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-sm"
            />
          </div>

          {/* Date & Location */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold mb-1.5">
                <Calendar className="w-3.5 h-3.5 text-[var(--vibe-text-muted)]" />
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-sm"
              />
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold mb-1.5">
                <MapPin className="w-3.5 h-3.5 text-[var(--vibe-text-muted)]" />
                Location (optional)
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Goa, Sunset Café, Home..."
                maxLength={VIBE_LIMITS.MEMORY_LOCATION_MAX}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-sm"
              />
            </div>
          </div>

          {/* Combined Memory Space & Album */}
          {editableSpaces.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold mb-1.5">
                  <FolderHeart className="w-3.5 h-3.5 text-[var(--vibe-accent)]" />
                  Memory Space
                </label>
                <select
                  value={spaceId}
                  onChange={(e) => {
                    setSpaceId(e.target.value);
                    setAlbumName('');
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
                >
                  <option value="">Personal Journal</option>
                  {editableSpaces.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Album / Chapter (optional)
                </label>
                {selectedSpace && selectedSpace.albums.length > 0 ? (
                  <select
                    value={albumName}
                    onChange={(e) => setAlbumName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
                  >
                    <option value="">General Timeline</option>
                    {selectedSpace.albums.map((alb) => (
                      <option key={alb} value={alb}>
                        {alb}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={albumName}
                    onChange={(e) => setAlbumName(e.target.value)}
                    placeholder="Summer Trips, Date Nights..."
                    maxLength={60}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
                  />
                )}
              </div>
            </div>
          )}

          {/* Multi-Photo & Video Studio */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">
                Photos &amp; Videos ({mediaItems.length}/20)
              </label>
              <label className="h-9 px-3.5 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>
                  {uploadingCount > 0 ? `Uploading (${uploadingCount})...` : 'Add Photos / Videos'}
                </span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                  onChange={handleMultiUpload}
                  disabled={uploadingCount > 0}
                />
              </label>
            </div>

            {mediaItems.length === 0 ? (
              <label className="flex flex-col items-center justify-center gap-2 py-7 px-4 rounded-2xl border border-dashed border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)]/60 transition cursor-pointer text-center">
                <div className="w-11 h-11 rounded-2xl bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] flex items-center justify-center">
                  <Plus className="w-5 h-5" />
                </div>
                <p className="text-xs font-semibold">
                  {uploadingCount > 0
                    ? 'Uploading your memories...'
                    : 'Tap to attach one or multiple photos & short videos'}
                </p>
                <p className="text-[11px] text-[var(--vibe-text-muted)]">
                  Reorder items, choose a cover photo, and write individual captions.
                </p>
                <input
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                  onChange={handleMultiUpload}
                  disabled={uploadingCount > 0}
                />
              </label>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {mediaItems.map((item, idx) => (
                  <EditableMediaThumb
                    key={item.id}
                    item={item}
                    isCover={(coverURL || mediaItems[0]?.url) === item.url}
                    index={idx}
                    total={mediaItems.length}
                    replacing={replacingId === item.id}
                    onCaptionChange={(caption) =>
                      setMediaItems((prev) =>
                        prev.map((m) => (m.id === item.id ? { ...m, caption } : m))
                      )
                    }
                    onSetCover={() => setCoverURL(item.url)}
                    onMove={(dir) => handleMoveItem(idx, dir)}
                    onReplace={(file) => void handleReplaceItem(item.id, file)}
                    onRemove={() => handleRemoveItem(item.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Story / Description */}
          <div>
            <label className="block text-xs font-semibold mb-1.5">Story / Journal Note</label>
            <textarea
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Write down the little details, laughter, songs playing, or what made this day unforgettable..."
              maxLength={VIBE_LIMITS.MEMORY_NOTE_MAX}
              className="w-full p-3.5 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-sm leading-relaxed"
            />
          </div>

          {/* Tags & People */}
          <div className="grid sm:grid-cols-2 gap-4">
            {/* Tags */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold">
                <Tag className="w-3.5 h-3.5 text-[var(--vibe-text-muted)]" />
                Categories / Tags
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="travel, anniversary, coffee"
                  className="flex-1 h-10 px-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
                />
                <button
                  type="button"
                  onClick={addTag}
                  className="h-10 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                >
                  Add
                </button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <button
                      type="button"
                      key={t}
                      onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                      className="px-2.5 py-1 rounded-lg bg-[var(--vibe-surface-elevated)] text-xs font-medium flex items-center gap-1 hover:text-rose-500 cursor-pointer"
                    >
                      <span>#{t}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* People */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold">
                <Users className="w-3.5 h-3.5 text-[var(--vibe-text-muted)]" />
                People Involved
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={personDraft}
                  onChange={(e) => setPersonDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addPerson(personDraft);
                    }
                  }}
                  placeholder="Add a name..."
                  className="flex-1 h-10 px-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
                />
                <button
                  type="button"
                  onClick={() => addPerson(personDraft)}
                  className="h-10 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                >
                  Add
                </button>
              </div>
              {friends.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {friends.slice(0, 6).map((fr) => {
                    const included = people.includes(fr.displayName);
                    return (
                      <button
                        type="button"
                        key={fr.uid}
                        onClick={() =>
                          included
                            ? setPeople((prev) => prev.filter((p) => p !== fr.displayName))
                            : addPerson(fr.displayName)
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                          included
                            ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)]'
                            : 'border-[var(--vibe-border)] text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
                        }`}
                      >
                        {included ? '✓ ' : '+ '}
                        {fr.displayName}
                      </button>
                    );
                  })}
                </div>
              )}
              {people.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {people.map((p) => (
                    <button
                      type="button"
                      key={p}
                      onClick={() => setPeople((prev) => prev.filter((x) => x !== p))}
                      className="px-2.5 py-1 rounded-lg bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] text-xs font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <span>{p}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Scrapbook Card Layout & Paper Tint */}
          <div className="space-y-3 pt-2 border-t border-[var(--vibe-border)]">
            <ScrapbookStyleMiniPreview
              title={title}
              date={date}
              location={location}
              note={note}
              layout={layout}
              bgStyle={bgStyle}
              coverUrl={coverURL || mediaItems[0]?.url || ''}
              mediaCount={mediaItems.length}
            />

            <div>
              <label className="block text-xs font-semibold mb-2">Scrapbook Card Layout</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    type="button"
                    key={opt.id}
                    onClick={() => setLayout(opt.id)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      layout === opt.id
                        ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                        : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{opt.label}</p>
                    <p className="text-[10px] text-[var(--vibe-text-muted)] mt-0.5">{opt.hint}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-2">Scrapbook Paper Style</label>
              <div className="flex flex-wrap gap-2">
                {MEMORY_BG_STYLES.map((st) => (
                  <button
                    type="button"
                    key={st.id}
                    onClick={() => setBgStyle(st.id)}
                    className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                      bgStyle === st.id
                        ? 'border-[var(--vibe-accent)] ring-1 ring-[var(--vibe-accent)]'
                        : 'border-[var(--vibe-border)]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: st.swatch }}
                    />
                    <span>{st.label}</span>
                    {bgStyle === st.id && <Check className="w-3 h-3 text-[var(--vibe-accent)]" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--vibe-border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-5 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingCount > 0 || !title.trim()}
              className="h-11 px-6 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--vibe-button-bg)',
                color: 'var(--vibe-button-text)',
              }}
            >
              {saving
                ? 'Saving...'
                : editingMemory
                  ? 'Save Changes'
                  : 'Save Memory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
