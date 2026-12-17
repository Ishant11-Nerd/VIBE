import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  Award,
  Check,
  Copy,
  Link2,
  MessageCircle,
  Search,
  Share2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { formatLastSeen, isUserActuallyOnline } from '../../lib/dateUtils';
import { db } from '../../lib/firebase';
import {
  lookupUserByUsername,
  openOrCreateDirectConversation,
  removeFriend,
  respondToFriendRequest,
  sendFriendRequest,
} from '../../lib/vibeService';
import { ReferralRecord, UserProfile } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface FriendsViewProps {
  onOpenChat: (conversationId: string) => void;
}

type FriendsSubTab = 'friends' | 'discover';

const PUBLIC_INVITE_ORIGIN = 'https://ishant11-nerd.github.io/VIBE';

function getPublicInviteOrigin(): string {
  const envOrigin = (import.meta.env.VITE_WEB_AUTH_URL as string | undefined)?.trim();
  if (
    envOrigin &&
    /^https:\/\/(?!localhost\b|127\.0\.0\.1\b|ais-pre-)/i.test(envOrigin)
  ) {
    return envOrigin.replace(/\/+$/, '');
  }
  return PUBLIC_INVITE_ORIGIN;
}

export const FriendsView: React.FC<FriendsViewProps> = ({ onOpenChat }) => {
  const {
    profile,
    friends,
    profilesCache,
    missingProfileUids,
    ensureProfilesLoaded,
    presenceNow,
    incomingRequests,
    outgoingRequests,
    referrals,
    blockedIds,
    notify,
    inviteUsername,
    clearInviteUsername,
  } = useVibe();

  const [activeSubTab, setActiveSubTab] = useState<FriendsSubTab>(() =>
    inviteUsername ? 'discover' : 'friends'
  );
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<UserProfile | null>(null);
  const [searchNotFound, setSearchNotFound] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [inviteProfile, setInviteProfile] = useState<UserProfile | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteNotFound, setInviteNotFound] = useState(false);
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [myReferral, setMyReferral] = useState<ReferralRecord | null>(null);

  const inviteUrl = profile
    ? `${getPublicInviteOrigin()}/?invite=${encodeURIComponent(profile.username)}`
    : '';

  useEffect(() => {
    if (inviteUsername && profile && inviteUsername !== profile.username) {
      setActiveSubTab('discover');
    }
  }, [inviteUsername, profile]);

  useEffect(() => {
    if (!profile?.uid) {
      setMyReferral(null);
      return;
    }
    let cancelled = false;
    void getDoc(doc(db, 'referrals', profile.uid))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setMyReferral({ id: snap.id, ...(snap.data() as Omit<ReferralRecord, 'id'>) });
        } else {
          setMyReferral(null);
        }
      })
      .catch(() => {
        if (!cancelled) setMyReferral(null);
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.uid]);

  useEffect(() => {
    if (!inviteUsername || !profile) {
      setInviteProfile(null);
      setInviteNotFound(false);
      return;
    }
    if (inviteUsername === profile.username) {
      clearInviteUsername();
      return;
    }
    let cancelled = false;
    setInviteLoading(true);
    setInviteNotFound(false);
    setInviteProfile(null);
    void lookupUserByUsername(inviteUsername)
      .then((found) => {
        if (cancelled) return;
        if (found) {
          setInviteProfile(found);
        } else {
          setInviteNotFound(true);
        }
      })
      .catch(() => {
        if (!cancelled) setInviteNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setInviteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inviteUsername, profile?.username, clearInviteUsername]);

  const friendEntries = friends
    .map((f) => {
      const otherUid = f.userA === profile?.uid ? f.userB : f.userA;
      return {
        friendshipId: f.id,
        otherUid,
        otherProfile: profilesCache[otherUid] || null,
        isMissing: Boolean(otherUid && missingProfileUids[otherUid] && !profilesCache[otherUid]),
      };
    })
    .filter((entry) => entry.otherUid && !blockedIds.includes(entry.otherUid));

  useEffect(() => {
    const unresolved = friendEntries
      .filter((e) => !e.otherProfile && !e.isMissing)
      .map((e) => e.otherUid);
    if (unresolved.length > 0) {
      void ensureProfilesLoaded(unresolved);
    }
  }, [friends, profilesCache, missingProfileUids, ensureProfilesLoaded]);

  const runLookup = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchNotFound(false);
    setSearchResult(null);
    try {
      const found = await lookupUserByUsername(trimmed);
      if (found) {
        setSearchResult(found);
      } else {
        setSearchNotFound(true);
      }
    } catch {
      notify('Could not search username right now.', 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(queryText);
  };

  const handleSendRequest = async (target: UserProfile) => {
    if (!profile) return;
    setSendingUid(target.uid);
    try {
      const outcome = await sendFriendRequest(profile, target);
      if (outcome === 'accepted') {
        notify(`You and @${target.username} are now friends`, 'success');
      } else {
        notify(`Friend request sent to @${target.username}`, 'success');
      }
      if (inviteUsername === target.username) clearInviteUsername();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not send request.', 'error');
    } finally {
      setSendingUid(null);
    }
  };

  const handleAcceptIncoming = async (targetUid: string, targetUsername: string) => {
    const req = incomingRequests.find((r) => r.fromUid === targetUid);
    if (!req) return;
    setSendingUid(targetUid);
    try {
      await respondToFriendRequest(req, 'accepted');
      notify(`You and @${targetUsername} are now friends`, 'success');
      if (inviteUsername === targetUsername) clearInviteUsername();
    } catch {
      notify('Could not accept friend request.', 'error');
    } finally {
      setSendingUid(null);
    }
  };

  const handleStartDirectChat = async (target: UserProfile) => {
    if (!profile) return;
    try {
      const convId = await openOrCreateDirectConversation(profile, target);
      if (inviteUsername === target.username) clearInviteUsername();
      onOpenChat(convId);
    } catch {
      notify('Could not open conversation.', 'error');
    }
  };

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      notify('Invite link copied to clipboard', 'success');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      notify('Copy failed — share your @username directly.', 'error');
    }
  };

  const handleCopyCode = async () => {
    if (!profile?.username) return;
    try {
      await navigator.clipboard.writeText(`@${profile.username}`);
      setCopiedCode(true);
      notify(`Copied @${profile.username}`, 'success');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      notify('Copy failed — share your @username directly.', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (!inviteUrl || !profile) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join me on VIBE',
          text: `Add me on VIBE (@${profile.username})`,
          url: inviteUrl,
        });
      } catch {
        // User dismissed share sheet
      }
    } else {
      await handleCopyInvite();
    }
  };

  const isAlreadyFriend = (uid: string) => friends.some((f) => f.uids.includes(uid));
  const getIncomingRequestFrom = (uid: string) => incomingRequests.find((r) => r.fromUid === uid);
  const hasOutgoingRequestTo = (uid: string) => outgoingRequests.some((r) => r.toUid === uid);

  const renderUserActions = (target: UserProfile) => {
    if (!profile) return null;
    if (target.uid === profile.uid) {
      return <span className="text-xs text-[var(--vibe-text-muted)]">You</span>;
    }
    if (blockedIds.includes(target.uid)) {
      return (
        <span className="h-9 px-3 rounded-xl bg-rose-500/12 text-rose-500 text-xs font-semibold inline-flex items-center">
          Blocked
        </span>
      );
    }
    if (isAlreadyFriend(target.uid)) {
      return (
        <button
          type="button"
          onClick={() => void handleStartDirectChat(target)}
          className="h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--vibe-accent)',
            color: 'var(--vibe-accent-text)',
          }}
        >
          <MessageCircle className="w-3.5 h-3.5" />
          Message
        </button>
      );
    }
    if (getIncomingRequestFrom(target.uid)) {
      return (
        <button
          type="button"
          disabled={sendingUid === target.uid}
          onClick={() => void handleAcceptIncoming(target.uid, target.username)}
          className="h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          style={{
            backgroundColor: 'var(--vibe-accent)',
            color: 'var(--vibe-accent-text)',
          }}
        >
          <Check className="w-3.5 h-3.5" />
          Accept Request
        </button>
      );
    }
    if (hasOutgoingRequestTo(target.uid)) {
      return (
        <span className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold text-[var(--vibe-text-muted)] inline-flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" />
          Request Sent
        </span>
      );
    }
    return (
      <>
        <button
          type="button"
          disabled={sendingUid === target.uid}
          onClick={() => void handleSendRequest(target)}
          className="h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          style={{
            backgroundColor: 'var(--vibe-accent)',
            color: 'var(--vibe-accent-text)',
          }}
        >
          <UserPlus className="w-3.5 h-3.5" />
          {sendingUid === target.uid ? 'Sending...' : 'Add Friend'}
        </button>
        {target.whoCanMessage === 'everyone' && (
          <button
            type="button"
            onClick={() => void handleStartDirectChat(target)}
            className="h-9 px-2.5 rounded-xl text-xs font-medium border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
          >
            Chat
          </button>
        )}
      </>
    );
  };

  const searchResultOnline = isUserActuallyOnline(searchResult, presenceNow);
  const inviteProfileOnline = isUserActuallyOnline(inviteProfile, presenceNow);

  return (
    <div className="h-full w-full overflow-y-auto overflow-x-hidden px-3.5 sm:px-8 py-5 sm:py-6 max-w-4xl mx-auto space-y-6 pb-24 lg:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold font-display tracking-tight">Friends</h1>
          <p className="text-sm text-[var(--vibe-text-muted)] mt-1">
            {activeSubTab === 'friends'
              ? 'Message your circle and manage incoming friend requests.'
              : 'Find friends by username, share your invite link, and track referrals.'}
          </p>
        </div>

        {/* Dedicated 2-Tab Navigation */}
        <div
          role="tablist"
          aria-label="Friends sections"
          className="inline-grid grid-cols-2 p-1 rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'friends'}
            onClick={() => setActiveSubTab('friends')}
            className={`h-10 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeSubTab === 'friends'
                ? 'shadow-sm'
                : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
            }`}
            style={
              activeSubTab === 'friends'
                ? {
                    backgroundColor: 'var(--vibe-accent)',
                    color: 'var(--vibe-accent-text)',
                  }
                : undefined
            }
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Friends</span>
            {(friendEntries.length > 0 || incomingRequests.length > 0) && (
              <span
                className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${
                  activeSubTab === 'friends'
                    ? 'bg-black/20 text-current'
                    : 'bg-[var(--vibe-surface-elevated)] text-[var(--vibe-text)]'
                }`}
              >
                {incomingRequests.length > 0 ? incomingRequests.length : friendEntries.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'discover'}
            onClick={() => setActiveSubTab('discover')}
            className={`h-10 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeSubTab === 'discover'
                ? 'shadow-sm'
                : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
            }`}
            style={
              activeSubTab === 'discover'
                ? {
                    backgroundColor: 'var(--vibe-accent)',
                    color: 'var(--vibe-accent-text)',
                  }
                : undefined
            }
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Add Friends &amp; Referrals</span>
            {referrals.length > 0 && (
              <span
                className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${
                  activeSubTab === 'discover'
                    ? 'bg-black/20 text-current'
                    : 'bg-[var(--vibe-surface-elevated)] text-[var(--vibe-text)]'
                }`}
              >
                {referrals.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: FRIENDS & INCOMING REQUESTS */}
      {activeSubTab === 'friends' && (
        <div className="space-y-6">
          {incomingRequests.length > 0 && (
            <section className="min-w-0">
              <h2 className="text-sm font-semibold mb-3">
                Incoming Requests · {incomingRequests.length}
              </h2>
              <div className="rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] divide-y divide-[var(--vibe-border)] overflow-hidden">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-3.5 sm:p-4 flex items-center justify-between gap-2.5 min-w-0"
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <Avatar src={req.fromPhotoURL} name={req.fromDisplayName} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{req.fromDisplayName}</p>
                        <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                          @{req.fromUsername} wants to connect
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      <button
                        onClick={async () => {
                          await respondToFriendRequest(req, 'accepted');
                          notify(`You and @${req.fromUsername} are now friends`, 'success');
                        }}
                        className="h-10 px-3 sm:px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--vibe-accent)',
                          color: 'var(--vibe-accent-text)',
                        }}
                      >
                        <Check className="w-4 h-4" />
                        Accept
                      </button>
                      <button
                        onClick={async () => {
                          await respondToFriendRequest(req, 'declined');
                          notify('Request declined');
                        }}
                        className="h-10 w-10 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                        aria-label="Decline request"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="min-w-0">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold">Your Circle · {friendEntries.length}</h2>
              <button
                type="button"
                onClick={() => setActiveSubTab('discover')}
                className="text-xs font-semibold hover:underline cursor-pointer"
                style={{ color: 'var(--vibe-accent)' }}
              >
                + Add friends or invite
              </button>
            </div>

            {friendEntries.length === 0 ? (
              <div className="rounded-3xl p-8 sm:p-10 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-center">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3"
                  style={{
                    backgroundColor: 'var(--vibe-accent-soft)',
                    color: 'var(--vibe-accent)',
                  }}
                >
                  <Users className="w-6 h-6" />
                </div>
                <h3 className="text-base font-semibold">No friends added yet</h3>
                <p className="mt-1 text-sm text-[var(--vibe-text-muted)] max-w-sm mx-auto">
                  Search a friend&rsquo;s @username or share your personal VIBE invite link to start
                  messaging.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('discover')}
                  className="mt-5 h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--vibe-accent)',
                    color: 'var(--vibe-accent-text)',
                  }}
                >
                  <UserPlus className="w-4 h-4" />
                  Find Friends &amp; Share Invite
                </button>
              </div>
            ) : (
              <div className="rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] divide-y divide-[var(--vibe-border)] overflow-hidden">
                {friendEntries.map(({ friendshipId, otherUid, otherProfile, isMissing }) => {
                  const online = isUserActuallyOnline(otherProfile, presenceNow);
                  const displayTitle = otherProfile
                    ? otherProfile.displayName
                    : isMissing
                      ? 'Account unavailable'
                      : 'Loading contact...';

                  return (
                    <div
                      key={friendshipId}
                      className="p-3.5 sm:p-4 flex items-center justify-between gap-2.5 min-w-0"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={otherProfile?.photoURL}
                          name={displayTitle}
                          isOnline={online}
                          showOnlineDot={!!otherProfile}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{displayTitle}</p>
                          {otherProfile ? (
                            <>
                              <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                                @{otherProfile.username}
                                {online
                                  ? ' · Online'
                                  : otherProfile.showLastSeen
                                    ? ` · Last seen ${formatLastSeen(otherProfile.lastSeen, presenceNow)}`
                                    : ''}
                              </p>
                              {otherProfile.bio && (
                                <p className="text-xs text-[var(--vibe-text-muted)] truncate mt-0.5">
                                  {otherProfile.bio}
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                              {isMissing
                                ? 'Profile unavailable on VIBE'
                                : 'Syncing contact details...'}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {otherProfile ? (
                          <button
                            onClick={() => void handleStartDirectChat(otherProfile)}
                            className="h-10 px-3 sm:px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--vibe-accent)',
                              color: 'var(--vibe-accent-text)',
                            }}
                          >
                            <MessageCircle className="w-4 h-4" />
                            Chat
                          </button>
                        ) : !isMissing ? (
                          <button
                            type="button"
                            onClick={() => void ensureProfilesLoaded([otherUid], true)}
                            className="h-10 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                          >
                            Retry
                          </button>
                        ) : null}

                        <button
                          onClick={async () => {
                            if (!profile) return;
                            await removeFriend(profile.uid, otherUid);
                            notify(
                              otherProfile
                                ? `Removed @${otherProfile.username} from friends`
                                : 'Friend connection removed'
                            );
                          }}
                          className="h-10 w-10 rounded-xl border border-[var(--vibe-border)] hover:bg-rose-500/10 hover:text-rose-500 flex items-center justify-center transition cursor-pointer"
                          title="Remove friend"
                          aria-label={`Remove ${displayTitle}`}
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: ADD FRIENDS, INVITE LINKS & REFERRALS */}
      {activeSubTab === 'discover' && (
        <div className="space-y-6">
          {/* Active Invite Link Banner */}
          {inviteUsername && profile && inviteUsername !== profile.username && (
            <section
              className="rounded-3xl p-4 sm:p-5 border shadow-sm space-y-3"
              style={{
                backgroundColor: 'var(--vibe-surface)',
                borderColor: 'var(--vibe-accent)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className="flex items-center gap-2 text-xs font-bold"
                  style={{ color: 'var(--vibe-accent)' }}
                >
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Friend Invite Link</span>
                </div>
                <button
                  type="button"
                  onClick={clearInviteUsername}
                  className="w-8 h-8 rounded-lg hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center text-[var(--vibe-text-muted)] cursor-pointer"
                  aria-label="Dismiss invite"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {inviteLoading ? (
                <p className="text-xs text-[var(--vibe-text-muted)]">
                  Finding @{inviteUsername}...
                </p>
              ) : inviteProfile ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={inviteProfile.photoURL}
                      name={inviteProfile.displayName}
                      isOnline={inviteProfileOnline && !blockedIds.includes(inviteProfile.uid)}
                      showOnlineDot={!blockedIds.includes(inviteProfile.uid)}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{inviteProfile.displayName}</p>
                      <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                        @{inviteProfile.username} invited you to connect on VIBE
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {renderUserActions(inviteProfile)}
                  </div>
                </div>
              ) : inviteNotFound ? (
                <p className="text-xs text-[var(--vibe-text-muted)]">
                  Could not find an account for <strong>@{inviteUsername}</strong>. Double-check
                  the invite link or search their exact handle below.
                </p>
              ) : null}
            </section>
          )}

          {/* Add by @username + Share Invite Link */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            <div className="min-w-0 rounded-3xl p-4 sm:p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)]">
              <h2 className="text-sm font-semibold">Find by @username or invite link</h2>
              <form onSubmit={handleSearch} className="mt-3 flex items-center gap-2 min-w-0">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)] pointer-events-none" />
                  <input
                    type="text"
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder="Enter @username or paste invite URL"
                    className="w-full min-w-0 h-11 pl-9 pr-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !queryText.trim()}
                  className="h-11 px-3.5 sm:px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--vibe-accent)',
                    color: 'var(--vibe-accent-text)',
                  }}
                >
                  {searching ? 'Finding...' : 'Search'}
                </button>
              </form>

              {searchNotFound && (
                <p className="mt-3 text-xs text-[var(--vibe-text-muted)] break-words">
                  No account found for &ldquo;{queryText}&rdquo;. Ask them for their exact VIBE
                  handle or invite link.
                </p>
              )}

              {searchResult && profile && (
                <div className="mt-4 pt-4 border-t border-[var(--vibe-border)] flex items-center justify-between gap-2.5 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={searchResult.photoURL}
                      name={searchResult.displayName}
                      isOnline={searchResultOnline && !blockedIds.includes(searchResult.uid)}
                      showOnlineDot={!blockedIds.includes(searchResult.uid)}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{searchResult.displayName}</p>
                      <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                        @{searchResult.username}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {renderUserActions(searchResult)}
                  </div>
                </div>
              )}
            </div>

            <div className="min-w-0 rounded-3xl p-4 sm:p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex flex-col justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
                    <h2 className="text-sm font-semibold">Your invite link &amp; code</h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                  >
                    {copiedCode ? 'Copied @handle' : `Copy @${profile?.username || ''}`}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-[var(--vibe-text-muted)] leading-relaxed break-words">
                  Share your link so friends can open VIBE directly or download the app and auto-add{' '}
                  <strong className="text-[var(--vibe-text)]">@{profile?.username}</strong>.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                <div className="w-full sm:flex-1 min-w-0 truncate px-3 py-2.5 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-xs text-[var(--vibe-text-muted)] font-mono">
                  {inviteUrl}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedLink ? 'Copied' : 'Copy Link'}
                  </button>
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="h-10 px-3.5 sm:w-10 sm:px-0 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--vibe-accent)',
                      color: 'var(--vibe-accent-text)',
                    }}
                    aria-label="Share invite link"
                  >
                    <Share2 className="w-4 h-4" />
                    <span className="sm:hidden">Share</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Sent Outgoing Requests */}
          {outgoingRequests.length > 0 && (
            <section className="min-w-0">
              <h2 className="text-sm font-semibold mb-3 text-[var(--vibe-text-muted)]">
                Sent Requests · {outgoingRequests.length}
              </h2>
              <div className="rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] divide-y divide-[var(--vibe-border)] overflow-hidden">
                {outgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-3.5 sm:p-4 flex items-center justify-between gap-3 min-w-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{req.toDisplayName}</p>
                      <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                        @{req.toUsername} · Pending approval
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Referrals Summary & History */}
          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
                <h2 className="text-sm font-semibold">Your Referrals · {referrals.length}</h2>
              </div>
              {myReferral && (
                <span className="text-xs text-[var(--vibe-text-muted)] truncate">
                  Joined via <strong>@{myReferral.referrerUsername}</strong>
                </span>
              )}
            </div>

            {referrals.length === 0 ? (
              <div className="rounded-3xl p-6 sm:p-7 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-center">
                <p className="text-sm font-semibold">No referrals recorded yet</p>
                <p className="mt-1 text-xs text-[var(--vibe-text-muted)] max-w-md mx-auto leading-relaxed">
                  When someone installs VIBE and creates an account using your invite link or{' '}
                  <strong>@{profile?.username}</strong> invite code, they appear here and can connect
                  with you automatically.
                </p>
              </div>
            ) : (
              <div className="rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] divide-y divide-[var(--vibe-border)] overflow-hidden">
                {referrals.map((ref) => {
                  const livePeer = profilesCache[ref.invitedUid];
                  const displayName = livePeer?.displayName || ref.invitedDisplayName || ref.invitedUsername;
                  const username = livePeer?.username || ref.invitedUsername;
                  const photoURL = livePeer ? livePeer.photoURL : ref.invitedPhotoURL;
                  return (
                    <div
                      key={ref.id}
                      className="p-3.5 sm:p-4 flex items-center justify-between gap-3 min-w-0"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={photoURL} name={displayName} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{displayName}</p>
                          <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                            @{username} ·{' '}
                            {ref.source === 'invite_link' ? 'Joined via link' : 'Joined via code'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {livePeer ? (
                          renderUserActions(livePeer)
                        ) : (
                          <span className="text-xs text-[var(--vibe-text-muted)]">Joined</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
