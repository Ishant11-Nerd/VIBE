import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase/firestore';
import {
  ANNOUNCEMENT_SNOOZE_MS,
  isTrustedVibeAnnouncementUrl,
  parseRemoteReleaseAnnouncement,
  resolveAnnouncementPlatformAction,
  shouldShowReleaseAnnouncement,
} from '../src/lib/releaseAnnouncement';
import { QUICK_REACTION_CATEGORIES } from '../src/lib/quickReactions';
import { groupStatusesByAuthor, isStatusActive } from '../src/lib/statusUtils';
import { LITTLE_LOVE_MESSAGES, pickNonRepeatingLoveMessage } from '../src/lib/loveMessages';
import type { DailyStatus } from '../src/types/vibe';

const ROOT = process.cwd();

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Running VIBE 1.1 Prompt 5 Feature & Integrity Tests...\n');

// 1 & 2. Multiple Statuses, Chronological Order & Non-Cropping Fullscreen Viewer
function makeStatus(
  id: string,
  authorId: string,
  createdMs: number,
  expiresMs: number,
  type: 'text' | 'image' | 'video' = 'image',
  text = ''
): DailyStatus {
  return {
    id,
    authorId,
    authorName: authorId === 'me' ? 'Ishant' : 'Friend',
    authorUsername: authorId,
    authorPhotoURL: '',
    type,
    text,
    bgColor: '#2563eb',
    mediaURL: type === 'text' ? '' : `https://example.com/${id}.jpg`,
    privacy: 'friends',
    visibleTo: ['me', authorId],
    viewedBy: [],
    createdAt: Timestamp.fromMillis(createdMs),
    expiresAt: Timestamp.fromMillis(expiresMs),
  };
}

test('Multiple statuses from the same user group chronologically without overwriting', () => {
  const now = 1_700_000_000_000;
  const future = now + 24 * 60 * 60 * 1000;
  const past = now - 60_000;

  const statuses: DailyStatus[] = [
    makeStatus('st_3', 'alice', now - 10_000, future, 'text', 'Third'),
    makeStatus('st_1', 'alice', now - 30_000, future, 'image', 'First'),
    makeStatus('st_2', 'alice', now - 20_000, future, 'image', 'Second'),
    makeStatus('st_exp', 'alice', now - 90_000, past, 'text', 'Expired'),
    makeStatus('st_me', 'me', now - 5_000, future, 'text', 'Mine'),
  ];

  assert.equal(isStatusActive(statuses[3], now), false);

  const groups = groupStatusesByAuthor(statuses, ['st_1'], 'me', now);
  assert.equal(groups.length, 2);
  // Own group appears first
  assert.equal(groups[0].authorId, 'me');
  assert.equal(groups[0].hasUnviewed, false);

  // Alice has 3 active chronological statuses; st_1 seen -> first unviewed is st_2 (index 1)
  const aliceGroup = groups[1];
  assert.equal(aliceGroup.authorId, 'alice');
  assert.deepEqual(
    aliceGroup.statuses.map((s) => s.id),
    ['st_1', 'st_2', 'st_3']
  );
  assert.equal(aliceGroup.totalCount, 3);
  assert.equal(aliceGroup.unseenCount, 2);
  assert.equal(aliceGroup.hasUnviewed, true);
  assert.equal(aliceGroup.initialIndex, 1);

  // Once all 3 are seen, group becomes fully viewed
  const seenAllGroups = groupStatusesByAuthor(
    statuses,
    ['st_1', 'st_2', 'st_3'],
    'me',
    now
  );
  assert.equal(seenAllGroups[1].hasUnviewed, false);
  assert.equal(seenAllGroups[1].unseenCount, 0);
  assert.equal(seenAllGroups[1].initialIndex, 0);
});

test('StatusModals uses fullscreen layout and object-contain so media and text are never cropped', () => {
  const modalSource = fs.readFileSync(
    path.join(ROOT, 'src/components/status/StatusModals.tsx'),
    'utf8'
  );
  assert.match(modalSource, /fixed inset-0 z-50/);
  assert.match(modalSource, /object-contain/);
  assert.doesNotMatch(modalSource, /max-w-sm h-\[80vh\] max-h-\[700px\]/);
  assert.doesNotMatch(modalSource, /className="[^"]*\bobject-cover\b[^"]*"\s*\n\s*\/>\s*\n\s*\{\/\* Header/);
});

// 3. Love Mode Pool & Anti-Repeat Randomizer
test('LITTLE_LOVE_MESSAGES is richly expanded and pickNonRepeatingLoveMessage avoids consecutive repeats', () => {
  assert.ok(LITTLE_LOVE_MESSAGES.length >= 30, `Expected >= 30 messages, got ${LITTLE_LOVE_MESSAGES.length}`);
  const uniqueCount = new Set(LITTLE_LOVE_MESSAGES).size;
  assert.equal(uniqueCount, LITTLE_LOVE_MESSAGES.length);

  let history: string[] = [];
  const windowSize = Math.floor(LITTLE_LOVE_MESSAGES.length * 0.45);
  let prev = '';
  for (let i = 0; i < 60; i++) {
    const { message, nextHistory } = pickNonRepeatingLoveMessage(history, LITTLE_LOVE_MESSAGES);
    assert.notEqual(message, prev, 'Consecutive repeat detected');
    assert.ok(!history.includes(message), `Repeated message "${message}" inside cooldown window`);
    assert.ok(nextHistory.length <= windowSize);
    history = nextHistory;
    prev = message;
  }
});

// 4. Quick Reactions Categories & ChatWindow Integrity
test('Quick Reactions has all 8 required categories with up to 20 distinct items each', () => {
  const expectedLabels = [
    'Love',
    'Sad',
    'Funny',
    'Angry',
    'Happy',
    'Excited',
    'Supportive',
    'Surprise',
  ];
  assert.deepEqual(
    QUICK_REACTION_CATEGORIES.map((c) => c.label),
    expectedLabels
  );

  for (const cat of QUICK_REACTION_CATEGORIES) {
    assert.ok(cat.items.length >= 15 && cat.items.length <= 20, `${cat.label} has ${cat.items.length}`);
    assert.equal(new Set(cat.items).size, cat.items.length, `${cat.label} has duplicates`);
  }

  const byId = new Map(QUICK_REACTION_CATEGORIES.map((c) => [c.id, c.items]));
  assert.ok(byId.get('love')?.includes('Miss you'));
  assert.ok(byId.get('love')?.includes('Love you'));
  assert.ok(byId.get('angry')?.includes('So mad rn'));
  assert.ok(byId.get('angry')?.includes('Ugh why'));
  assert.ok(byId.get('funny')?.includes('LMAO'));
  assert.ok(byId.get('funny')?.includes('No way'));
  assert.ok(byId.get('supportive')?.includes('You got this'));
});

test('ChatWindow preserves + attachments while adding Quick Reactions and duplicate-send protection', () => {
  const chatSource = fs.readFileSync(
    path.join(ROOT, 'src/components/chat/ChatWindow.tsx'),
    'utf8'
  );
  for (const expected of ['Photo', 'Video', 'File', 'Schedule', 'Search', 'Little Love', 'Quick Reactions']) {
    assert.ok(chatSource.includes(expected), `ChatWindow missing "${expected}"`);
  }
  assert.match(chatSource, /quickSendLockRef/);
  assert.match(chatSource, /handleSendQuickReaction/);
});

// 5. Remote Release Announcement System
test('parseRemoteReleaseAnnouncement validates fields and rejects untrusted download URLs', () => {
  const valid = parseRemoteReleaseAnnouncement({
    version: 'v1.2.0',
    title: 'VIBE 1.2 IS HERE!',
    releaseDate: '2026-06-01',
    whatsNew: ['Faster sync', 'Voice rooms'],
    androidDownloadUrl:
      'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.2.0/VIBE-v1.2.0-android.apk',
    windowsDownloadUrl:
      'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.2.0/VIBE-v1.2.0-windows-setup.exe',
    websiteUrl: 'https://ishant11-nerd.github.io/VIBE/',
    minSupportedVersion: '1.0.0',
    mandatory: false,
    enabled: true,
  });

  assert.ok(valid);
  assert.equal(valid.version, '1.2.0');
  assert.equal(valid.title, 'VIBE 1.2 IS HERE!');
  assert.equal(valid.whatsNew.length, 2);
  assert.ok(valid.androidDownloadUrl.endsWith('.apk'));
  assert.ok(valid.windowsDownloadUrl.endsWith('.exe'));

  const untrusted = parseRemoteReleaseAnnouncement({
    version: '1.2.0',
    title: 'Untrusted test',
    androidDownloadUrl: 'https://evil.example.com/fake.apk',
    windowsDownloadUrl: 'http://github.com/Ishant11-Nerd/VIBE/releases/download/v1.2.0/bad.exe',
    websiteUrl: 'javascript:alert(1)',
    enabled: true,
  });
  assert.ok(untrusted);
  assert.equal(untrusted.androidDownloadUrl, '');
  assert.equal(untrusted.windowsDownloadUrl, '');
  assert.equal(untrusted.websiteUrl, '');
  assert.equal(isTrustedVibeAnnouncementUrl('https://ishant11-nerd.github.io/VIBE/'), true);
});

test('Release announcements support platform separation, dismissal, snoozing, and mandatory versions', () => {
  const ann = parseRemoteReleaseAnnouncement({
    version: '1.2.0',
    title: 'VIBE 1.2 IS HERE!',
    whatsNew: ['New status features'],
    androidDownloadUrl:
      'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.2.0/VIBE-v1.2.0-android.apk',
    windowsDownloadUrl:
      'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.2.0/VIBE-v1.2.0-windows-setup.exe',
    websiteUrl: 'https://ishant11-nerd.github.io/VIBE/',
    minSupportedVersion: '1.0.5',
    mandatory: false,
    enabled: true,
  })!;

  const now = 1_700_000_000_000;

  // 1. Shows when remote > installed and not dismissed
  assert.equal(
    shouldShowReleaseAnnouncement({
      announcement: ann,
      installedVersion: '1.1.0',
      interaction: null,
      nowMs: now,
    }).shouldShow,
    true
  );

  // 2. Does NOT show when installed == remote or disabled
  assert.equal(
    shouldShowReleaseAnnouncement({
      announcement: ann,
      installedVersion: '1.2.0',
      interaction: null,
      nowMs: now,
    }).shouldShow,
    false
  );
  assert.equal(
    shouldShowReleaseAnnouncement({
      announcement: { ...ann, enabled: false },
      installedVersion: '1.1.0',
      interaction: null,
      nowMs: now,
    }).shouldShow,
    false
  );

  // 3. Snooze ("Maybe Later") suppresses during cooldown, re-enables after cooldown
  assert.equal(
    shouldShowReleaseAnnouncement({
      announcement: ann,
      installedVersion: '1.1.0',
      interaction: { version: '1.2.0', status: 'snoozed', snoozedUntil: now + ANNOUNCEMENT_SNOOZE_MS, updatedAt: now },
      nowMs: now + 1000,
    }).shouldShow,
    false
  );
  assert.equal(
    shouldShowReleaseAnnouncement({
      announcement: ann,
      installedVersion: '1.1.0',
      interaction: { version: '1.2.0', status: 'snoozed', snoozedUntil: now + ANNOUNCEMENT_SNOOZE_MS, updatedAt: now },
      nowMs: now + ANNOUNCEMENT_SNOOZE_MS + 1000,
    }).shouldShow,
    true
  );

  // 4. Dismissed for 1.2.0 stays hidden, unless a newer 1.3.0 arrives
  assert.equal(
    shouldShowReleaseAnnouncement({
      announcement: ann,
      installedVersion: '1.1.0',
      interaction: { version: '1.2.0', status: 'dismissed', updatedAt: now },
      nowMs: now,
    }).shouldShow,
    false
  );
  assert.equal(
    shouldShowReleaseAnnouncement({
      announcement: { ...ann, version: '1.3.0' },
      installedVersion: '1.1.0',
      interaction: { version: '1.2.0', status: 'dismissed', updatedAt: now },
      nowMs: now,
    }).shouldShow,
    true
  );

  // 5. Below minSupportedVersion becomes mandatory even if dismissed
  const belowMin = shouldShowReleaseAnnouncement({
    announcement: ann,
    installedVersion: '1.0.0',
    interaction: { version: '1.2.0', status: 'dismissed', updatedAt: now },
    nowMs: now,
  });
  assert.equal(belowMin.shouldShow, true);
  assert.equal(belowMin.isMandatory, true);

  // 6. Platform action isolation (Android != Windows)
  const androidAction = resolveAnnouncementPlatformAction(ann, 'android');
  assert.equal(androidAction.primaryLabel, 'Update Android');
  assert.ok(androidAction.downloadUrl.endsWith('.apk'));

  const windowsAction = resolveAnnouncementPlatformAction(ann, 'windows');
  assert.equal(windowsAction.primaryLabel, 'Update Windows');
  assert.ok(windowsAction.downloadUrl.endsWith('.exe'));

  const macWebAction = resolveAnnouncementPlatformAction(ann, 'web', 'Mozilla/5.0 (Macintosh; Intel Mac OS X)');
  assert.equal(macWebAction.targetPlatform, 'web');
  assert.equal(macWebAction.downloadUrl, 'https://ishant11-nerd.github.io/VIBE/');
});

// 6. VIBE 1.1.1 Version Bump & Package Integrity
test('App manifests are bumped cleanly to VIBE 1.1 (1.1.1 / Android 1.1.1, versionCode 10102) with com.vibe.messaging package IDs preserved', () => {
  const versionJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8')
  );
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');

  assert.equal(versionJson.versionName, '1.1.1');
  assert.equal(versionJson.androidVersionName, '1.1.1');
  assert.equal(versionJson.releaseLabel, 'VIBE 1.1');
  assert.equal(versionJson.versionCode, 10102);
  assert.equal(versionJson.androidPackageId, 'com.vibe.messaging');
  assert.equal(versionJson.windowsIdentifier, 'com.vibe.messaging');
  assert.equal(pkgJson.version, '1.1.1');
  assert.equal(tauriConf.version, '1.1.1');
  assert.equal(tauriConf.identifier, 'com.vibe.messaging');
  assert.match(cargoToml, /^version\s*=\s*"1\.1\.1"/m);
});

console.log(`\nAll ${passed} VIBE 1.1 verification tests passed!`);
