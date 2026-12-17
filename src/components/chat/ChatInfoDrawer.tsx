import React, { useEffect, useState } from 'react';
import {
  Ban,
  CalendarHeart,
  Flag,
  Heart,
  Palette,
  Plus,
  Timer,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { daysBetween, daysUntilNextOccurrence } from '../../lib/dateUtils';
import { VIBE_THEMES } from '../../lib/themes';
import {
  addGroupMember,
  blockUser,
  deleteConversationForUser,
  removeGroupMember,
  sendMessage,
  submitUserReport,
  unblockUser,
  updateConversationSettings,
} from '../../lib/vibeService';
import { Conversation, LoveModeConfig, SpecialDateReminder, UserProfile } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface ChatInfoDrawerProps {
  conversation: Conversation;
  otherProfile: UserProfile | null;
  otherUid?: string;
  isOtherProfileMissing?: boolean;
  onClose: () => void;
  onDeleted: () => void;
}

export const ChatInfoDrawer: React.FC<ChatInfoDrawerProps> = ({
  conversation,
  otherProfile,
  otherUid,
  isOtherProfileMissing,
  onClose,
  onDeleted,
}) => {
  const { profile, friends, blockedIds, profilesCache, notify } = useVibe();

  const isAdmin = profile ? conversation.adminIds.includes(profile.uid) : false;
  const resolvedOtherUid =
    otherUid || conversation.memberIds.find((m) => m !== profile?.uid) || '';
  const targetBlockUid = resolvedOtherUid || otherProfile?.uid || '';
  const isBlockedByMe = Boolean(targetBlockUid && blockedIds.includes(targetBlockUid));
  const otherDisplayName =
    otherProfile?.displayName?.trim() ||
    (otherProfile?.username ? `@${otherProfile.username}` : 'Partner');
  const currentOtherNickname =
    (resolvedOtherUid ? conversation.loveMode?.nicknames?.[resolvedOtherUid] : '')?.trim() || '';
  const myAssignedNickname =
    (profile?.uid ? conversation.loveMode?.nicknames?.[profile.uid] : '')?.trim() || '';

  const [groupName, setGroupName] = useState(conversation.name || '');
  const [groupDesc, setGroupDesc] = useState(conversation.description || '');
  const [loveEnabled, setLoveEnabled] = useState(!!conversation.loveMode?.enabled);
  const [partnerNickname, setPartnerNickname] = useState(currentOtherNickname);
  const [relationshipStart, setRelationshipStart] = useState(
    conversation.loveMode?.relationshipStartDate || ''
  );
  const [anniversaryDate, setAnniversaryDate] = useState(
    conversation.loveMode?.anniversaryDate || ''
  );
  const [specialDates, setSpecialDates] = useState<SpecialDateReminder[]>(
    conversation.loveMode?.specialDates || []
  );
  const [savingLoveMode, setSavingLoveMode] = useState(false);
  const [newReminderTitle, setNewReminderTitle] = useState('');
  const [newReminderDate, setNewReminderDate] = useState('');
  const [reportReason, setReportReason] = useState('');
  const [showReportBox, setShowReportBox] = useState(false);
  const [confirmBlockAction, setConfirmBlockAction] = useState<'block' | 'unblock' | null>(null);
  const [processingBlock, setProcessingBlock] = useState(false);

  useEffect(() => {
    setLoveEnabled(!!conversation.loveMode?.enabled);
    setPartnerNickname(currentOtherNickname);
    setRelationshipStart(conversation.loveMode?.relationshipStartDate || '');
    setAnniversaryDate(conversation.loveMode?.anniversaryDate || '');
    setSpecialDates(conversation.loveMode?.specialDates || []);
  }, [
    conversation.id,
    conversation.loveMode?.enabled,
    currentOtherNickname,
    conversation.loveMode?.relationshipStartDate,
    conversation.loveMode?.anniversaryDate,
    conversation.loveMode?.specialDates,
  ]);

  const saveLoveMode = async (
    overrides?: Partial<LoveModeConfig> & { partnerNicknameOverride?: string }
  ) => {
    if (savingLoveMode) return;
    setSavingLoveMode(true);
    try {
      const nextPartnerNick = (
        overrides?.partnerNicknameOverride !== undefined
          ? overrides.partnerNicknameOverride
          : partnerNickname
      )
        .trim()
        .slice(0, 40);

      const nextNicknames: Record<string, string> = {
        ...(conversation.loveMode?.nicknames || {}),
      };
      if (resolvedOtherUid) {
        if (nextPartnerNick) {
          nextNicknames[resolvedOtherUid] = nextPartnerNick;
        } else {
          delete nextNicknames[resolvedOtherUid];
        }
      }

      const config: LoveModeConfig = {
        enabled: overrides?.enabled ?? loveEnabled,
        nicknames: nextNicknames,
        partnerNickname: '',
        myNickname: '',
        relationshipStartDate: overrides?.relationshipStartDate ?? relationshipStart,
        anniversaryDate: overrides?.anniversaryDate ?? anniversaryDate,
        specialDates: (overrides?.specialDates ?? specialDates).slice(0, 20),
      };

      await updateConversationSettings(conversation.id, {
        loveMode: config,
        themeId: config.enabled
          ? 'love'
          : conversation.themeId === 'love'
            ? ''
            : conversation.themeId,
      });

      const nicknameChanged =
        Boolean(resolvedOtherUid) &&
        config.enabled &&
        nextPartnerNick !== currentOtherNickname;

      if (nicknameChanged && profile) {
        const actorName =
          profile.displayName?.trim() ||
          (profile.username ? `@${profile.username}` : 'Someone');
        const noteText = nextPartnerNick
          ? `${actorName} changed ${otherDisplayName}'s nickname to "${nextPartnerNick}"`
          : `${actorName} cleared ${otherDisplayName}'s nickname`;
        await sendMessage({
          conversation,
          senderId: profile.uid,
          senderName: actorName,
          type: 'system',
          text: noteText,
        });
      }

      notify(
        config.enabled ? 'Love Mode updated' : 'Love Mode turned off',
        config.enabled ? 'love' : 'info'
      );
    } finally {
      setSavingLoveMode(false);
    }
  };

  const addSpecialDate = async () => {
    if (!newReminderTitle.trim() || !newReminderDate) return;
    const next = [
      ...specialDates,
      {
        id: `${Date.now()}`,
        title: newReminderTitle.trim().slice(0, 60),
        date: newReminderDate,
      },
    ];
    setSpecialDates(next);
    setNewReminderTitle('');
    setNewReminderDate('');
    await saveLoveMode({ specialDates: next });
  };

  const handleConfirmBlockAction = async () => {
    if (!profile || !targetBlockUid || !confirmBlockAction || processingBlock) return;
    setProcessingBlock(true);
    try {
      const label = otherProfile?.username
        ? `@${otherProfile.username}`
        : otherDisplayName || 'this contact';
      if (confirmBlockAction === 'block') {
        await blockUser(profile.uid, targetBlockUid);
        notify(`Blocked ${label}. Existing chat history is preserved.`);
        setConfirmBlockAction(null);
        onClose();
      } else {
        await unblockUser(profile.uid, targetBlockUid);
        notify(`Unblocked ${label}`, 'success');
        setConfirmBlockAction(null);
      }
    } catch (err) {
      const msg =
        err instanceof Error &&
        (err.message.includes('yourself') || err.message.includes('Invalid user'))
          ? err.message
          : 'Could not update block setting. Please try again.';
      notify(msg, 'error');
    } finally {
      setProcessingBlock(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!profile || !otherProfile || reportReason.trim().length < 3) return;
    await submitUserReport({
      reporterId: profile.uid,
      reportedUserId: otherProfile.uid,
      reason: reportReason.trim(),
      conversationId: conversation.id,
    });
    setReportReason('');
    setShowReportBox(false);
    notify('Report submitted. Thank you for helping keep VIBE safe.', 'success');
  };

  const friendsNotInGroup = friends
    .map((f) => (f.userA === profile?.uid ? f.userB : f.userA))
    .filter((id) => !conversation.memberIds.includes(id) && !blockedIds.includes(id))
    .map((id) => profilesCache[id])
    .filter((p): p is UserProfile => !!p);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/45 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md h-[90dvh] sm:h-full rounded-t-3xl sm:rounded-none bg-[var(--vibe-surface)] border-t sm:border-t-0 sm:border-l border-[var(--vibe-border)] flex flex-col shadow-2xl"
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 sm:hidden shrink-0" />
        <div className="h-14 sm:h-16 sm:pt-safe px-5 flex items-center justify-between border-b border-[var(--vibe-border)] shrink-0">
          <h3 className="text-base font-bold font-display">Conversation Details</h3>
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
            aria-label="Close details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto touch-scroll p-5 pb-safe space-y-6">
          {/* Profile / Group Header */}
          <div className="flex flex-col items-center text-center">
            <Avatar
              src={conversation.type === 'group' ? conversation.avatarURL : otherProfile?.photoURL}
              name={
                conversation.type === 'group'
                  ? conversation.name
                  : conversation.type === 'self'
                    ? 'Notes to Self'
                    : otherProfile?.displayName || 'Chat'
              }
              size="xl"
              kind={conversation.type === 'self' ? 'self' : conversation.type === 'group' ? 'group' : 'user'}
            />
            <h4 className="mt-3 text-lg font-bold font-display">
              {conversation.type === 'group'
                ? conversation.name
                : conversation.type === 'self'
                  ? 'Notes to Self'
                  : otherProfile?.displayName ||
                    (otherProfile?.username ? `@${otherProfile.username}` : '') ||
                    (isOtherProfileMissing ? 'Account unavailable' : 'Direct Chat')}
            </h4>
            {otherProfile ? (
              <p className="text-xs text-[var(--vibe-text-muted)]">
                @{otherProfile.username}
                {otherProfile.bio ? ` · ${otherProfile.bio}` : ''}
              </p>
            ) : conversation.type === 'direct' ? (
              <p className="text-xs text-[var(--vibe-text-muted)] mt-1 max-w-xs leading-relaxed">
                {isOtherProfileMissing
                  ? `Contact profile${otherUid ? ` (${otherUid.slice(0, 8)}…)` : ''} is currently unavailable. Your chat history remains preserved.`
                  : 'Syncing contact profile...'}
              </p>
            ) : null}
          </div>

          {/* Per-Chat Theme Picker */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Palette className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
                <span>Chat Theme</span>
              </div>
              {conversation.themeId && (
                <button
                  onClick={() => updateConversationSettings(conversation.id, { themeId: '' })}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--vibe-accent)' }}
                >
                  Use Global
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {VIBE_THEMES.map((t) => {
                const active = conversation.themeId === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={async () => {
                      await updateConversationSettings(conversation.id, { themeId: t.id });
                      notify(`Applied ${t.name} theme to this chat`, t.id === 'love' ? 'love' : 'success');
                    }}
                    className={`p-2.5 rounded-2xl border text-left flex items-center gap-2.5 transition cursor-pointer ${
                      active
                        ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                        : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full shrink-0 ring-1 ring-black/10"
                      style={{ backgroundColor: t.previewSwatches[0] }}
                    />
                    <span className="text-xs font-semibold truncate">{t.name}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Special Love Mode Configuration (Direct Chats) */}
          {conversation.type === 'direct' && (
            <section className="rounded-3xl p-4 border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                  <h5 className="text-sm font-bold">Special Love Mode</h5>
                </div>
                <button
                  onClick={async () => {
                    const next = !loveEnabled;
                    setLoveEnabled(next);
                    await saveLoveMode({ enabled: next });
                  }}
                  className={`w-11 h-6 rounded-full transition relative cursor-pointer ${
                    loveEnabled ? 'bg-rose-500' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                  aria-label="Toggle Love Mode"
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      loveEnabled ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              {loveEnabled && (
                <div className="space-y-3 pt-1">
                  {relationshipStart && (
                    <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-white/70 dark:bg-black/25">
                      <span>Relationship counter</span>
                      <strong className="text-rose-600 dark:text-rose-300 tabular-nums">
                        {daysBetween(relationshipStart)} days
                      </strong>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Nickname for {otherDisplayName}
                    </label>
                    <input
                      type="text"
                      value={partnerNickname}
                      onChange={(e) => setPartnerNickname(e.target.value)}
                      placeholder={`e.g. Nickname for ${otherDisplayName}`}
                      maxLength={40}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs"
                    />
                    <p className="text-[11px] text-[var(--vibe-text-muted)] mt-1 leading-relaxed">
                      Changes {otherDisplayName}&apos;s nickname only — your own display name stays unchanged.
                    </p>
                    {myAssignedNickname && (
                      <p className="mt-1.5 text-[11px] px-2.5 py-1.5 rounded-xl bg-white/70 dark:bg-black/25 text-rose-600 dark:text-rose-300 font-medium">
                        {otherDisplayName} calls you &ldquo;{myAssignedNickname}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium mb-1">Together since</label>
                      <input
                        type="date"
                        value={relationshipStart}
                        onChange={(e) => setRelationshipStart(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Anniversary</label>
                      <input
                        type="date"
                        value={anniversaryDate}
                        onChange={(e) => setAnniversaryDate(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs"
                      />
                    </div>
                  </div>

                  <button
                    disabled={savingLoveMode}
                    onClick={() => void saveLoveMode()}
                    className="w-full py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60 transition cursor-pointer"
                  >
                    {savingLoveMode ? 'Saving...' : 'Save Love Mode Settings'}
                  </button>

                  {/* Special Date Reminders */}
                  <div className="pt-2 border-t border-rose-200/70 dark:border-rose-900/40 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <CalendarHeart className="w-3.5 h-3.5 text-rose-500" />
                      <span>Special Date Reminders</span>
                    </div>
                    {specialDates.map((sd) => {
                      const daysLeft = daysUntilNextOccurrence(sd.date);
                      return (
                        <div
                          key={sd.id}
                          className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-white/70 dark:bg-black/25"
                        >
                          <div>
                            <p className="font-semibold">{sd.title}</p>
                            <p className="text-[11px] text-[var(--vibe-text-muted)]">
                              {sd.date}
                              {daysLeft !== null ? ` · in ${daysLeft}d` : ''}
                            </p>
                          </div>
                          <button
                            onClick={async () => {
                              const next = specialDates.filter((d) => d.id !== sd.id);
                              setSpecialDates(next);
                              await saveLoveMode({ specialDates: next });
                            }}
                            className="text-rose-500 p-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newReminderTitle}
                        onChange={(e) => setNewReminderTitle(e.target.value)}
                        placeholder="Event title"
                        className="flex-1 h-9 px-2.5 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs"
                      />
                      <input
                        type="date"
                        value={newReminderDate}
                        onChange={(e) => setNewReminderDate(e.target.value)}
                        className="w-32 h-9 px-2 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs"
                      />
                      <button
                        onClick={addSpecialDate}
                        className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label="Add reminder"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Disappearing Messages */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Timer className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
              <span>Disappearing Messages</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: 'Off', sec: 0 },
                { label: '1 hour', sec: 3600 },
                { label: '24 hours', sec: 86400 },
                { label: '7 days', sec: 604800 },
              ].map((opt) => (
                <button
                  key={opt.sec}
                  onClick={async () => {
                    await updateConversationSettings(conversation.id, {
                      disappearingSeconds: opt.sec,
                    });
                    notify(
                      opt.sec === 0
                        ? 'Disappearing messages turned off'
                        : `New messages will disappear after ${opt.label}`
                    );
                  }}
                  className={`py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    conversation.disappearingSeconds === opt.sec
                      ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                      : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* Group Chat Administration */}
          {conversation.type === 'group' && (
            <section className="space-y-3 pt-2 border-t border-[var(--vibe-border)]">
              <h5 className="text-sm font-semibold">Group Settings & Members</h5>
              {isAdmin && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Group name"
                    maxLength={80}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-xs"
                  />
                  <input
                    type="text"
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    placeholder="Group description"
                    maxLength={240}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-xs"
                  />
                  <button
                    onClick={async () => {
                      await updateConversationSettings(conversation.id, {
                        name: groupName,
                        description: groupDesc,
                      });
                      notify('Group info updated', 'success');
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--vibe-accent)',
                      color: 'var(--vibe-accent-text)',
                    }}
                  >
                    Save Group Info
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {conversation.memberIds.map((uid) => {
                  const member = profilesCache[uid];
                  const memberIsAdmin = conversation.adminIds.includes(uid);
                  return (
                    <div
                      key={uid}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-[var(--vibe-app-bg)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          src={member?.photoURL}
                          name={member?.displayName || 'Member'}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">
                            {member?.displayName || uid}
                          </p>
                          <p className="text-[11px] text-[var(--vibe-text-muted)]">
                            {memberIsAdmin ? 'Admin' : 'Member'}
                          </p>
                        </div>
                      </div>
                      {isAdmin && uid !== profile?.uid && (
                        <button
                          onClick={async () => {
                            await removeGroupMember(conversation.id, uid);
                            notify('Member removed');
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          title="Remove member"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {isAdmin && friendsNotInGroup.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <p className="text-xs font-semibold text-[var(--vibe-text-muted)]">
                    Add friends to group
                  </p>
                  {friendsNotInGroup.map((fr) => (
                    <button
                      key={fr.uid}
                      onClick={async () => {
                        await addGroupMember(conversation.id, fr.uid);
                        notify(`Added ${fr.displayName} to group`, 'success');
                      }}
                      className="w-full p-2.5 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-between text-xs font-medium cursor-pointer"
                    >
                      <span>
                        {fr.displayName} (@{fr.username})
                      </span>
                      <UserPlus className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Privacy & Safety Actions */}
          {conversation.type !== 'self' && (
            <section className="pt-4 border-t border-[var(--vibe-border)] space-y-2">
              {conversation.type === 'direct' && targetBlockUid && (
                <button
                  onClick={() => setConfirmBlockAction(isBlockedByMe ? 'unblock' : 'block')}
                  className={`w-full h-11 px-4 rounded-xl border text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                    isBlockedByMe
                      ? 'border-[var(--vibe-accent)]/40 bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)]'
                      : 'border-[var(--vibe-border)] hover:bg-rose-500/10 text-rose-500'
                  }`}
                >
                  <Ban className="w-4 h-4" />
                  {isBlockedByMe
                    ? `Unblock ${otherProfile?.username ? `@${otherProfile.username}` : otherDisplayName}`
                    : `Block ${otherProfile?.username ? `@${otherProfile.username}` : otherDisplayName}`}
                </button>
              )}
              {otherProfile && (
                <>
                  <button
                    onClick={() => setShowReportBox((s) => !s)}
                    className="w-full h-11 px-4 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                  >
                    <Flag className="w-4 h-4" />
                    Report user
                  </button>
                  {showReportBox && (
                    <div className="p-3 rounded-2xl bg-[var(--vibe-app-bg)] space-y-2">
                      <textarea
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        rows={2}
                        placeholder="Describe what happened..."
                        className="w-full p-2.5 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs"
                      />
                      <button
                        onClick={handleSubmitReport}
                        className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Submit Report
                      </button>
                    </div>
                  )}
                </>
              )}

              <button
                onClick={async () => {
                  if (!profile) return;
                  await deleteConversationForUser(conversation, profile.uid);
                  notify('Conversation deleted');
                  onClose();
                  onDeleted();
                }}
                className="w-full h-11 px-4 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {conversation.type === 'group' ? 'Leave Group' : 'Delete Conversation'}
              </button>
            </section>
          )}
        </div>

        {/* Block / Unblock Confirmation Dialog */}
        {confirmBlockAction && (
          <div
            onClick={() => !processingBlock && setConfirmBlockAction(null)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] p-5 shadow-2xl space-y-3"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-rose-500/12 text-rose-500 flex items-center justify-center shrink-0">
                  <Ban className="w-4 h-4" />
                </div>
                <h4 className="text-base font-bold font-display">
                  {confirmBlockAction === 'block'
                    ? `Block ${otherProfile?.username ? `@${otherProfile.username}` : otherDisplayName}?`
                    : `Unblock ${otherProfile?.username ? `@${otherProfile.username}` : otherDisplayName}?`}
                </h4>
              </div>
              <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed">
                {confirmBlockAction === 'block'
                  ? 'They will not be able to send you messages, calls, friend requests, or notifications. Your existing chat history will remain preserved.'
                  : 'They will once again be able to message and call you on VIBE.'}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={processingBlock}
                  onClick={() => setConfirmBlockAction(null)}
                  className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processingBlock}
                  onClick={() => void handleConfirmBlockAction()}
                  className={`h-10 px-4 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60 ${
                    confirmBlockAction === 'block' ? 'bg-rose-600 hover:bg-rose-700' : ''
                  }`}
                  style={
                    confirmBlockAction === 'unblock'
                      ? { backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }
                      : undefined
                  }
                >
                  {processingBlock
                    ? 'Updating...'
                    : confirmBlockAction === 'block'
                      ? 'Block User'
                      : 'Unblock User'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
