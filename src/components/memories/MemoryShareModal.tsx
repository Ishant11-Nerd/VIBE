import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Eye,
  Lock,
  ShieldOff,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { updateMemorySharing } from '../../lib/vibeService';
import { MemoryItem, UserProfile } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface MemoryShareModalProps {
  memory: MemoryItem;
  owner: UserProfile;
  friends: UserProfile[];
  profilesCache: Record<string, UserProfile>;
  onClose: () => void;
  onUpdated: (message: string) => void;
  onError: (message: string) => void;
}

export const MemoryShareModal: React.FC<MemoryShareModalProps> = ({
  memory,
  owner,
  friends,
  profilesCache,
  onClose,
  onUpdated,
  onError,
}) => {
  const initialEditors = useMemo(
    () => (memory.editorIds || []).filter((id) => id !== owner.uid),
    [memory.editorIds, owner.uid]
  );
  const initialViewers = useMemo(() => {
    const explicit = memory.viewerIds || [];
    const fallback = (memory.sharedWith || []).filter(
      (id) => id !== owner.uid && !initialEditors.includes(id)
    );
    return Array.from(new Set([...explicit, ...fallback])).filter(
      (id) => id !== owner.uid && !initialEditors.includes(id)
    );
  }, [memory.viewerIds, memory.sharedWith, owner.uid, initialEditors]);

  const [privacy, setPrivacy] = useState<'private' | 'shared'>(
    memory.privacy || (memory.sharedWith.length > 1 ? 'shared' : 'private')
  );
  const [editorIds, setEditorIds] = useState<string[]>(initialEditors);
  const [viewerIds, setViewerIds] = useState<string[]>(initialViewers);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const setFriendRole = (uid: string, role: 'none' | 'viewer' | 'editor') => {
    setEditorIds((prev) => prev.filter((id) => id !== uid));
    setViewerIds((prev) => prev.filter((id) => id !== uid));
    if (role === 'editor') {
      setPrivacy('shared');
      setEditorIds((prev) => [...prev, uid]);
    } else if (role === 'viewer') {
      setPrivacy('shared');
      setViewerIds((prev) => [...prev, uid]);
    }
  };

  const getFriendRole = (uid: string): 'none' | 'viewer' | 'editor' => {
    if (editorIds.includes(uid)) return 'editor';
    if (viewerIds.includes(uid)) return 'viewer';
    return 'none';
  };

  const collaboratorUids = useMemo(
    () => Array.from(new Set([...editorIds, ...viewerIds])),
    [editorIds, viewerIds]
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      const effectivePrivacy =
        privacy === 'private' || collaboratorUids.length === 0 ? 'private' : 'shared';
      await updateMemorySharing({
        memoryId: memory.id,
        ownerId: owner.uid,
        editorIds: effectivePrivacy === 'shared' ? editorIds : [],
        viewerIds: effectivePrivacy === 'shared' ? viewerIds : [],
        privacy: effectivePrivacy,
        shareCode:
          effectivePrivacy === 'shared'
            ? memory.shareCode || `MEM-${memory.id.slice(0, 6).toUpperCase()}`
            : '',
      });
      onUpdated(
        effectivePrivacy === 'private'
          ? 'Memory is now private'
          : `Sharing updated (${collaboratorUids.length} friend${collaboratorUids.length === 1 ? '' : 's'})`
      );
      onClose();
    } catch {
      onError('Could not update sharing permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeAll = async () => {
    setSaving(true);
    try {
      await updateMemorySharing({
        memoryId: memory.id,
        ownerId: owner.uid,
        editorIds: [],
        viewerIds: [],
        privacy: 'private',
        shareCode: '',
      });
      onUpdated('All shared access revoked');
      onClose();
    } catch {
      onError('Could not revoke sharing.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyInviteSummary = async () => {
    const shareText = `Memory on VIBE: "${memory.title}" (${memory.date})${memory.location ? ` · ${memory.location}` : ''}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onError('Could not copy to clipboard.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg max-h-[90vh] rounded-3xl bg-[var(--vibe-dialog-bg)] text-[var(--vibe-text)] border border-[var(--vibe-border)] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--vibe-border)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold font-display truncate">Share Memory</h3>
            <p className="text-xs text-[var(--vibe-text-muted)] truncate">{memory.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Privacy Mode */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPrivacy('private')}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                privacy === 'private'
                  ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                  : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
              }`}
            >
              <Lock className="w-4 h-4 mb-1.5 text-[var(--vibe-accent)]" />
              <p className="text-xs font-bold">Only Me</p>
              <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5">
                Private personal journal entry
              </p>
            </button>
            <button
              type="button"
              onClick={() => setPrivacy('shared')}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                privacy === 'shared'
                  ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                  : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
              }`}
            >
              <Users className="w-4 h-4 mb-1.5 text-[var(--vibe-accent)]" />
              <p className="text-xs font-bold">Shared with Friends</p>
              <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5">
                Choose View Only or Can Edit
              </p>
            </button>
          </div>

          {/* Friends Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 text-[var(--vibe-accent)]" />
                Friends &amp; Permissions
              </h4>
              <span className="text-[11px] text-[var(--vibe-text-muted)]">
                {collaboratorUids.length} selected
              </span>
            </div>

            {friends.length === 0 ? (
              <p className="text-xs text-[var(--vibe-text-muted)] p-4 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
                Add friends in the Friends tab first to share memories directly with them.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {friends.map((fr) => {
                  const role = privacy === 'private' ? 'none' : getFriendRole(fr.uid);
                  return (
                    <div
                      key={fr.uid}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]"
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
                          title="Can view, react, and comment"
                        >
                          <Eye className="w-3 h-3" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setFriendRole(fr.uid, 'editor')}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                            role === 'editor'
                              ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                              : 'text-[var(--vibe-text-muted)]'
                          }`}
                          title="Can add photos, edit captions, and update story"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Current Collaborators Roster (for any non-friend UIDs already shared via space) */}
          {collaboratorUids.length > 0 && privacy === 'shared' && (
            <div className="space-y-2 pt-2 border-t border-[var(--vibe-border)]">
              <h4 className="text-xs font-bold">Active Collaborators</h4>
              <div className="space-y-1.5">
                {collaboratorUids.map((uid) => {
                  const p = profilesCache[uid];
                  const isEd = editorIds.includes(uid);
                  return (
                    <div
                      key={uid}
                      className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl bg-[var(--vibe-app-bg)]"
                    >
                      <span className="truncate font-medium">
                        {p?.displayName || 'Friend'} · {isEd ? 'Editor' : 'View Only'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setFriendRole(uid, 'none')}
                        className="text-rose-500 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Share Summary & Revoke */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--vibe-border)]">
            <button
              type="button"
              onClick={() => void handleCopyInviteSummary()}
              className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Summary' : 'Copy Memory Summary'}</span>
            </button>

            {memory.sharedWith.length > 1 && (
              <button
                type="button"
                onClick={() => void handleRevokeAll()}
                disabled={saving}
                className="h-9 px-3 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldOff className="w-3.5 h-3.5" />
                <span>Revoke All Access</span>
              </button>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--vibe-border)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="h-10 px-5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }}
          >
            {saving ? 'Saving...' : 'Save Permissions'}
          </button>
        </div>
      </div>
    </div>
  );
};
