import React, { useState } from 'react';
import { Check, Users, X } from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { createGroupConversation } from '../../lib/vibeService';
import { UserProfile } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface NewGroupModalProps {
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({ onClose, onCreated }) => {
  const { profile, friends, blockedIds, profilesCache, notify } = useVibe();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const friendProfiles = friends
    .map((f) => profilesCache[f.userA === profile?.uid ? f.userB : f.userA])
    .filter((p): p is UserProfile => !!p && !blockedIds.includes(p.uid));

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !name.trim()) return;
    setCreating(true);
    try {
      const id = await createGroupConversation({
        creatorUid: profile.uid,
        memberUids: selectedUids,
        name: name.trim(),
        description: description.trim(),
      });
      notify(`Created group "${name.trim()}"`, 'success');
      onCreated(id);
    } catch {
      notify('Could not create group.', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5" style={{ color: 'var(--vibe-accent)' }} />
            <h3 className="text-lg font-bold font-display">New Group Chat</h3>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Group name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Weekend Plans"
              maxLength={80}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Description (optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this group about?"
              maxLength={240}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-2">
              Add friends ({selectedUids.length} selected)
            </label>
            {friendProfiles.length === 0 ? (
              <p className="text-xs text-[var(--vibe-text-muted)] py-3">
                You can create the group now and invite friends later.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {friendProfiles.map((fr) => {
                  const selected = selectedUids.includes(fr.uid);
                  return (
                    <button
                      type="button"
                      key={fr.uid}
                      onClick={() => toggleMember(fr.uid)}
                      className={`w-full p-2.5 rounded-2xl border flex items-center justify-between transition cursor-pointer ${
                        selected
                          ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                          : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={fr.photoURL} name={fr.displayName} size="xs" />
                        <div className="text-left min-w-0">
                          <p className="text-xs font-semibold truncate">{fr.displayName}</p>
                          <p className="text-[11px] text-[var(--vibe-text-muted)] truncate">
                            @{fr.username}
                          </p>
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={creating || !name.trim()}
            className="w-full h-11 rounded-xl text-sm font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            {creating ? 'Creating...' : 'Create Group'}
          </button>
        </form>
      </div>
    </div>
  );
};
