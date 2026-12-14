import { Timestamp } from 'firebase/firestore';

export const VIBE_LIMITS = {
  ID_MAX: 128,
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 50,
  BIO_MAX: 180,
  URL_MAX: 1000,
  MEDIA_URL_MAX: 2000,
  CHAT_NAME_MAX: 80,
  CHAT_DESC_MAX: 240,
  MESSAGE_TEXT_MAX: 4000,
  PREVIEW_TEXT_MAX: 300,
  MEMORY_TITLE_MAX: 120,
  MEMORY_NOTE_MAX: 1000,
  STATUS_TEXT_MAX: 500,
  REPORT_REASON_MAX: 500,
  MAX_GROUP_MEMBERS: 50,
  MAX_GROUP_ADMINS: 10,
  MAX_BLOCKED_USERS: 100,
  MAX_SPECIAL_DATES: 20,
} as const;

export const VIBE_PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  USERNAME: /^[a-z0-9_]{3,24}$/,
} as const;

export type ThemeId =
  | 'default'
  | 'love'
  | 'midnight'
  | 'ocean'
  | 'sunset'
  | 'forest'
  | 'lavender'
  | 'minimal'
  | 'cyberpunk'
  | 'custom';

export type FontFamilyId = 'jakarta' | 'dm' | 'manrope' | 'fraunces' | 'jetbrains';

export type FontSizeScale = 'sm' | 'md' | 'lg' | 'xl';

export type ColorMode = 'light' | 'dark' | 'system';
export type ResolvedColorMode = 'light' | 'dark';

export interface CustomThemeTokens {
  appBg: string;
  surface?: string;
  chatBg: string;
  myBubble: string;
  theirBubble: string;
  myBubbleText?: string;
  theirBubbleText?: string;
  accent: string;
  text: string;
  mutedText?: string;
  inputBg?: string;
  inputText?: string;
  navBg?: string;
  headerBg?: string;
  headerText?: string;
  buttonBg?: string;
  buttonText?: string;
  iconColor?: string;
  borderColor?: string;
  cardBg?: string;
  onlineColor?: string;
  wallpaper: string;
}

export interface CustomThemeConfig extends CustomThemeTokens {
  lightOverrides?: Partial<CustomThemeTokens>;
  darkOverrides?: Partial<CustomThemeTokens>;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  photoURL: string;
  bio: string;
  isOnline: boolean;
  lastSeen?: Timestamp | null;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  showReadReceipts: boolean;
  whoCanMessage: 'everyone' | 'friends';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserPrivateSettings {
  ownerId: string;
  email: string;
  activeThemeId: ThemeId;
  mode: ColorMode;
  fontFamily: FontFamilyId;
  fontSize?: FontSizeScale;
  homeEffectsEnabled?: boolean;
  customTheme?: CustomThemeConfig;
  notificationsEnabled: boolean;
  showMessagePreview: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  loveSoundEnabled: boolean;
  floatingHeartsEnabled: boolean;
  fcmToken?: string;
  blockedUserIds: string[];
  updatedAt?: Timestamp | null;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromUsername: string;
  fromDisplayName: string;
  fromPhotoURL: string;
  toUsername: string;
  toDisplayName: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Friendship {
  id: string;
  uids: string[];
  userA: string;
  userB: string;
  createdAt?: Timestamp | null;
}

export interface SpecialDateReminder {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
}

export interface LoveModeConfig {
  enabled: boolean;
  relationshipStartDate: string; // YYYY-MM-DD
  anniversaryDate: string; // YYYY-MM-DD
  partnerNickname: string;
  myNickname: string;
  specialDates: SpecialDateReminder[];
}

export type MessageType = 'text' | 'image' | 'video' | 'file' | 'voice' | 'love';
export type MessageEffect = 'none' | 'hearts' | 'confetti' | 'sparkle' | 'love_burst';

export interface Conversation {
  id: string;
  type: 'direct' | 'group' | 'self';
  memberIds: string[];
  adminIds: string[];
  createdBy: string;
  name: string;
  description: string;
  avatarURL: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageType: MessageType;
  lastMessageAt?: Timestamp | null;
  disappearingSeconds: number;
  themeId: string;
  loveMode?: LoveModeConfig;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ConversationMember {
  uid: string;
  role: 'admin' | 'member';
  pinned: boolean;
  archived: boolean;
  muted: boolean;
  unreadCount: number;
  isTyping: boolean;
  typingUpdatedAt?: Timestamp | null;
  lastReadAt?: Timestamp | null;
  joinedAt?: Timestamp | null;
}

export interface MessageReplyPreview {
  messageId: string;
  senderName: string;
  text: string;
  type: MessageType;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string;
  mediaURL: string;
  mediaName: string;
  mediaSize: number;
  mediaMime: string;
  mediaDuration: number;
  replyTo?: MessageReplyPreview | null;
  forwarded: boolean;
  edited: boolean;
  deleted: boolean;
  reactions: Record<string, string[]>;
  readBy: string[];
  deliveredTo: string[];
  effect: MessageEffect;
  expiresAt?: Timestamp | null;
  scheduledFor?: Timestamp | null;
  status: 'sent' | 'scheduled' | 'cancelled';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  // Client-only optimistic flag
  _optimistic?: boolean;
}

export interface StarredMessage {
  id: string;
  ownerId: string;
  conversationId: string;
  messageId: string;
  senderName: string;
  text: string;
  type: MessageType;
  mediaURL: string;
  starredAt?: Timestamp | null;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  sharedWith: string[];
  conversationId: string;
  title: string;
  note: string;
  date: string;
  mediaURL: string;
  kind: 'photo' | 'message' | 'milestone';
  createdAt?: Timestamp | null;
}

export interface DailyStatus {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoURL: string;
  type: 'text' | 'image' | 'video';
  text: string;
  bgColor: string;
  mediaURL: string;
  privacy: 'everyone' | 'friends' | 'only_me';
  visibleTo: string[];
  viewedBy: string[];
  createdAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
}

export interface StatusViewRecord {
  viewerId: string;
  displayName: string;
  username: string;
  photoURL: string;
  viewedAt?: Timestamp | null;
}

export interface CallSession {
  id: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  callerName: string;
  callerPhotoURL: string;
  kind: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
  offer?: { type: RTCSdpType; sdp: string } | null;
  answer?: { type: RTCSdpType; sdp: string } | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type NavTab = 'chats' | 'friends' | 'memories' | 'settings';
