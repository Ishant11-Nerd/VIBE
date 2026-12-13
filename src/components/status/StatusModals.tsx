import React, { useEffect, useState } from 'react';
import { Eye, Image as ImageIcon, Loader2, Star, Trash2, X } from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { formatLastSeen } from '../../lib/dateUtils';
import {
  compressImage,
  isVideoFile,
  uploadMediaToStorage,
  useResolvedMediaUrl,
} from '../../lib/media';
import {
  createDailyStatus,
  deleteDailyStatus,
  markStatusViewed,
  unstarMessage,
} from '../../lib/vibeService';
import { DailyStatus } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

const STATUS_COLORS = ['#2563eb', '#e11d48', '#7c3aed', '#0891b2', '#15803d', '#18181b'];

export const StatusCreatorModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { profile, friends, notify } = useVibe();
  const [text, setText] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [privacy, setPrivacy] = useState<'friends' | 'everyone' | 'only_me'>('friends');
  const [mediaURL, setMediaURL] = useState('');
  const [type, setType] = useState<'text' | 'image' | 'video'>('text');
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [posting, setPosting] = useState(false);

  const resolvedPreviewURL = useResolvedMediaUrl(mediaURL);

  const handleMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    setUploading(true);
    setUploadPct(8);
    try {
      const isVideo = isVideoFile(file);
      const blob = isVideo ? file : await compressImage(file, 1280, 0.82);
      const contentType = isVideo
        ? file.type || 'video/mp4'
        : file.type === 'image/gif'
          ? 'image/gif'
          : 'image/jpeg';
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || (isVideo ? 'clip.mp4' : 'photo.jpg');
      const url = await uploadMediaToStorage(
        blob,
        `statuses/${profile.uid}/${Date.now()}_${safeName}`,
        contentType,
        (pct) => setUploadPct(pct)
      );
      setMediaURL(url);
      setType(isVideo ? 'video' : 'image');
      notify(isVideo ? 'Video attached to status' : 'Photo attached to status', 'success');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Media upload failed. You can still post a text status.';
      notify(msg, 'error');
    } finally {
      e.target.value = '';
      setUploading(false);
      setUploadPct(0);
    }
  };

  const handleClearMedia = () => {
    setMediaURL('');
    setType('text');
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || (!text.trim() && !mediaURL)) return;
    setPosting(true);
    try {
      const friendUids = friends.map((f) => (f.userA === profile.uid ? f.userB : f.userA));
      await createDailyStatus({
        author: profile,
        type,
        text: text.trim(),
        bgColor,
        mediaURL,
        privacy,
        friendUids,
      });
      notify('Daily Status published (disappears in 24h)', 'success');
      onClose();
    } catch {
      notify('Could not publish status.', 'error');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl overflow-hidden bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-2xl">
        <div className="p-4 flex items-center justify-between border-b border-[var(--vibe-border)]">
          <h3 className="text-base font-bold font-display">Share Daily Status</h3>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handlePublish} className="p-5 space-y-4">
          <div
            className="h-56 rounded-2xl p-5 flex flex-col items-center justify-center relative overflow-hidden"
            style={{ backgroundColor: bgColor }}
          >
            {resolvedPreviewURL && type === 'image' && (
              <img
                src={resolvedPreviewURL}
                alt="Status preview"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {resolvedPreviewURL && type === 'video' && (
              <video
                src={resolvedPreviewURL}
                controls
                playsInline
                muted
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {mediaURL && !uploading && (
              <button
                type="button"
                onClick={handleClearMedia}
                title="Remove photo or video"
                className="absolute top-2.5 right-2.5 z-20 px-2.5 py-1 rounded-full bg-black/55 hover:bg-black/75 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                Remove
              </button>
            )}
            {uploading && (
              <div className="absolute inset-0 z-20 bg-black/55 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-white">
                <Loader2 className="w-6 h-6 animate-spin" />
                <span className="text-xs font-semibold tabular-nums">
                  Preparing media... {uploadPct > 0 ? `${uploadPct}%` : ''}
                </span>
              </div>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={mediaURL ? 'Add a caption (optional)...' : 'Share a quick moment (24h)...'}
              maxLength={500}
              rows={3}
              className="relative z-10 w-full bg-black/25 backdrop-blur-xs rounded-xl p-3 text-center text-white placeholder:text-white/80 text-base font-semibold focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {STATUS_COLORS.map((hex) => (
                <button
                  type="button"
                  key={hex}
                  onClick={() => setBgColor(hex)}
                  className={`w-7 h-7 rounded-full cursor-pointer transition ${
                    bgColor === hex ? 'ring-2 ring-offset-2 ring-[var(--vibe-accent)]' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <label className="px-3 py-1.5 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
              <ImageIcon className="w-3.5 h-3.5" />
              {uploading ? `Uploading ${uploadPct}%` : mediaURL ? 'Change Media' : 'Photo / Video'}
              <input
                type="file"
                accept="image/*,video/*"
                disabled={uploading}
                className="hidden"
                onChange={handleMedia}
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--vibe-text-muted)]">Visible to:</span>
            <select
              value={privacy}
              onChange={(e) => setPrivacy(e.target.value as 'friends' | 'everyone' | 'only_me')}
              className="h-9 px-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] font-semibold"
            >
              <option value="friends">Friends only</option>
              <option value="everyone">Everyone in circle</option>
              <option value="only_me">Only me</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={posting || uploading || (!text.trim() && !mediaURL)}
            className="w-full h-11 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            {posting ? 'Publishing...' : 'Publish for 24 Hours'}
          </button>
        </form>
      </div>
    </div>
  );
};

export const StatusViewerModal: React.FC<{
  status: DailyStatus;
  onClose: () => void;
}> = ({ status, onClose }) => {
  const { profile, notify } = useVibe();
  const resolvedMediaURL = useResolvedMediaUrl(status.mediaURL);

  useEffect(() => {
    if (profile && !status.viewedBy?.includes(profile.uid)) {
      void markStatusViewed(status.id, profile.uid);
    }
  }, [status.id, profile?.uid]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div
        className="relative w-full max-w-sm h-[78vh] max-h-[680px] rounded-3xl overflow-hidden flex flex-col justify-between shadow-2xl"
        style={{ backgroundColor: status.bgColor || '#1e293b' }}
      >
        {status.mediaURL && !resolvedMediaURL && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <Loader2 className="w-7 h-7 text-white animate-spin" />
          </div>
        )}
        {resolvedMediaURL && status.type === 'image' && (
          <img
            src={resolvedMediaURL}
            alt="Daily status"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        {resolvedMediaURL && status.type === 'video' && (
          <video
            src={resolvedMediaURL}
            autoPlay
            controls
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        <div className="relative z-10 p-4 bg-gradient-to-b from-black/65 to-transparent flex items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Avatar src={status.authorPhotoURL} name={status.authorName} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-tight break-words line-clamp-2">
                {status.authorName}
              </p>
              <p className="text-[11px] text-white/75">{formatLastSeen(status.createdAt)}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {status.authorId === profile?.uid && (
              <button
                onClick={async () => {
                  await deleteDailyStatus(status.id);
                  notify('Status deleted');
                  onClose();
                }}
                className="w-9 h-9 rounded-full bg-black/35 hover:bg-rose-600/80 flex items-center justify-center cursor-pointer"
                title="Delete status"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/60 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="relative z-10 px-6 text-center">
          {status.text && (
            <p className="text-xl font-bold text-white drop-shadow-md leading-snug bg-black/25 backdrop-blur-xs rounded-2xl p-4">
              {status.text}
            </p>
          )}
        </div>

        <div className="relative z-10 p-4 bg-gradient-to-t from-black/65 to-transparent flex items-center justify-between text-xs text-white/85">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Eye className="w-4 h-4" />
            {status.viewedBy?.length || 1} views
          </span>
          <span>Disappears after 24h</span>
        </div>
      </div>
    </div>
  );
};

export const StarredMessagesModal: React.FC<{
  onClose: () => void;
  onOpenChat: (convId: string) => void;
}> = ({ onClose, onOpenChat }) => {
  const { profile, starredMessages } = useVibe();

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
