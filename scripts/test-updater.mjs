import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Dynamically transpile TS modules with esbuild so tests execute against the real source code
const esbuild = await import('esbuild');

async function loadTsModule(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const result = await esbuild.build({
    entryPoints: [fullPath],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

const appVersion = await loadTsModule('src/lib/appVersion.ts');
const updater = await loadTsModule('src/lib/updater.ts');
const whatsNew = await loadTsModule('src/lib/whatsNew.ts');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Running VIBE Updater & Version Integrity Tests...\n');

// 1. Semantic Version Parsing & Comparison
test('parseSemver parses standard, prefixed, and prerelease versions', () => {
  assert.deepEqual(appVersion.parseSemver('v1.2.3'), {
    major: 1,
    minor: 2,
    patch: 3,
    prerelease: null,
    raw: '1.2.3',
  });
  assert.deepEqual(appVersion.parseSemver('2.0.0-beta.1'), {
    major: 2,
    minor: 0,
    patch: 0,
    prerelease: 'beta.1',
    raw: '2.0.0-beta.1',
  });
  assert.equal(appVersion.parseSemver('not-a-version'), null);
  assert.equal(appVersion.parseSemver(''), null);
});

test('compareSemver orders major, minor, patch, and prerelease correctly', () => {
  assert.equal(appVersion.compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(appVersion.compareSemver('1.1.0', '1.0.9'), 1);
  assert.equal(appVersion.compareSemver('1.0.0', '2.0.0'), -1);
  assert.equal(appVersion.compareSemver('1.2.0', '1.2.0-rc.1'), 1);
  assert.equal(appVersion.compareSemver('1.2.0-beta.2', '1.2.0-beta.1'), 1);
});

test('isNewerStableVersion allows upgrades and rejects downgrades, equal versions, and prereleases', () => {
  assert.equal(appVersion.isNewerStableVersion('1.0.1', '1.0.0'), true);
  assert.equal(appVersion.isNewerStableVersion('v1.1.0', '1.0.0'), true);
  assert.equal(appVersion.isNewerStableVersion('2.0.0', '1.0.0'), true);
  assert.equal(appVersion.isNewerStableVersion('1.0.0', '1.0.0'), false);
  assert.equal(appVersion.isNewerStableVersion('1.1.0', '1.1'), false);
  assert.equal(appVersion.isNewerStableVersion('1.2.0', '1.1'), true);
  assert.equal(appVersion.isNewerStableVersion('1.1.9', '1.2.0'), false);
  assert.equal(appVersion.isNewerStableVersion('1.1.0-beta.1', '1.0.0'), false);
  assert.equal(appVersion.isNewerStableVersion('invalid', '1.0.0'), false);
});

// 2. Trusted GitHub Release URL Validation
test('isTrustedGitHubReleaseUrl allows official VIBE repo HTTPS release links and blocks untrusted URLs', () => {
  assert.equal(
    updater.isTrustedGitHubReleaseUrl(
      'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-android.apk',
    ),
    true,
  );
  assert.equal(
    updater.isTrustedGitHubReleaseUrl(
      'https://github.com/Ishant11-Nerd/VIBE/releases/tag/v1.1.0',
    ),
    true,
  );
  assert.equal(
    updater.isTrustedGitHubReleaseUrl(
      'http://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-android.apk',
    ),
    false,
  );
  assert.equal(
    updater.isTrustedGitHubReleaseUrl(
      'https://github.com/other-user/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-android.apk',
    ),
    false,
  );
  assert.equal(
    updater.isTrustedGitHubReleaseUrl('https://evil.example.com/VIBE.apk'),
    false,
  );
  assert.equal(updater.isTrustedGitHubReleaseUrl('javascript:alert(1)'), false);
});

// 3. SHA-256 Checksum Parsing
const sampleApkHash = 'a'.repeat(64);
const sampleExeHash = 'b'.repeat(64);

test('normalizeSha256Hex and parseAssetDigest validate 64-char hex digests strictly', () => {
  assert.equal(updater.normalizeSha256Hex(`  ${sampleApkHash.toUpperCase()}  `), sampleApkHash);
  assert.equal(updater.normalizeSha256Hex('a'.repeat(63)), null);
  assert.equal(updater.normalizeSha256Hex('a'.repeat(65)), null);
  assert.equal(updater.normalizeSha256Hex('z'.repeat(64)), null);
  assert.equal(updater.normalizeSha256Hex(''), null);

  assert.equal(updater.parseAssetDigest(`sha256:${sampleApkHash.toUpperCase()}`), sampleApkHash);
  assert.equal(updater.parseAssetDigest(`md5:${sampleApkHash}`), null);
  assert.equal(updater.parseAssetDigest('sha256:short'), null);
  assert.equal(updater.parseAssetDigest(null), null);
});

test('parseSha256Sums parses standard manifests and binds solo .sha256 files to their exact asset name', () => {
  const map = updater.parseSha256Sums(
    `${sampleApkHash}  VIBE-v1.1.0-android.apk\n${sampleExeHash} *VIBE-v1.1.0-windows-setup.exe\nSHA256 (custom.apk) = ${'c'.repeat(64)}\n# comment\ninvalid line\n`,
  );
  assert.equal(map['vibe-v1.1.0-android.apk'], sampleApkHash);
  assert.equal(map['vibe-v1.1.0-windows-setup.exe'], sampleExeHash);
  assert.equal(map['custom.apk'], 'c'.repeat(64));

  // A solo hash inside VIBE-v1.1.0-windows-setup.exe.sha256 must bind ONLY to the .exe, never to an .apk
  const exeSoloMap = updater.parseSha256Sums(
    `${sampleExeHash}\n`,
    'VIBE-v1.1.0-windows-setup.exe.sha256',
  );
  assert.equal(exeSoloMap['vibe-v1.1.0-windows-setup.exe'], sampleExeHash);
  assert.equal(exeSoloMap['*'], undefined);
  assert.equal(exeSoloMap['vibe-v1.1.0-android.apk'], undefined);
});

test('extractChecksumsFromReleaseBody extracts GNU, colon, backtick, and Markdown table checksums while rejecting malformed hashes', () => {
  const body = [
    "## What's New",
    '- Faster sync',
    '',
    '### SHA-256 Checksums',
    '```',
    `${sampleApkHash}  VIBE-v1.1.0-android.apk`,
    '```',
    `\`VIBE-v1.1.0-windows-setup.exe\`: \`${sampleExeHash}\``,
    `| \`custom-arm64-v8a.apk\` | \`${'d'.repeat(64)}\` |`,
    `truncated.apk: ${'e'.repeat(63)}`,
  ].join('\n');

  const map = updater.extractChecksumsFromReleaseBody(body);
  assert.equal(map['vibe-v1.1.0-android.apk'], sampleApkHash);
  assert.equal(map['vibe-v1.1.0-windows-setup.exe'], sampleExeHash);
  assert.equal(map['custom-arm64-v8a.apk'], 'd'.repeat(64));
  assert.equal(map['truncated.apk'], undefined);
});

// 4. Structured Changelog Parsing
test('parseReleaseChangelog splits sections cleanly and ignores Downloads/Checksums footers', () => {
  const sections = updater.parseReleaseChangelog(`
## What's New
- Official VIBE v1.1.0 release

## New Features
- Native Windows desktop installer

## Improvements
- Faster message rendering

## Bug Fixes
- Fixed photo upload retries

### Downloads
- Android APK: VIBE-v1.1.0-android.apk

### SHA-256 Checksums
\`\`\`
${sampleApkHash}  VIBE-v1.1.0-android.apk
\`\`\`
`);
  assert.deepEqual(sections.whatsNew, ['Official VIBE v1.1.0 release']);
  assert.deepEqual(sections.newFeatures, ['Native Windows desktop installer']);
  assert.deepEqual(sections.improvements, ['Faster message rendering']);
  assert.deepEqual(sections.bugFixes, ['Fixed photo upload retries']);
});

// 5. Asset Selection for Android (ABI-aware) & Windows
const mockAssets = [
  {
    id: 1,
    name: 'VIBE-v1.1.0-android.apk',
    browser_download_url:
      'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-android.apk',
    size: 18_500_000,
    content_type: 'application/vnd.android.package-archive',
  },
  {
    id: 2,
    name: 'VIBE-v1.1.0-windows-setup.exe',
    browser_download_url:
      'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-windows-setup.exe',
    size: 14_200_000,
    content_type: 'application/octet-stream',
  },
];

test('selectAndroidAsset resolves digest, manifest map, and rejects missing/malformed checksums', () => {
  const checksums = { 'vibe-v1.1.0-android.apk': sampleApkHash };
  const universal = updater.selectAndroidAsset(mockAssets, ['arm64-v8a'], checksums, null);
  assert.equal(universal.asset?.name, 'VIBE-v1.1.0-android.apk');
  assert.equal(universal.sha256, sampleApkHash);
  assert.equal(universal.incompatibilityReason, null);

  // Uses GitHub Release asset.digest when checksumMap is empty
  const withApiDigest = [
    {
      ...mockAssets[0],
      digest: `sha256:${sampleApkHash}`,
    },
  ];
  const fromDigest = updater.selectAndroidAsset(withApiDigest, ['arm64-v8a'], {}, null);
  assert.equal(fromDigest.asset?.name, 'VIBE-v1.1.0-android.apk');
  assert.equal(fromDigest.sha256, sampleApkHash);

  // Rejects malformed checksums (keeps sha256 null)
  const malformedMap = { 'vibe-v1.1.0-android.apk': 'not-a-valid-sha256' };
  const rejected = updater.selectAndroidAsset(mockAssets, ['arm64-v8a'], malformedMap, null);
  assert.equal(rejected.sha256, null);

  const abiAssets = [
    {
      id: 3,
      name: 'VIBE-v1.1.0-arm64-v8a.apk',
      browser_download_url:
        'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-arm64-v8a.apk',
      size: 10_000_000,
      content_type: 'application/vnd.android.package-archive',
    },
    {
      id: 4,
      name: 'VIBE-v1.1.0-armeabi-v7a.apk',
      browser_download_url:
        'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-armeabi-v7a.apk',
      size: 9_000_000,
      content_type: 'application/vnd.android.package-archive',
    },
  ];
  const matched = updater.selectAndroidAsset(abiAssets, ['arm64-v8a'], {}, null);
  assert.equal(matched.asset?.name, 'VIBE-v1.1.0-arm64-v8a.apk');

  const unsupported = updater.selectAndroidAsset(abiAssets, ['x86_64'], {}, null);
  assert.equal(unsupported.asset, null);
  assert.ok(unsupported.incompatibilityReason);
});

test('selectWindowsAsset prefers setup .exe installer and rejects missing assets', () => {
  const checksums = { 'vibe-v1.1.0-windows-setup.exe': sampleExeHash };
  const win = updater.selectWindowsAsset(mockAssets, checksums, null);
  assert.equal(win.asset?.name, 'VIBE-v1.1.0-windows-setup.exe');
  assert.equal(win.sha256, sampleExeHash);
  assert.equal(win.incompatibilityReason, null);

  const missing = updater.selectWindowsAsset([], checksums, null);
  assert.equal(missing.asset, null);
  assert.ok(missing.incompatibilityReason);
});

// 6. Cross-Manifest Version Consistency
test('version.json is synchronized with package.json, tauri.conf.json, and Cargo.toml', () => {
  const versionJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'),
  );
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
  const cargoVersionMatch = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);

  assert.equal(pkgJson.version, versionJson.versionName);
  assert.equal(tauriConf.version, versionJson.versionName);
  assert.equal(tauriConf.identifier, versionJson.windowsIdentifier);
  assert.equal(cargoVersionMatch?.[1], versionJson.versionName);
  assert.equal(versionJson.androidPackageId, 'com.vibe.messaging');
});

// 7. Post-Update "What's New" Detection (Android & Windows)
function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test('detectPostUpdateWhatsNew triggers on Android and Windows upgrades including legacy v1.0.0 installs, and hides after acknowledgement', () => {
  // Brand-new fresh install with empty storage does not falsely show post-update prompt
  const freshStorage = createMemoryStorage();
  const fresh = whatsNew.detectPostUpdateWhatsNew({
    installedVersion: '1.1.0',
    platform: 'windows',
    storage: freshStorage,
  });
  assert.equal(fresh.shouldShow, false);
  assert.equal(freshStorage.getItem(whatsNew.LAST_SEEN_APP_VERSION_KEY), '1.1.0');

  // Legacy v1.0.0 Windows/Android install upgrading to v1.1.0 (has prior vibe storage keys, no LAST_SEEN key)
  const legacyWinStorage = createMemoryStorage({
    vibe_last_update_check: '2026-12-15T10:00:00Z',
  });
  const legacyUpgrade = whatsNew.detectPostUpdateWhatsNew({
    installedVersion: '1.1.0',
    platform: 'windows',
    storage: legacyWinStorage,
  });
  assert.equal(legacyUpgrade.shouldShow, true);
  assert.equal(legacyUpgrade.previousVersion, '1.0.0');
  assert.equal(legacyUpgrade.entry.version, '1.1.0');
  assert.ok(legacyUpgrade.entry.highlights.length >= 4);

  // After acknowledging, re-launching does not show again
  whatsNew.acknowledgeWhatsNew('1.1.0', legacyWinStorage);
  const afterAck = whatsNew.detectPostUpdateWhatsNew({
    installedVersion: '1.1.0',
    platform: 'windows',
    storage: legacyWinStorage,
  });
  assert.equal(afterAck.shouldShow, false);

  // Upgrading later from 1.1.0 -> 1.2.0 triggers again on Android using dynamic changelog fallback
  const androidStorage = createMemoryStorage({
    [whatsNew.LAST_SEEN_APP_VERSION_KEY]: '1.1.0',
    [whatsNew.WHATS_NEW_SHOWN_VERSION_KEY]: '1.1.0',
  });
  const nextUpgrade = whatsNew.detectPostUpdateWhatsNew({
    installedVersion: '1.2.0',
    platform: 'android',
    fallbackChangelog: {
      whatsNew: ['Faster message search'],
      newFeatures: [],
      improvements: ['Lower battery use'],
      bugFixes: [],
      rawNotes: '',
    },
    storage: androidStorage,
  });
  assert.equal(nextUpgrade.shouldShow, true);
  assert.equal(nextUpgrade.previousVersion, '1.1.0');
  assert.deepEqual(nextUpgrade.entry.highlights, ['Faster message search', 'Lower battery use']);

  // Web platform does not auto-pop native post-update modal
  const webUpgrade = whatsNew.detectPostUpdateWhatsNew({
    installedVersion: '1.1.0',
    platform: 'web',
    storage: createMemoryStorage({ [whatsNew.LAST_SEEN_APP_VERSION_KEY]: '1.0.0' }),
  });
  assert.equal(webUpgrade.shouldShow, false);
});

console.log(`\nAll ${passed} tests passed!`);

