import React, { useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Edit3,
  Eye,
  FolderHeart,
  LogOut,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { compressImage, uploadMediaToStorage, useResolvedMediaUrl } from '../../lib/media';
import {
  createMemorySpace,
  deleteMemorySpace,
  leaveMemorySpace,
  logSpaceActivity,
  updateMemorySpace,
} from '../../lib/vibeService';
import { MemorySpace, UserProfile, VIBE_LIMITS } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface MemorySpaceModalProps {
  profile: UserProfile;
  friends: UserProfile[];
  editingSpace: MemorySpace | null;
  onClose: () => void;
  onSaved: (message: string, createdSpaceId?: string) => void;
  onDeleted: () => void;
  onError: (message: string) => void;
}

export const MemorySpaceModal: React.FC<MemorySpaceModalProps> = ({
  profile,
  friends,
  editingSpace,
  onClose,
  onSaved,
  onDeleted,
  onError,
}) => {
  const isOwner = !editingSpace || editingSpace.ownerId === profile.uid;

  const [name, setName] = useState(editingSpace?.name || '');
  const [description, setDescription] = useState(editingSpace?.description || '');
  const [coverURL, setCoverURL] = useState(editingSpace?.coverURL || '');
  const [editorIds, setEditorIds] = useState<string[]>(editingSpace?.editorIds || []);
  const [viewerIds, setViewerIds] = useState<string[]>(editingSpace?.viewerIds || []);
  const [albums, setAlbums] = useState<string[]>(
    editingSpace?.albums || ['Highlights', 'Trips', 'Date Nights']
  );
  const [albumDraft, setAlbumDraft] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const resolvedCover = useResolvedMediaUrl(coverURL);

  const setFriendRole = (uid: string, role: 'none' | 'viewer' | 'editor') => {
    setEditorIds((prev) => prev.filter((id) => id !== uid));
    setViewerIds((prev) => prev.filter((id) => id !== uid));
    if (role === 'editor') setEditorIds((prev) => [...prev, uid]);
    else if (role === 'viewer') setViewerIds((prev) => [...prev, uid]);
  };

  const getFriendRole = (uid: string): 'none' | 'viewer' | 'editor' => {
    if (editorIds.includes(uid)) return 'editor';
    if (viewerIds.includes(uid)) return 'viewer';
    return 'none';
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    try {
      const compressed = await compressImage(file, 1440, 0.84);
      const url = await uploadMediaToStorage(
        compressed,
        `memories/${profile.uid}/space_cover_${Date.now()}.jpg`,
        'image/jpeg'
      );
      setCoverURL(url);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const addAlbum = () => {
    const clean = albumDraft.trim().slice(0, 50);
    if (!clean) return;
    if (!albums.includes(clean) && albums.length < 30) {
      setAlbums((prev) => [...prev, clean]);
    }
    setAlbumDraft('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (editingSpace) {
        await updateMemorySpace(editingSpace.id, {
          name: name.trim(),
          description: description.trim(),
          coverURL,
          albums,
          ...(isOwner ? { ownerId: editingSpace.ownerId, editorIds, viewerIds } : {}),
        });
        await logSpaceActivity({
          spaceId: editingSpace.id,
          actor: profile,
          action: 'updated space settings',
          targetTitle: name.trim(),
        });
        onSaved('Memory space updated');
      } else {
        const newId = await createMemorySpace({
          owner: profile,
          name: name.trim(),
          description: description.trim(),
          coverURL,
          editorIds,
          viewerIds,
          albums,
        });
        onSaved(`Created "${name.trim()}"`, newId);
      }
      onClose();
    } catch {
      onError('Could not save memory space.');
    } finally {
      setSaving(false);
    }
  };

  const handleLeave = async () => {
    if (!editingSpace || isOwner) return;
    setSaving(true);
    try {
      await leaveMemorySpace(editingSpace, profile.uid);
      onDeleted();
      onClose();
    } catch {
      onError('Could not leave space.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingSpace || !isOwner) return;
    setSaving(true);
    try {
      await deleteMemorySpace(editingSpace.id);
      onDeleted();
      onClose();
    } catch {
      onError('Could not delete space.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-xl max-h-[92vh] rounded-3xl bg-[var(--vibe-dialog-bg)] text-[var(--vibe-text)] border border-[var(--vibe-border)] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--vibe-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] flex items-center justify-center">
              <FolderHeart className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold font-display">
                {editingSpace ? 'Manage Memory Space' : 'New Combined Memory Space'}
              </h3>
              <p className="text-xs text-[var(--vibe-text-muted)]">
                A shared scrapbook for couples, close friends, or trips.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Cover Banner */}
          <div>
            <label className="block text-xs font-semibold mb-1.5">Cover Photo</label>
            <div className="relative h-36 rounded-2xl overflow-hidden border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] flex items-center justify-center">
              {resolvedCover ? (
                <img
                  src={resolvedCover}
                  alt="Space cover"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <p className="text-xs text-[var(--vibe-text-muted)]">No cover image yet</p>
              )}
              <label className="absolute bottom-3 right-3 h-9 px-3.5 rounded-xl bg-black/70 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-black/85">
                <Camera className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'Uploading...' : coverURL ? 'Change Cover' : 'Add Cover'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
              </label>
            </div>
          </div>

          {/* Name & Description */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Space Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Us ❤️, Goa Trip 2026, Best Friends..."
                maxLength={VIBE_LIMITS.SPACE_NAME_MAX}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Our favourite moments, late night talks, and adventures together."
                maxLength={VIBE_LIMITS.SPACE_DESC_MAX}
                className="w-full p-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
              />
            </div>
          </div>

          {/* Shared Albums */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold">Shared Albums / Chapters</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={albumDraft}
                onChange={(e) => setAlbumDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addAlbum();
                  }
                }}
                placeholder="Add album (e.g. Birthdays, Weekend Escapes)"
                className="flex-1 h-10 px-3 rounded-xl bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] text-xs"
              />
              <button
                type="button"
                onClick={addAlbum}
                className="h-10 px-3.5 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {albums.map((alb) => (
                <button
                  type="button"
                  key={alb}
                  onClick={() => setAlbums((prev) => prev.filter((a) => a !== alb))}
                  className="px-2.5 py-1 rounded-lg bg-[var(--vibe-surface-elevated)] text-xs font-medium flex items-center gap-1 hover:text-rose-500 cursor-pointer"
                >
                  <span>{alb}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
            </div>
          </div>

          {/* Invite & Member Roles (Owner only) */}
          {isOwner && (
            <div className="space-y-2.5 pt-2 border-t border-[var(--vibe-border)]">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold">Members &amp; Roles</label>
                <span className="text-[11px] text-[var(--vibe-text-muted)]">
                  {editorIds.length + viewerIds.length + 1} member
                  {editorIds.length + viewerIds.length === 0 ? '' : 's'}
                </span>
              </div>

              {friends.length === 0 ? (
                <p className="text-xs text-[var(--vibe-text-muted)]">
                  Add friends in the Friends tab to invite them into this shared space.
                </p>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {friends.map((fr) => {
                    const role = getFriendRole(fr.uid);
                    return (
                      <div
                        key={fr.uid}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={fr.photoURL} name={fr.displayName} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{fr.displayName}</p>
                            <p className="text-[11px] text-[var(--vibe-text-muted)] truncate">
                              @{fr.username}
                            </p>
                          </div>
                        </div>

                        <div className="inline-flex rounded-xl border border-[var(--vibe-border)] p-0.5 bg-[var(--vibe-surface)] shrink-0">
                          <button
                            type="button"
                            onClick={() => setFriendRole(fr.uid, 'none')}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              role === 'none'
                                ? 'bg-[var(--vibe-surface-elevated)] text-[var(--vibe-text)]'
                                : 'text-[var(--vibe-text-muted)]'
                            }`}
                          >
                            Off
                          </button>
                          <button
                            type="button"
                            onClick={() => setFriendRole(fr.uid, 'viewer')}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                              role === 'viewer'
                                ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                                : 'text-[var(--vibe-text-muted)]'
                            }`}
                          >
                            <Eye className="w-3 h-3" />
                            Viewer
                          </button>
                          <button
                            type="button"
                            onClick={() => setFriendRole(fr.uid, 'editor')}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                              role === 'editor'
                                ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                                : 'text-[var(--vibe-text-muted)]'
                            }`}
                          >
                            <Edit3 className="w-3 h-3" />
                            Editor
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Invite Code & Danger Zone */}
          {editingSpace && (
            <div className="pt-3 border-t border-[var(--vibe-border)] space-y-3">
              {editingSpace.inviteCode && (
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
                  <div>
                    <p className="text-[11px] text-[var(--vibe-text-muted)]">Space Code</p>
                    <p className="text-xs font-mono font-bold">{editingSpace.inviteCode}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(editingSpace.inviteCode);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1800);
                      } catch {
                        onError('Could not copy invite code.');
                      }
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--vibe-border)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}

              {!isOwner ? (
                <button
                  type="button"
                  onClick={() => void handleLeave()}
                  disabled={saving}
                  className="h-10 px-4 rounded-xl text-xs font-semibold text-rose-500 border border-rose-500/30 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Leave Memory Space
                </button>
              ) : confirmDelete ? (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                    Delete this shared space?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--vibe-border)] text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      disabled={saving}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Delete Space
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="h-10 px-4 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Space
                </button>
              )}
            </div>
          )}

          {/* Submit */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--vibe-border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingCover || !name.trim()}
              className="h-10 px-5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }}
            >
              {saving ? 'Saving...' : editingSpace ? 'Save Space' : 'Create Space'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
