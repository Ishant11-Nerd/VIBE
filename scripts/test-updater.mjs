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

test('parseSha256Sums parses standard sha256sum manifest lines', () => {
  const map = updater.parseSha256Sums(
    `${sampleApkHash}  VIBE-v1.1.0-android.apk\n${sampleExeHash} *VIBE-v1.1.0-windows-setup.exe\n# comment\ninvalid line\n`,
  );
  assert.equal(map['vibe-v1.1.0-android.apk'], sampleApkHash);
  assert.equal(map['vibe-v1.1.0-windows-setup.exe'], sampleExeHash);
});

test('extractChecksumsFromReleaseBody extracts embedded SHA-256 checksums from release notes', () => {
  const body = `## What's New\n- Faster sync\n\n### SHA-256 Checksums\n\`\`\`\n${sampleApkHash}  VIBE-v1.1.0-android.apk\n${sampleExeHash}  VIBE-v1.1.0-windows-setup.exe\n\`\`\`\n`;
  const map = updater.extractChecksumsFromReleaseBody(body);
  assert.equal(map['vibe-v1.1.0-android.apk'], sampleApkHash);
  assert.equal(map['vibe-v1.1.0-windows-setup.exe'], sampleExeHash);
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

test('selectAndroidAsset selects universal APK and matches ABI-specific APKs when present', () => {
  const checksums = { 'vibe-v1.1.0-android.apk': sampleApkHash };
  const universal = updater.selectAndroidAsset(mockAssets, ['arm64-v8a'], checksums, null);
  assert.equal(universal.asset?.name, 'VIBE-v1.1.0-android.apk');
  assert.equal(universal.sha256, sampleApkHash);
  assert.equal(universal.incompatibilityReason, null);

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

console.log(`\nAll ${passed} tests passed!`);
