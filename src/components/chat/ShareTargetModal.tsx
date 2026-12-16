import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Search, Send, Share2, X } from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { extractLinksFromText } from '../../lib/links';
import { parseDirectPeerUidFromConvId, sendMessage } from '../../lib/vibeService';
import { Conversation } from '../../types/vibe';
import { Avatar } from '../common/Avatar';
import { LinkPreviewCard } from './LinkPreviewCard';

export const ShareTargetModal: React.FC<{
  sharedText: string;
  onClose: () => void;
  onSentToConversation: (conversationId: string) => void;
}> = ({ sharedText, onClose, onSentToConversation }) => {
  const { profile, conversations, profilesCache, blockedIds, notify } = useVibe();
  const [messageText, setMessageText] = useState(sharedText);
  const [search, setSearch] = useState('');
  const [sendingId, setSendingId] = useState<string | null>(null);

  const parsedLinks = useMemo(() => extractLinksFromText(messageText, 1), [messageText]);

  const availableConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (conv.type === 'direct') {
        const peerId =
          conv.memberIds.find((id) => id !== profile?.uid) ||
          parseDirectPeerUidFromConvId(conv.id, profile?.uid) ||
          '';
        if (peerId && blockedIds.includes(peerId)) return false;
      }
      if (!q) return true;
      if (conv.type === 'self') return 'notes to self'.includes(q);
      if (conv.type === 'group') return conv.name.toLowerCase().includes(q);
      const peerId =
        conv.memberIds.find((id) => id !== profile?.uid) ||
        parseDirectPeerUidFromConvId(conv.id, profile?.uid) ||
        '';
      const peer = peerId ? profilesCache[peerId] : undefined;
      return Boolean(
        peer?.displayName.toLowerCase().includes(q) || peer?.username.toLowerCase().includes(q)
      );
    });
  }, [conversations, blockedIds, profile?.uid, profilesCache, search]);

  const getConvLabel = (conv: Conversation): { title: string; subtitle: string; photoURL?: string } => {
    if (conv.type === 'self') {
      return { title: 'Notes to Self', subtitle: 'Private saved space' };
    }
    if (conv.type === 'group') {
      return {
        title: conv.name || 'Group Chat',
        subtitle: `${conv.memberIds.length} members`,
        photoURL: conv.avatarURL,
      };
    }
    const peerId =
      conv.memberIds.find((id) => id !== profile?.uid) ||
      parseDirectPeerUidFromConvId(conv.id, profile?.uid) ||
      '';
    const peer = peerId ? profilesCache[peerId] : undefined;
    return {
      title: peer?.displayName || (peer?.username ? `@${peer.username}` : 'Direct Chat'),
      subtitle: peer?.username ? `@${peer.username}` : 'VIBE friend',
      photoURL: peer?.photoURL,
    };
  };

  const handleSendTo = async (conv: Conversation) => {
    if (!profile || sendingId) return;
    const clean = messageText.trim();
    if (!clean) {
      notify('Enter a link or message to send.', 'error');
      return;
    }
    setSendingId(conv.id);
    try {
      await sendMessage({
        conversation: conv,
        senderId: profile.uid,
        senderName: profile.displayName,
        type: 'text',
        text: clean,
      });
      notify('Shared to chat', 'success');
      onSentToConversation(conv.id);
    } catch {
      notify('Could not share link to this conversation.', 'error');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div
      onClick={() => !sendingId && onClose()}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--vibe-surface)] border-t sm:border border-[var(--vibe-border)] p-5 pb-safe shadow-2xl space-y-4 max-h-[88dvh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center"
              style={{
                backgroundColor: 'var(--vibe-accent-soft)',
                color: 'var(--vibe-accent)',
              }}
            >
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold font-display">Share to VIBE</h3>
              <p className="text-[11px] text-[var(--vibe-text-muted)]">
                Pick a conversation to send this link
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(sendingId)}
            onClick={onClose}
            className="w-9 h-9 rounded-full hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Editable shared text & live link preview */}
        <div className="space-y-2 shrink-0">
          <textarea
            rows={2}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            maxLength={4000}
            className="w-full rounded-2xl px-3.5 py-2.5 text-sm bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] border border-[var(--vibe-border)] focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)] resize-none"
            placeholder="Shared link or message..."
          />
          {parsedLinks[0] && (
            <div className="flex items-center gap-2 text-[11px] text-[var(--vibe-text-muted)] px-1">
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{parsedLinks[0].url}</span>
            </div>
          )}
          {parsedLinks[0] && <LinkPreviewCard link={parsedLinks[0]} compact />}
        </div>

        {/* Search chats */}
        <div className="relative shrink-0">
          <Search className="w-4 h-4 text-[var(--vibe-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full h-10 pl-10 pr-3 rounded-2xl text-sm bg-[var(--vibe-surface-elevated)] border border-[var(--vibe-border)] focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
          />
        </div>

        {/* Conversations List */}
        <div className="flex-1 min-h-0 overflow-y-auto touch-scroll space-y-1">
          {availableConversations.length === 0 ? (
            <p className="text-xs text-[var(--vibe-text-muted)] text-center py-6">
              No matching conversations available.
            </p>
          ) : (
            availableConversations.map((conv) => {
              const info = getConvLabel(conv);
              const isSending = sendingId === conv.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  disabled={Boolean(sendingId)}
                  onClick={() => void handleSendTo(conv)}
                  className="w-full p-2.5 rounded-2xl hover:bg-[var(--vibe-surface-elevated)] active:scale-[0.99] transition flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={info.photoURL}
                      name={info.title}
                      size="sm"
                      kind={conv.type === 'self' ? 'self' : conv.type === 'group' ? 'group' : 'user'}
                    />
                    <div className="text-left min-w-0">
                      <p className="text-sm font-semibold truncate">{info.title}</p>
                      <p className="text-[11px] text-[var(--vibe-text-muted)] truncate">
                        {info.subtitle}
                      </p>
                    </div>
                  </div>
                  <span
                    className="h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    style={{
                      backgroundColor: 'var(--vibe-accent)',
                      color: 'var(--vibe-accent-text)',
                    }}
                  >
                    {isSending ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                    {isSending ? 'Sending...' : 'Send'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
