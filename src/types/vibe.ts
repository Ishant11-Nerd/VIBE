import { Timestamp } from 'firebase/firestore';
import type { QuickReactionCategoryId } from '../lib/quickReactions';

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

export type FontFamilyId =
  | 'jakarta'
  | 'dm'
  | 'manrope'
  | 'noto'
  | 'outfit'
  | 'bricolage'
  | 'fraunces'
  | 'lora'
  | 'jetbrains';

export type FontSizeScale = 'sm' | 'md' | 'lg' | 'xl';
export type ColorMode = 'light' | 'dark' | 'system';
export type ResolvedColorMode = 'light' | 'dark';
export type NavTab = 'chats' | 'friends' | 'memories' | 'settings';

export type FontWeightOption = '400' | '500' | '600' | '700';

export interface TypographyConfig {
  bodyFont: FontFamilyId;
  headingFont: FontFamilyId;
  messageFont: FontFamilyId;
  fontSizePreset: FontSizeScale;
  /** Fine-grained root scale percentage (85 - 135, default 100) */
  baseScale: number;
  bodyWeight: FontWeightOption;
  lineHeight: number; // 1.25 - 1.9
  letterSpacing: number; // -0.02 to 0.08 (em)
  respectSystemFont: boolean;
  // Messaging-specific typography controls
  sentMsgSize: number; // px (12 - 24)
  recvMsgSize: number; // px (12 - 24)
  msgLineHeight: number; // 1.2 - 1.85
  msgLetterSpacing: number; // -0.02 to 0.06 (em)
  msgTimestampSize: number; // px (9 - 14)
  replyTextSize: number; // px (10 - 16)
  chatHeaderSize: number; // px (13 - 22)
  composerSize: number; // px (13 - 20)
  voiceLabelSize: number; // px (10 - 15)
}

export interface CustomThemeTokens {
  // Global Application
  appBg: string;
  secondaryBg: string;
  surface: string;
  surfaceElevated: string;
  cardBg: string;
  headerBg: string;
  headerText: string;
  navBg: string;
  sidebarBg: string;
  navActiveColor: string;
  navInactiveColor: string;
  searchBg: string;
  dialogBg: string;
  border: string;
  accent: string;
  accentText: string;
  buttonBg: string;
  buttonText: string;
  fabBg: string;
  fabText: string;
  iconColor: string;
  text: string;
  textMuted: string;
  inputBg: string;
  inputText: string;
  scrollbarThumb: string;

  // Messaging
  chatBg: string;
  bubbleMe: string;
  bubbleMeText: string;
  bubbleThem: string;
  bubbleThemText: string;
  timestampColor: string;
  replyBg: string;
  replyBorder: string;
  reactionBg: string;
  voiceBg: string;
  voiceWaveColor: string;
  mediaBg: string;
  fileCardBg: string;
  composerBg: string;
  sendBtnBg: string;
  sendBtnText: string;
  typingColor: string;
  readReceiptColor: string;
}

export interface CustomThemeConfig extends Partial<CustomThemeTokens> {
  // Legacy required core fields preserved for backward compatibility
  appBg: string;
  surface: string;
  chatBg: string;
  bubbleMe: string;
  bubbleMeText: string;
  bubbleThem: string;
  bubbleThemText: string;
  accent: string;
  text: string;
  wallpaper: string;
  wallpaperOpacity: number;
  /** Independent Light-mode token overrides so switching modes never destroys user colors */
  lightOverrides?: Partial<CustomThemeTokens>;
  /** Independent Dark-mode token overrides so switching modes never destroys user colors */
  darkOverrides?: Partial<CustomThemeTokens>;
}

export interface SavedCustomTheme {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  config: CustomThemeConfig;
}

export interface CustomColorPalette {
  id: string;
  name: string;
  colors: string[];
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  photoURL: string;
  bio: string;
  isOnline: boolean;
  lastSeen: Timestamp | null;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  showReadReceipts: boolean;
  whoCanMessage: 'everyone' | 'friends';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserPrivateSettings {
  ownerId: string;
  email: string;
  activeThemeId: ThemeId;
  mode: ColorMode;
  fontFamily: FontFamilyId;
  fontSize?: FontSizeScale;
  homeEffectsEnabled?: boolean;
  customTheme: CustomThemeConfig;
  savedThemes?: SavedCustomTheme[];
  activeCustomThemeId?: string;
  recentColors?: string[];
  savedPalettes?: CustomColorPalette[];
  typography?: TypographyConfig;
  notificationsEnabled: boolean;
  showMessagePreview: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  loveSoundEnabled: boolean;
  floatingHeartsEnabled: boolean;
  fcmToken: string;
  blockedUserIds: string[];
  updatedAt: Timestamp | null;
}

export interface UserDeviceToken {
  deviceId: string;
  token: string;
  platform: 'android' | 'windows' | 'web';
  appVersion?: string;
  updatedAt: Timestamp | null;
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
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Friendship {
  id: string;
  uids: [string, string];
  userA: string;
  userB: string;
  createdAt: Timestamp | null;
}

export interface ReferralRecord {
  id: string;
  invitedUid: string;
  invitedUsername: string;
  invitedDisplayName: string;
  invitedPhotoURL: string;
  referrerUid: string;
  referrerUsername: string;
  referrerDisplayName: string;
  source: 'invite_link' | 'manual_code';
  status: 'completed';
  createdAt: Timestamp | null;
}

export interface SpecialDateReminder {
  id: string;
  title: string;
  date: string;
}

export interface LoveModeConfig {
  enabled: boolean;
  /** Per-target-user nicknames keyed by recipient UID (changing a partner's nickname only updates nicknames[otherUid]). */
  nicknames?: Record<string, string>;
  /** @deprecated Legacy shared nickname field (no longer read globally so both users aren't renamed together). */
  partnerNickname?: string;
  myNickname?: string;
  relationshipStartDate: string;
  anniversaryDate: string;
  specialDates?: SpecialDateReminder[];
}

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
  lastMessageAt: Timestamp | null;
  disappearingSeconds: number;
  themeId: ThemeId | '';
  loveMode?: LoveModeConfig;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ConversationMember {
  uid: string;
  role: 'admin' | 'member';
  pinned: boolean;
  archived: boolean;
  muted: boolean;
  unreadCount: number;
  isTyping: boolean;
  typingUpdatedAt: Timestamp | null;
  lastReadAt: Timestamp | null;
  joinedAt: Timestamp | null;
}

export type MessageType = 'text' | 'image' | 'video' | 'voice' | 'file' | 'love' | 'system';
export type MessageEffect = 'none' | 'love_burst' | 'sparkle';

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
  deliveredAt?: Record<string, Timestamp | null>;
  readAt?: Record<string, Timestamp | null>;
  effect: MessageEffect;
  reactionCategory?: QuickReactionCategoryId;
  status: 'sent' | 'scheduled' | 'cancelled';
  scheduledFor?: Timestamp | null;
  expiresAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  _optimistic?: boolean;
  _pendingWrite?: boolean;
}

export interface BlockedRecord {
  id: string;
  blockerId: string;
  blockedId: string;
  createdAt: Timestamp | null;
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
  starredAt: Timestamp | null;
}

export type MemoryLayoutStyle = 'grid' | 'polaroid' | 'editorial' | 'collage';
export type MemorySpaceRole = 'owner' | 'editor' | 'viewer';

export interface MemoryMediaItem {
  id: string;
  url: string;
  type: 'image' | 'video';
  caption: string;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  authorName?: string;
  sharedWith: string[];
  editorIds?: string[];
  viewerIds?: string[];
  conversationId: string;
  spaceId?: string;
  albumName?: string;
  title: string;
  note: string;
  date: string;
  location?: string;
  mediaURL: string;
  coverURL?: string;
  mediaItems?: MemoryMediaItem[];
  tags?: string[];
  people?: string[];
  layout?: MemoryLayoutStyle;
  bgStyle?: string;
  isFavorite?: boolean;
  privacy?: 'private' | 'shared';
  shareCode?: string;
  reactions?: Record<string, string[]>;
  kind: 'photo' | 'message' | 'milestone';
  createdAt: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemoryComment {
  id: string;
  memoryId: string;
  authorId: string;
  authorName: string;
  authorPhotoURL: string;
  text: string;
  createdAt: Timestamp | null;
}

export interface MemorySpace {
  id: string;
  name: string;
  description: string;
  coverURL: string;
  ownerId: string;
  memberIds: string[];
  editorIds: string[];
  viewerIds: string[];
  memberRoles: Record<string, MemorySpaceRole>;
  albums: string[];
  inviteCode: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SpaceActivity {
  id: string;
  spaceId: string;
  actorId: string;
  actorName: string;
  action: string;
  targetTitle: string;
  createdAt: Timestamp | null;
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
  createdAt: Timestamp | null;
  expiresAt: Timestamp | null;
}

export interface StatusViewRecord {
  viewerId: string;
  displayName: string;
  username: string;
  photoURL: string;
  viewedAt: Timestamp | null;
}

export interface CallSession {
  id: string;
  conversationId: string;
  callerId: string;
  callerName: string;
  callerPhotoURL?: string;
  calleeId: string;
  calleeName: string;
  kind: 'voice';
  status: 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
  offer?: { type: RTCSdpType; sdp: string } | null;
  answer?: { type: RTCSdpType; sdp: string } | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export const VIBE_LIMITS = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  DISPLAY_NAME_MAX: 50,
  BIO_MAX: 180,
  URL_MAX: 1000,
  MEDIA_URL_MAX: 2048,
  GROUP_NAME_MAX: 60,
  GROUP_DESC_MAX: 240,
  CHAT_NAME_MAX: 60,
  CHAT_DESC_MAX: 240,
  MAX_GROUP_MEMBERS: 50,
  MESSAGE_TEXT_MAX: 4000,
  PREVIEW_TEXT_MAX: 140,
  STATUS_TEXT_MAX: 280,
  MEMORY_TITLE_MAX: 100,
  MEMORY_NOTE_MAX: 2000,
  MEMORY_LOCATION_MAX: 120,
  MEMORY_COMMENT_MAX: 500,
  SPACE_NAME_MAX: 60,
  SPACE_DESC_MAX: 240,
  REPORT_REASON_MAX: 500,
} as const;

export const VIBE_PATTERNS = {
  USERNAME: /^[a-z0-9_]{3,24}$/,
} as const;
