import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase/firestore';
import {
  QUICK_REACTION_CATEGORIES,
  getQuickReactionCategory,
} from '../src/lib/quickReactions';
import {
  computeTotalUnreadCount,
  filterAndSortConversations,
  getArchivedSummary,
} from '../src/lib/messagingUtils';

const ROOT = process.cwd();

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Running VIBE 1.1.1 Feature 1 & Feature 2 Verification Tests...\n');

// ---------------------------------------------------------------------------
// FEATURE 1: Visually distinguish quick reactions from normal messages
// ---------------------------------------------------------------------------
test('FEATURE 1: All 8 quick reaction categories have distinct visual tokens and exact emotion emojis', () => {
  const expectedEmojis: Record<string, string> = {
    love: '❤️',
    sad: '😢',
    funny: '😂',
    angry: '😡',
    happy: '😊',
    excited: '🤩',
    supportive: '🤗',
    surprise: '😮',
  };

  assert.equal(QUICK_REACTION_CATEGORIES.length, 8);
  const borderColors = new Set<string>();
  const haloColors = new Set<string>();
  const accentColors = new Set<string>();

  for (const cat of QUICK_REACTION_CATEGORIES) {
    assert.equal(cat.emoji, expectedEmojis[cat.id], `Unexpected emoji for ${cat.id}`);
    assert.ok(cat.borderColor.startsWith('rgba('), `${cat.id} missing rgba borderColor`);
    assert.ok(cat.haloColor.startsWith('rgba('), `${cat.id} missing rgba haloColor`);
    assert.ok(cat.tintColor.startsWith('rgba('), `${cat.id} missing rgba tintColor`);
    borderColors.add(cat.borderColor);
    haloColors.add(cat.haloColor);
    accentColors.add(cat.accentHex);
  }

  assert.equal(borderColors.size, 8, 'All 8 categories should have unique border colors');
  assert.equal(haloColors.size, 8, 'All 8 categories should have unique halo colors');
  assert.equal(accentColors.size, 8, 'All 8 categories should have unique accent colors');
});

test('FEATURE 1: getQuickReactionCategory safely rejects normal/unlabeled/legacy messages', () => {
  assert.equal(getQuickReactionCategory(undefined), null);
  assert.equal(getQuickReactionCategory(null), null);
  assert.equal(getQuickReactionCategory(''), null);
  assert.equal(getQuickReactionCategory('unknown_category'), null);
  assert.equal(getQuickReactionCategory('LOVE'), null);

  for (const cat of QUICK_REACTION_CATEGORIES) {
    assert.equal(getQuickReactionCategory(cat.id)?.id, cat.id);
  }
});

test('FEATURE 1: ChatWindow attaches reactionCategory, preserves it on forward, and renders diagonal corner badge without breaking normal or Little Love messages', () => {
  const chatSrc = fs.readFileSync(path.join(ROOT, 'src/components/chat/ChatWindow.tsx'), 'utf8');
  const serviceSrc = fs.readFileSync(path.join(ROOT, 'src/lib/vibeService.ts'), 'utf8');

  // Sends category explicitly from selectedCategory.id
  assert.match(chatSrc, /handleSendQuickReaction\s*=\s*async\s*\([\s\S]*reactionCategory:\s*categoryId/);
  assert.match(chatSrc, /onClick=\{\(\) => void handleSendQuickReaction\(text,\s*selectedCategory\.id\)\}/);

  // Forwarding preserves reactionCategory
  assert.match(chatSrc, /reactionCategory:\s*forwardingMsg\.reactionCategory \|\| null/);

  // Only non-deleted text messages with valid reactionCategory get quick reaction styling
  assert.match(chatSrc, /!msg\.deleted && msg\.type === 'text'\s*\n\s*\? getQuickReactionCategory\(msg\.reactionCategory\)/);

  // Diagonal corner emoji badge (-rotate-12, pointer-events-none, top-right corner)
  assert.match(chatSrc, /pointer-events-none select-none absolute -top-2\.5 -right-2\.5 z-10[\s\S]*-rotate-12/);
  assert.match(chatSrc, /\{quickReaction\.emoji\}/);

  // Colored boundary/halo/tint applied inline on the bubble
  assert.match(chatSrc, /border:\s*`1\.5px solid \$\{quickReaction\.borderColor\}`/);
  assert.match(chatSrc, /boxShadow:\s*`0 0 0 2px \$\{quickReaction\.haloColor\}`/);

  // Little Love message styling remains intact and separate from quick reactions
  assert.match(chatSrc, /msg\.type === 'love' \? 'ring-1 ring-rose-300\/60'/);

  // vibeService validates reactionCategory before writing to Firestore
  assert.match(serviceSrc, /const validReactionCat = getQuickReactionCategory\(params\.reactionCategory\);/);
  assert.match(serviceSrc, /if \(validReactionCat\) \{\s*\n\s*msgData\.reactionCategory = validReactionCat\.id;\s*\n\s*\}/);
});

test('FEATURE 1: Firestore schema, rules, and rules tests allow optional valid reactionCategory and enforce immutability on update', () => {
  const blueprint = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf8'));
  const msgProps = blueprint.entities.Message.properties;
  assert.ok(msgProps.reactionCategory, 'Message blueprint missing reactionCategory');
  assert.equal(msgProps.reactionCategory.type, 'string');
  assert.deepEqual(msgProps.reactionCategory.enum, [
    'love',
    'sad',
    'funny',
    'angry',
    'happy',
    'excited',
    'supportive',
    'surprise',
  ]);

  const rulesSrc = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rulesSrc, /'reactionCategory'/);
  assert.match(
    rulesSrc,
    /!\('reactionCategory' in incoming\(\)\)\s+\|\| incoming\(\)\.reactionCategory in \['love', 'sad', 'funny', 'angry', 'happy', 'excited', 'supportive', 'surprise'\]/
  );
  assert.match(
    rulesSrc,
    /incoming\(\)\.get\('reactionCategory', ''\) == existing\(\)\.get\('reactionCategory', ''\)/
  );

  const rulesTestSrc = fs.readFileSync(path.join(ROOT, 'firestore.rules.test.ts'), 'utf8');
  assert.match(rulesTestSrc, /17b\./);
  assert.match(rulesTestSrc, /reactionCategory:\s*'happy'/);
  assert.match(rulesTestSrc, /reactionCategory:\s*'invalid_category'/);
});

// ---------------------------------------------------------------------------
// FEATURE 2: Move Archive Chats behind a separate shortcut
// ---------------------------------------------------------------------------
test('FEATURE 2: filterAndSortConversations excludes archived chats from all home filters & home search and shows them only in dedicated archived filter', () => {
  const convs = [
    {
      id: 'c_active_unpinned',
      type: 'direct' as const,
      memberIds: ['me', 'alice'],
      lastMessageText: 'Lunch tomorrow?',
      lastMessageAt: Timestamp.fromMillis(1_000_000),
    },
    {
      id: 'c_active_group',
      type: 'group' as const,
      memberIds: ['me', 'alice', 'bob'],
      lastMessageText: 'Project notes',
      lastMessageAt: Timestamp.fromMillis(2_000_000),
    },
    {
      id: 'c_archived_pinned',
      type: 'direct' as const,
      memberIds: ['me', 'charlie'],
      lastMessageText: 'Secret archived note',
      lastMessageAt: Timestamp.fromMillis(5_000_000),
    },
    {
      id: 'c_archived_group',
      type: 'group' as const,
      memberIds: ['me', 'dave', 'eve'],
      lastMessageText: 'Old trip photos',
      lastMessageAt: Timestamp.fromMillis(3_000_000),
    },
  ];

  const titles: Record<string, string> = {
    c_active_unpinned: 'Alice',
    c_active_group: 'Design Team',
    c_archived_pinned: 'Charlie',
    c_archived_group: 'Trip 2025',
  };

  let memberStates: Record<string, { archived: boolean; pinned: boolean; unreadCount: number }> = {
    c_active_unpinned: { archived: false, pinned: false, unreadCount: 1 },
    c_active_group: { archived: false, pinned: true, unreadCount: 2 },
    c_archived_pinned: { archived: true, pinned: true, unreadCount: 4 },
    c_archived_group: { archived: true, pinned: false, unreadCount: 0 },
  };

  const homeAll = filterAndSortConversations({
    conversations: convs,
    memberStates,
    filter: 'all',
    getTitle: (c) => titles[c.id],
  });
  assert.deepEqual(
    homeAll.map((c) => c.id),
    ['c_active_group', 'c_active_unpinned']
  );

  // Even searching for an archived chat's name or message must NOT surface it in the home list
  const homeSearchArchived = filterAndSortConversations({
    conversations: convs,
    memberStates,
    filter: 'all',
    search: 'Charlie',
    getTitle: (c) => titles[c.id],
  });
  assert.deepEqual(homeSearchArchived, []);

  // Pinned & Groups home filters must exclude archived chats too
  const homePinned = filterAndSortConversations({
    conversations: convs,
    memberStates,
    filter: 'pinned',
    getTitle: (c) => titles[c.id],
  });
  assert.deepEqual(homePinned.map((c) => c.id), ['c_active_group']);

  const homeGroups = filterAndSortConversations({
    conversations: convs,
    memberStates,
    filter: 'groups',
    getTitle: (c) => titles[c.id],
  });
  assert.deepEqual(homeGroups.map((c) => c.id), ['c_active_group']);

  // Dedicated archived filter shows archived chats (pinned first, then recency) and supports search
  const archivedAll = filterAndSortConversations({
    conversations: convs,
    memberStates,
    filter: 'archived',
    getTitle: (c) => titles[c.id],
  });
  assert.deepEqual(archivedAll.map((c) => c.id), ['c_archived_pinned', 'c_archived_group']);

  const archivedSearch = filterAndSortConversations({
    conversations: convs,
    memberStates,
    filter: 'archived',
    search: 'trip',
    getTitle: (c) => titles[c.id],
  });
  assert.deepEqual(archivedSearch.map((c) => c.id), ['c_archived_group']);

  // Summary counts and unread badge exclusion
  const summary = getArchivedSummary(convs, memberStates, 'me', []);
  assert.equal(summary.archivedCount, 2);
  assert.equal(summary.archivedUnreadCount, 4);
  assert.equal(computeTotalUnreadCount(convs, memberStates, 'me', []), 3);

  // Blocked archived DM suppresses unread inflation
  const summaryBlocked = getArchivedSummary(convs, memberStates, 'me', ['charlie']);
  assert.equal(summaryBlocked.archivedCount, 2);
  assert.equal(summaryBlocked.archivedUnreadCount, 0);

  // Unarchiving moves conversation back cleanly to home list & removes from archived list
  memberStates = {
    ...memberStates,
    c_archived_pinned: { archived: false, pinned: true, unreadCount: 4 },
  };
  assert.equal(
    filterAndSortConversations({
      conversations: convs,
      memberStates,
      filter: 'archived',
      getTitle: (c) => titles[c.id],
    }).length,
    1
  );
  assert.equal(
    filterAndSortConversations({
      conversations: convs,
      memberStates,
      filter: 'all',
      getTitle: (c) => titles[c.id],
    })[0].id,
    'c_archived_pinned'
  );
  assert.equal(computeTotalUnreadCount(convs, memberStates, 'me', []), 7);
});

test('FEATURE 2: ConversationList removes Archived tab, moves shortcut into overflow menu, and ArchivedChatsView + App navigation are wired cleanly', () => {
  const listSrc = fs.readFileSync(path.join(ROOT, 'src/components/chat/ConversationList.tsx'), 'utf8');
  const archivedSrc = fs.readFileSync(path.join(ROOT, 'src/components/chat/ArchivedChatsView.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const serviceSrc = fs.readFileSync(path.join(ROOT, 'src/lib/vibeService.ts'), 'utf8');

  // Prominent filter tab bar only has all, pinned, groups (no 'archived' tab)
  assert.match(listSrc, /type FilterMode = 'all' \| 'pinned' \| 'groups'/);
  assert.doesNotMatch(listSrc, /\{ id: 'archived'/);

  // Header overflow menu has Archived Chats item with count and unread indicator
  assert.match(listSrc, /aria-label="More chat options"/);
  assert.match(listSrc, /role="menu"/);
  assert.match(listSrc, /role="menuitem"/);
  assert.match(listSrc, /Archived Chats/);
  assert.match(listSrc, /archivedUnreadCount > 0/);
  assert.match(listSrc, /menuButtonRef\.current\?\.contains\(target\)/);

  // Dedicated ArchivedChatsView provides Back button, Search, 1-tap Unarchive, and Action Sheet
  assert.match(archivedSrc, /aria-label="Back to chats"/);
  assert.match(archivedSrc, /placeholder="Search archived conversations"/);
  assert.match(archivedSrc, /updateMemberPreferences\(conv\.id, profile\.uid, \{ archived: false \}\)/);
  assert.match(archivedSrc, /Unarchive chat/);
  assert.match(archivedSrc, /filter:\s*'archived'/);

  // App.tsx connects showArchived state, resets on user change, and handles Android back navigation
  assert.match(appSrc, /const \[showArchived, setShowArchived\] = useState\(false\);/);
  assert.match(appSrc, /if \(activeTab === 'chats' && showArchived\) \{\s*\n\s*setShowArchived\(false\);\s*\n\s*return;\s*\n\s*\}/);
  assert.match(appSrc, /<ArchivedChatsView/);
  assert.match(appSrc, /onOpenArchived=\{\(\) => setShowArchived\(true\)\}/);

  // Incoming messages & read receipts preserve member.archived instead of overwriting it
  const sendSection = serviceSrc.split('export async function sendMessage(')[1]?.split('export async function')[0] || '';
  assert.doesNotMatch(sendSection, /archived\s*:/, 'sendMessage must not reset archived flag on incoming messages');
  const readSection = serviceSrc.split('export async function markMessagesReadByUser(')[1]?.split('export async function')[0] || '';
  assert.doesNotMatch(readSection, /archived\s*:/, 'markMessagesReadByUser must not reset archived flag');
});

console.log(`\nAll ${passed} Feature 1 & Feature 2 tests passed!`);
