import React, { useMemo, useState } from 'react';
import {
  CalendarHeart,
  Camera,
  Heart,
  Image as ImageIcon,
  MessageSquareHeart,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { daysBetween, daysUntilNextOccurrence } from '../../lib/dateUtils';
import { compressImage, uploadMediaToStorage, useResolvedMediaUrl } from '../../lib/media';
import { createMemory, deleteMemory, unstarMessage } from '../../lib/vibeService';
import { UserProfile } from '../../types/vibe';

interface MemoriesViewProps {
  onOpenChat: (conversationId: string) => void;
}

const ResolvedMemoryImage: React.FC<{
  src: string;
  alt: string;
  className: string;
}> = ({ src, alt, className }) => {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) {
    return <div className={`${className} skeleton-shimmer`} />;
  }
  return <img src={resolved} alt={alt} referrerPolicy="no-referrer" loading="lazy" className={className} />;
};

export const MemoriesView: React.FC<MemoriesViewProps> = ({ onOpenChat }) => {
  const { profile, conversations, friends, profilesCache, memories, starredMessages, notify } =
    useVibe();

  const [tab, setTab] = useState<'memories' | 'starred'>('memories');
  const [kindFilter, setKindFilter] = useState<'all' | 'photo' | 'message' | 'milestone'>('all');
  const [showAddModal, setShowAddModal] = useState(false);

  // Add Memory Form
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [kind, setKind] = useState<'photo' | 'message' | 'milestone'>('photo');
  const [mediaURL, setMediaURL] = useState('');
  const [sharedFriendUid, setSharedFriendUid] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const friendProfiles = friends
    .map((f) => profilesCache[f.userA === profile?.uid ? f.userB : f.userA])
    .filter((p): p is UserProfile => !!p);

  // Aggregate Love Mode milestones across conversations
  const loveChats = useMemo(
    () => conversations.filter((c) => c.loveMode?.enabled),
    [conversations]
  );

  const filteredMemories = useMemo(() => {
    if (kindFilter === 'all') return memories;
    return memories.filter((m) => m.kind === kindFilter);
  }, [memories, kindFilter]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    setUploading(true);
    try {
      const compressed = await compressImage(file, 1440, 0.85);
      const url = await uploadMediaToStorage(
        compressed,
        `memories/${profile.uid}/${Date.now()}.jpg`,
        'image/jpeg'
      );
      setMediaURL(url);
      setKind('photo');
      notify('Memory photo uploaded', 'success');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Photo upload failed. You can still save text memories.';
      notify(msg, 'error');
    } finally {
      e.target.value = '';
      setUploading(false);
    }
  };

  const handleCreateMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !title.trim()) return;
    setSaving(true);
    try {
      await createMemory({
        ownerId: profile.uid,
        sharedWith: sharedFriendUid ? [profile.uid, sharedFriendUid] : [profile.uid],
        conversationId: '',
        title: title.trim(),
        note: note.trim(),
        date,
        mediaURL,
        kind,
      });
      setTitle('');
      setNote('');
      setMediaURL('');
      setSharedFriendUid('');
      setShowAddModal(false);
      notify('Memory saved', 'love');
    } catch {
      notify('Could not save memory.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-5xl mx-auto space-y-8 pb-24 lg:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display tracking-tight">Memories</h1>
          <p className="text-sm text-[var(--vibe-text-muted)] mt-1">
            Shared moments, milestones, countdowns, and starred messages worth keeping.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)]">
            <button
              onClick={() => setTab('memories')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === 'memories'
                  ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                  : 'text-[var(--vibe-text-muted)]'
              }`}
            >
              Shared Memories
            </button>
            <button
              onClick={() => setTab('starred')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === 'starred'
                  ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                  : 'text-[var(--vibe-text-muted)]'
              }`}
            >
              Starred ({starredMessages.length})
            </button>
          </div>

          {tab === 'memories' && (
            <button
              onClick={() => setShowAddModal(true)}
              className="h-10 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              <Plus className="w-4 h-4" />
              Add Memory
            </button>
          )}
        </div>
      </div>

      {/* Love Mode Countdowns & Special Dates Summary */}
      {tab === 'memories' && loveChats.length > 0 && (
        <section className="grid sm:grid-cols-2 gap-4">
          {loveChats.map((lc) => {
            const otherId = lc.memberIds.find((id) => id !== profile?.uid) || '';
            const label =
              lc.loveMode?.partnerNickname || profilesCache[otherId]?.displayName || 'Love Chat';
            const togetherDays = lc.loveMode?.relationshipStartDate
              ? daysBetween(lc.loveMode.relationshipStartDate)
              : 0;
            const nextAnniv = lc.loveMode?.anniversaryDate
              ? daysUntilNextOccurrence(lc.loveMode.anniversaryDate)
              : null;

            return (
              <div
                key={lc.id}
                className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-rose-200/70 dark:border-rose-900/40 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-rose-500 text-xs font-semibold">
                      <Heart className="w-3.5 h-3.5 fill-rose-500" />
                      <span>Love Mode · {label}</span>
                    </div>
                    <p className="mt-2 text-3xl font-extrabold font-display tabular-nums">
                      {togetherDays > 0 ? `${togetherDays} days` : 'Together'}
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
                    onClick={() => onOpenChat(lc.id)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/12 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    Open Chat
                  </button>
                </div>

                {lc.loveMode?.specialDates && lc.loveMode.specialDates.length > 0 && (
                  <div className="pt-3 border-t border-[var(--vibe-border)] space-y-1.5">
                    {lc.loveMode.specialDates.slice(0, 3).map((sd) => {
                      const dLeft = daysUntilNextOccurrence(sd.date);
                      return (
                        <div key={sd.id} className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-1.5 font-medium">
                            <CalendarHeart className="w-3.5 h-3.5 text-rose-500" />
                            {sd.title}
                          </span>
                          <span className="text-[var(--vibe-text-muted)] tabular-nums">
                            {dLeft === 0 ? 'Today' : dLeft !== null ? `in ${dLeft}d` : sd.date}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {tab === 'memories' ? (
        <>
          {/* Filter bar */}
          <div className="flex items-center gap-1.5">
            {(['all', 'photo', 'message', 'milestone'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKindFilter(k)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize transition cursor-pointer ${
                  kindFilter === k
                    ? 'bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)]'
                    : 'text-[var(--vibe-text-muted)] hover:bg-[var(--vibe-surface-elevated)]'
                }`}
              >
                {k === 'all' ? 'All Moments' : `${k}s`}
              </button>
            ))}
          </div>

          {filteredMemories.length === 0 ? (
            <div className="rounded-3xl p-12 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-center">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/12 text-rose-500 flex items-center justify-center mx-auto mb-3">
                <Heart className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold font-display">No saved memories yet</h3>
              <p className="mt-1 text-sm text-[var(--vibe-text-muted)] max-w-sm mx-auto">
                Capture favorite photos, sweet messages, and milestones to keep them close with the
                people you share them with.
              </p>
              <button
                onClick={() => setShowAddModal(true)}
                className="mt-5 px-5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--vibe-accent)',
                  color: 'var(--vibe-accent-text)',
                }}
              >
                Save your first memory
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredMemories.map((mem) => (
                <article
                  key={mem.id}
                  className="rounded-3xl overflow-hidden bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex flex-col"
                >
                  {mem.mediaURL && (
                    <div className="aspect-[4/3] bg-[var(--vibe-surface-elevated)] overflow-hidden">
                      <ResolvedMemoryImage
                        src={mem.mediaURL}
                        alt={mem.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--vibe-text-muted)]">
                        <span className="capitalize">{mem.kind}</span>
                        <span className="tabular-nums">{mem.date}</span>
                      </div>
                      <h3 className="mt-1.5 text-base font-bold font-display">{mem.title}</h3>
                      {mem.note && (
                        <p className="mt-1.5 text-sm text-[var(--vibe-text-muted)] leading-relaxed whitespace-pre-wrap">
                          {mem.note}
                        </p>
                      )}
                    </div>
                    {mem.ownerId === profile?.uid && (
                      <div className="flex justify-end pt-2 border-t border-[var(--vibe-border)]">
                        <button
                          onClick={async () => {
                            await deleteMemory(mem.id);
                            notify('Memory removed');
                          }}
                          className="text-xs text-[var(--vibe-text-muted)] hover:text-rose-500 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Starred Messages List */
        <section>
          {starredMessages.length === 0 ? (
            <div className="rounded-3xl p-12 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-center">
              <Star className="w-8 h-8 mx-auto mb-3 text-amber-500" />
              <h3 className="text-base font-bold font-display">No starred messages</h3>
              <p className="mt-1 text-sm text-[var(--vibe-text-muted)]">
                Tap any message in a chat and choose Star to keep it saved here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {starredMessages.map((sm) => (
                <div
                  key={sm.id}
                  className="rounded-2xl p-4 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold" style={{ color: 'var(--vibe-accent)' }}>
                      {sm.senderName}
                    </p>
                    {sm.mediaURL && sm.type === 'image' && (
                      <ResolvedMemoryImage
                        src={sm.mediaURL}
                        alt="Starred attachment"
                        className="max-h-40 rounded-xl object-cover my-1.5"
                      />
                    )}
                    <p className="text-sm leading-relaxed break-words">
                      {sm.text || `[${sm.type}]`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onOpenChat(sm.conversationId)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                    >
                      Open
                    </button>
                    <button
                      onClick={() => profile && unstarMessage(profile.uid, sm.id)}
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
      )}

      {/* Add Memory Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold font-display">Save a Memory</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateMemory} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'photo', label: 'Photo', Icon: ImageIcon },
                  { id: 'message', label: 'Note', Icon: MessageSquareHeart },
                  { id: 'milestone', label: 'Milestone', Icon: Sparkles },
                ].map(({ id, label, Icon }) => (
                  <button
                    type="button"
                    key={id}
                    onClick={() => setKind(id as 'photo' | 'message' | 'milestone')}
                    className={`py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      kind === id
                        ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                        : 'border-[var(--vibe-border)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Evening walk by the lake"
                  maxLength={120}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Share with</label>
                  <select
                    value={sharedFriendUid}
                    onChange={(e) => setSharedFriendUid(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-xs"
                  >
                    <option value="">Just me</option>
                    {friendProfiles.map((fr) => (
                      <option key={fr.uid} value={fr.uid}>
                        {fr.displayName} (@{fr.username})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Photo (optional)</label>
                <label className="flex items-center justify-center gap-2 h-12 rounded-xl border border-dashed border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold cursor-pointer">
                  <Camera className="w-4 h-4" />
                  <span>{uploading ? 'Uploading photo...' : mediaURL ? 'Photo attached (tap to replace)' : 'Attach a photo'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Story / Note</label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Write what made this moment special..."
                  maxLength={1000}
                  className="w-full p-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={saving || uploading || !title.trim()}
                className="w-full h-11 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                {saving ? 'Saving...' : 'Save Memory'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
