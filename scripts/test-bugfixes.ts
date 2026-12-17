import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase/firestore';
import {
  buildBlockedUserPayload,
  formatReplyPreviewText,
} from '../src/lib/messagingUtils';
import {
  isUserActuallyOnline,
  ONLINE_FRESHNESS_MS,
} from '../src/lib/dateUtils';

const ROOT = process.cwd();

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Running VIBE 1.1.1 Bug Fix Verification Tests...\n');

// ---------------------------------------------------------------------------
// BUG 1: Online status indicator
// ---------------------------------------------------------------------------
test('BUG 1: --vibe-online token is defined in CSS themes and Avatar applies fallback green', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  const rootMatch = css.match(/:root\s*\{[\s\S]*?\n\}/);
  const darkMatch = css.match(/\.dark\s*\{[\s\S]*?\n\}/);
  assert.ok(rootMatch && rootMatch[0].includes('--vibe-online: #22c55e;'));
  assert.ok(darkMatch && darkMatch[0].includes('--vibe-online: #22c55e;'));

  const themesSrc = fs.readFileSync(path.join(ROOT, 'src/lib/themes.ts'), 'utf8');
  assert.match(themesSrc, /root\.style\.setProperty\('--vibe-online',\s*'#22c55e'\)/);

  const avatarSrc = fs.readFileSync(path.join(ROOT, 'src/components/common/Avatar.tsx'), 'utf8');
  assert.match(avatarSrc, /kind === 'user'/);
  assert.match(avatarSrc, /var\(--vibe-online,\s*#22c55e\)/);
  assert.match(avatarSrc, /pointer-events-none/);
});

test('BUG 1: Offline, stale, and blocked users never appear online', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    isUserActuallyOnline({ isOnline: true, showOnlineStatus: true, lastSeen: Timestamp.fromMillis(now - 5_000) }, now),
    true
  );
  assert.equal(
    isUserActuallyOnline({ isOnline: false, showOnlineStatus: true, lastSeen: Timestamp.fromMillis(now - 5_000) }, now),
    false
  );
  assert.equal(
    isUserActuallyOnline({ isOnline: true, showOnlineStatus: false, lastSeen: Timestamp.fromMillis(now - 5_000) }, now),
    false
  );
  assert.equal(
    isUserActuallyOnline(
      { isOnline: true, showOnlineStatus: true, lastSeen: Timestamp.fromMillis(now - ONLINE_FRESHNESS_MS - 1_000) },
      now
    ),
    false
  );

  const friendsSrc = fs.readFileSync(path.join(ROOT, 'src/components/friends/FriendsView.tsx'), 'utf8');
  assert.match(friendsSrc, /inviteProfileOnline && !blockedIds\.includes\(inviteProfile\.uid\)/);
  assert.match(friendsSrc, /searchResultOnline && !blockedIds\.includes\(searchResult\.uid\)/);

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /profile\.showOnlineStatus && isNetworkOnline && profile\.isOnline !== false/);
});

// ---------------------------------------------------------------------------
// BUG 2: Reply preview breaks with multiline messages
// ---------------------------------------------------------------------------
test('BUG 2: formatReplyPreviewText preserves intentional newlines/paragraphs and clamps long content cleanly', () => {
  assert.equal(
    formatReplyPreviewText('Line one  \r\nLine two\r\n\r\n\r\n\r\nParagraph two'),
    'Line one\nLine two\n\nParagraph two'
  );
  assert.equal(
    formatReplyPreviewText('   \n\n   ', 'image'),
    'Photo'
  );
  assert.equal(
    formatReplyPreviewText('', 'voice'),
    'Voice message'
  );
  const longText = 'A'.repeat(250);
  assert.equal(formatReplyPreviewText(longText, 'text', 200).length, 200);
});

test('BUG 2: ChatWindow and CSS preserve vertical quote indicator and wrap multiline previews cleanly', () => {
  const chatSrc = fs.readFileSync(path.join(ROOT, 'src/components/chat/ChatWindow.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  const serviceSrc = fs.readFileSync(path.join(ROOT, 'src/lib/vibeService.ts'), 'utf8');

  // CSS word-wrapping inside .vibe-msg-reply
  assert.match(css, /\.vibe-msg-reply\s*\{[\s\S]*overflow-wrap:\s*anywhere;/);
  assert.match(css, /\.vibe-msg-reply\s*\{[\s\S]*word-break:\s*break-word;/);

  // In-bubble reply quote and composer banner both use formatReplyPreviewText + multiline wrapping + border-l-2
  const matches = chatSrc.match(/formatReplyPreviewText\(/g) || [];
  assert.ok(matches.length >= 4, `Expected >= 4 formatReplyPreviewText usages, found ${matches.length}`);
  assert.match(chatSrc, /borderLeftColor:\s*editingMsg\s*\?\s*'var\(--vibe-accent\)'\s*:\s*'var\(--vibe-reply-border\)'/);
  assert.match(chatSrc, /whitespace-pre-line break-words \[overflow-wrap:anywhere\] line-clamp-3/);
  assert.match(chatSrc, /whitespace-pre-line break-words \[overflow-wrap:anywhere\] line-clamp-2/);
  assert.doesNotMatch(chatSrc, /<p className="opacity-80 truncate">\{msg\.replyTo\.text\}<\/p>/);
  assert.doesNotMatch(chatSrc, /<p className="text-\[var\(--vibe-text-muted\)\] truncate">/);

  // Service normalizes reply preview text on send
  assert.match(serviceSrc, /text:\s*formatReplyPreviewText\(params\.replyTo\.text,\s*params\.replyTo\.type,\s*200\)/);
});

// ---------------------------------------------------------------------------
// BUG 3: Block user functionality
// ---------------------------------------------------------------------------
test('BUG 3: buildBlockedUserPayload matches firestore.rules keys and rejects invalid/self blocks', () => {
  const payload = buildBlockedUserPayload('alice', 'bob', 'TS');
  assert.deepEqual(Object.keys(payload).sort(), ['blockedId', 'blockerId', 'createdAt']);
  assert.equal(payload.blockerId, 'alice');
  assert.equal(payload.blockedId, 'bob');

  assert.throws(() => buildBlockedUserPayload('alice', 'alice', 'TS'), /cannot block yourself/i);
  assert.throws(() => buildBlockedUserPayload('', 'bob', 'TS'), /Invalid user/i);
  assert.throws(() => buildBlockedUserPayload('alice', '   ', 'TS'), /Invalid user/i);
});

test('BUG 3: vibeService uses blockedId (never blockedUid) and handles duplicate/legacy settings safely', () => {
  const serviceSrc = fs.readFileSync(path.join(ROOT, 'src/lib/vibeService.ts'), 'utf8');
  assert.doesNotMatch(serviceSrc, /\bblockedUid\b/);
  assert.match(serviceSrc, /const existing = await getDoc\(blockRef\);\s*\n\s*if \(existing\.exists\(\)\)/);
  assert.match(serviceSrc, /await setDoc\(blockRef,\s*blockPayload\)/);

  const rulesSrc = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rulesSrc, /incoming\(\)\.keys\(\)\.hasAll\(\['blockerId',\s*'blockedId',\s*'createdAt'\]\)/);
  assert.match(rulesSrc, /incoming\(\)\.blockedId == blockedUserId/);
});

// ---------------------------------------------------------------------------
// BUG 4: Continuous scrolling bar above Updates/Status
// ---------------------------------------------------------------------------
test('BUG 4: Every animate-vibe-* class referenced by UI components has GPU-composited keyframes and reduced-motion rules', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  const decorSrc = fs.readFileSync(path.join(ROOT, 'src/components/themes/ThemeDecorations.tsx'), 'utf8');
  const logoSrc = fs.readFileSync(path.join(ROOT, 'src/components/common/VibeLogo.tsx'), 'utf8');

  const usedClasses = new Set(
    [...(decorSrc + '\n' + logoSrc).matchAll(/\banimate-vibe-[a-z-]+\b/g)].map((m) => m[0])
  );
  assert.ok(usedClasses.has('animate-vibe-sheen'));
  for (const cls of usedClasses) {
    assert.ok(css.includes(`.${cls}`), `Missing CSS class definition for .${cls}`);
  }

  // Sheen uses GPU transform + opacity across full width without layout-thrashing left positioning
  assert.match(css, /@keyframes vibeSheenSweep[\s\S]*translate3d\(-115%,\s*0,\s*0\)[\s\S]*translate3d\(340%,\s*0,\s*0\)/);
  assert.match(css, /\.animate-vibe-sheen\s*\{[\s\S]*will-change:\s*transform,\s*opacity;[\s\S]*vibeSheenSweep\s+7\.5s\s+linear\s+infinite/);

  // Reduced motion disables all animations and hides static sheen overlay
  const reducedSection = css.split('@media (prefers-reduced-motion: reduce)')[1] || '';
  for (const cls of usedClasses) {
    assert.ok(reducedSection.includes(`.${cls}`), `Missing reduced-motion rule for .${cls}`);
  }
  assert.match(reducedSection, /\.animate-vibe-sheen\s*\{\s*display:\s*none\s*!important;\s*\}/);

  // ThemeDecorations uses left-0 w-1/3 pointer-events-none and React.memo
  assert.match(decorSrc, /pointer-events-none absolute inset-y-0 left-0 w-1\/3 animate-vibe-sheen/);
  assert.match(decorSrc, /export const ThemeDecorations = React\.memo\(ThemeDecorationsInner\)/);
});

console.log(`\nAll ${passed} bug-fix verification tests passed!`);
