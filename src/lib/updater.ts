import {
  fetchAuthoritativeAppInfo,
  getInstalledAppInfo,
  getTrustedGitHubRepo,
  InstalledAppInfo,
  isNewerStableVersion,
  isTauriDesktopApp,
  parseSemver,
  RuntimePlatform,
} from './appVersion';
import { openExternalLink } from './links';
import {
  cancelNativeAndroidApkUpdate,
  fetchNativeAndroidReleaseText,
  isNativeAndroidApp,
  NativeApkUpdateEvent,
  openAndroidUnknownSourcesSettings,
  startNativeAndroidApkUpdate,
  triggerNativeAndroidApkInstall,
} from './nativeAuth';
import { markPendingPostUpdateVersion } from './whatsNew';

export interface GitHubReleaseAsset {
  id: number;
  name: string;
  size: number;
  content_type: string;
  browser_download_url: string;
  digest?: string | null;
}

interface GitHubReleaseApiResponse {
  id: number;
  tag_name: string;
  name: string;
  body: string;
  draft: boolean;
  prerelease: boolean;
  published_at: string;
  html_url: string;
  assets: GitHubReleaseAsset[];
}

export interface ParsedChangelogSections {
  whatsNew: string[];
  newFeatures: string[];
  improvements: string[];
  bugFixes: string[];
  rawNotes: string;
}

export interface ReleaseAssetSelection {
  asset: GitHubReleaseAsset | null;
  sha256: string | null;
  checksumAssetUrl: string | null;
  incompatibilityReason: string | null;
}

export interface VibeReleaseInfo {
  tagName: string;
  version: string;
  title: string;
  publishedAt: string;
  htmlUrl: string;
  changelog: ParsedChangelogSections;
  androidAsset: ReleaseAssetSelection;
  windowsAsset: ReleaseAssetSelection;
  allAssets: GitHubReleaseAsset[];
}

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'update_available'
  | 'up_to_date'
  | 'no_releases'
  | 'offline'
  | 'error';

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  installed: InstalledAppInfo;
  latestRelease: VibeReleaseInfo | null;
  checkedAt: string;
  errorMessage?: string;
}

export interface UpdateDownloadProgress {
  stage:
    | 'idle'
    | 'downloading'
    | 'verifying'
    | 'installing'
    | 'permission_required'
    | 'ready_to_install'
    | 'installer_launched'
    | 'cancelled'
    | 'error';
  progress: number;
  bytesDownloaded: number;
  totalBytes: number;
  message: string;
  errorCode?: string;
}

export interface WindowsUpdateReconciliation {
  outcome: 'none' | 'succeeded' | 'failed' | 'in_progress';
  installedVersion: string;
  targetVersion?: string | null;
  previousVersion?: string | null;
  errorMessage?: string | null;
}

const STORAGE_AUTO_CHECK_KEY = 'vibe_auto_update_check';
const STORAGE_LAST_CHECK_KEY = 'vibe_last_update_check';
const STORAGE_LAST_RELEASE_KEY = 'vibe_last_release_cache';
const SESSION_DISMISSED_TAG_KEY = 'vibe_update_dismissed_tag';
export const AUTO_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours

/**
 * Strictly validates that any download or release URL points to HTTPS on the trusted VIBE GitHub repository.
 * Prevents installing arbitrary binaries or redirecting updates to untrusted repositories.
 */
export function isTrustedGitHubReleaseUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const { owner, repo } = getTrustedGitHubRepo();
    const expectedPrefix = `/${owner}/${repo}/releases/`.toLowerCase();
    return (
      parsed.hostname.toLowerCase() === 'github.com' &&
      parsed.pathname.toLowerCase().startsWith(expectedPrefix)
    );
  } catch {
    return false;
  }
}

export function getAutoUpdateCheckEnabled(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_AUTO_CHECK_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setAutoUpdateCheckEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_AUTO_CHECK_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function getLastCheckedAt(): string | null {
  try {
    return localStorage.getItem(STORAGE_LAST_CHECK_KEY);
  } catch {
    return null;
  }
}

export function setLastCheckedAt(isoDate: string): void {
  try {
    localStorage.setItem(STORAGE_LAST_CHECK_KEY, isoDate);
  } catch {
    // ignore
  }
}

export function getCachedLatestRelease(): VibeReleaseInfo | null {
  try {
    const raw = localStorage.getItem(STORAGE_LAST_RELEASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VibeReleaseInfo;
    if (parsed && typeof parsed.version === 'string' && isTrustedGitHubReleaseUrl(parsed.htmlUrl)) {
      return parsed;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function saveCachedLatestRelease(release: VibeReleaseInfo | null): void {
  try {
    if (!release) {
      localStorage.removeItem(STORAGE_LAST_RELEASE_KEY);
    } else {
      localStorage.setItem(STORAGE_LAST_RELEASE_KEY, JSON.stringify(release));
    }
  } catch {
    // ignore
  }
}

export function isUpdateDismissedForSession(tagName: string): boolean {
  try {
    return sessionStorage.getItem(SESSION_DISMISSED_TAG_KEY) === tagName;
  } catch {
    return false;
  }
}

export function dismissUpdateForSession(tagName: string): void {
  try {
    sessionStorage.setItem(SESSION_DISMISSED_TAG_KEY, tagName);
  } catch {
    // ignore
  }
}

export function shouldRunPeriodicAutoCheck(): boolean {
  if (!getAutoUpdateCheckEnabled()) return false;
  const last = getLastCheckedAt();
  if (!last) return true;
  const elapsed = Date.now() - Date.parse(last);
  return !Number.isFinite(elapsed) || elapsed >= AUTO_CHECK_INTERVAL_MS;
}

export function normalizeSha256Hex(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(trimmed) ? trimmed : null;
}

export function parseAssetDigest(digest?: string | null): string | null {
  if (!digest || typeof digest !== 'string') return null;
  const match = digest.trim().match(/^sha256:([a-fA-F0-9]{64})$/i);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Parses SHA256SUMS.txt or single-asset .sha256 content into a map of lowercase filename -> lowercase 64-hex SHA-256 digest.
 * Supports standard GNU `sha256sum` (`<hash>  <filename>`), BSD `SHA256 (<filename>) = <hash>`, and single-hash `.sha256` files.
 */
export function parseSha256Sums(content: string, sourceAssetName?: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!content || typeof content !== 'string') return map;

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    // GNU format: "<64hex>  path/to/file.apk" or "<64hex> *file.apk"
    const gnu = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (gnu) {
      const hash = gnu[1].toLowerCase();
      const fileName = gnu[2].trim().split(/[\\/]/).pop()?.toLowerCase();
      if (fileName) map[fileName] = hash;
      continue;
    }
    // BSD format: "SHA256 (file.apk) = <64hex>"
    const bsd = line.match(/^SHA256\s*\(([^)]+)\)\s*=\s*([a-fA-F0-9]{64})$/i);
    if (bsd) {
      const fileName = bsd[1].trim().split(/[\\/]/).pop()?.toLowerCase();
      const hash = bsd[2].toLowerCase();
      if (fileName) map[fileName] = hash;
      continue;
    }
    // Single-hash file (e.g. "VIBE-v1.1.0-android.apk.sha256")
    const solo = line.match(/^([a-fA-F0-9]{64})$/);
    if (solo) {
      const hash = solo[1].toLowerCase();
      const sourceLower = sourceAssetName?.trim().toLowerCase();
      if (sourceLower && sourceLower.endsWith('.sha256')) {
        const targetAssetName = sourceLower.slice(0, -'.sha256'.length);
        if (targetAssetName) {
          map[targetAssetName] = hash;
          continue;
        }
      }
      map['*'] = hash;
    }
  }
  return map;
}

/**
 * Parses Markdown release notes into structured plain-text lists without raw HTML rendering.
 */
export function parseReleaseChangelog(markdown: string): ParsedChangelogSections {
  const result: ParsedChangelogSections = {
    whatsNew: [],
    newFeatures: [],
    improvements: [],
    bugFixes: [],
    rawNotes: (markdown || '').trim(),
  };

  if (!markdown || typeof markdown !== 'string') {
    return result;
  }

  type Bucket = 'whatsNew' | 'newFeatures' | 'improvements' | 'bugFixes' | 'ignore';
  let current: Bucket = 'whatsNew';

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect section headers (## What's New, ### Bug Fixes, etc.)
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const heading = headingMatch[1].toLowerCase();
      if (heading.includes('download') || heading.includes('checksum') || heading.includes('sha-256') || heading.includes('sha256') || heading.includes('verification')) {
        current = 'ignore';
      } else if (heading.includes('bug') || heading.includes('fix')) {
        current = 'bugFixes';
      } else if (heading.includes('improv') || heading.includes('perf') || heading.includes('chang') || heading.includes('polish')) {
        current = 'improvements';
      } else if (heading.includes('feature') || heading.includes('added')) {
        current = 'newFeatures';
      } else if (heading.includes('what') || heading.includes('highlight') || heading.includes('new')) {
        current = 'whatsNew';
      }
      continue;
    }

    if (current === 'ignore') {
      continue;
    }

    // Ignore SHA / checksum tables or download instruction footers
    if (line.startsWith('|') || line.startsWith('```') || /^[a-f0-9]{64}\b/i.test(line)) {
      continue;
    }

    const bullet = line.replace(/^[-*•]\s+/, '').replace(/^\d+\.\s+/, '').trim();
    const cleaned = bullet
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();

    if (!cleaned) continue;

    if (result[current].length < 12) {
      result[current].push(cleaned);
    }
  }

  return result;
}

/**
 * Selects the best compatible Android APK asset for the device's ABI list.
 */
export function selectAndroidAsset(
  assets: GitHubReleaseAsset[],
  supportedAbis: string[],
  checksumMap: Record<string, string>,
  checksumAssetUrl: string | null
): ReleaseAssetSelection {
  const apkAssets = assets.filter(
    (a) => a.name.toLowerCase().endsWith('.apk') && isTrustedGitHubReleaseUrl(a.browser_download_url)
  );

  if (apkAssets.length === 0) {
    return {
      asset: null,
      sha256: null,
      checksumAssetUrl,
      incompatibilityReason: 'This release does not include an Android APK package yet.',
    };
  }

  const abiTokens = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'];
  const universal = apkAssets.find((a) => {
    const n = a.name.toLowerCase();
    return n.includes('universal') || !abiTokens.some((tok) => n.includes(tok));
  });

  let selected: GitHubReleaseAsset | null = null;
  if (supportedAbis.length > 0) {
    for (const abi of supportedAbis) {
      const lowerAbi = abi.toLowerCase();
      const match = apkAssets.find((a) => a.name.toLowerCase().includes(lowerAbi));
      if (match) {
        selected = match;
        break;
      }
    }
  }

  if (!selected) {
    selected = universal || (supportedAbis.length === 0 ? apkAssets[0] : null);
  }

  if (!selected) {
    return {
      asset: null,
      sha256: null,
      checksumAssetUrl,
      incompatibilityReason: `No compatible APK found for device architecture (${supportedAbis.join(', ')}).`,
    };
  }

  const sha256 =
    parseAssetDigest(selected.digest) ||
    normalizeSha256Hex(checksumMap[selected.name.toLowerCase()]) ||
    normalizeSha256Hex(checksumMap['*']);
  return {
    asset: selected,
    sha256,
    checksumAssetUrl,
    incompatibilityReason: null,
  };
}

/**
 * Selects the compatible Windows installer asset (.exe preferred, .msi fallback).
 */
export function selectWindowsAsset(
  assets: GitHubReleaseAsset[],
  checksumMap: Record<string, string>,
  checksumAssetUrl: string | null
): ReleaseAssetSelection {
  const winAssets = assets.filter((a) => {
    const n = a.name.toLowerCase();
    return (
      (n.endsWith('.exe') || n.endsWith('.msi')) &&
      isTrustedGitHubReleaseUrl(a.browser_download_url)
    );
  });

  if (winAssets.length === 0) {
    return {
      asset: null,
      sha256: null,
      checksumAssetUrl,
      incompatibilityReason: 'This release does not include a Windows installer (.exe) yet.',
    };
  }

  const preferred =
    winAssets.find((a) => a.name.toLowerCase().endsWith('-setup.exe')) ||
    winAssets.find((a) => a.name.toLowerCase().endsWith('.exe')) ||
    winAssets[0];

  const sha256 =
    parseAssetDigest(preferred.digest) ||
    normalizeSha256Hex(checksumMap[preferred.name.toLowerCase()]) ||
    normalizeSha256Hex(checksumMap['*']);
  return {
    asset: preferred,
    sha256,
    checksumAssetUrl,
    incompatibilityReason: null,
  };
}

async function fetchTrustedChecksumText(url: string): Promise<string | null> {
  if (!isTrustedGitHubReleaseUrl(url)) return null;

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller?.signal,
      });
      if (resp.ok) {
        return await resp.text();
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    // WebView / browser CORS commonly blocks GitHub release asset redirects; fall back to native bridge below
  }

  if (isNativeAndroidApp()) {
    const nativeText = await fetchNativeAndroidReleaseText(url);
    if (nativeText) return nativeText;
  }

  if (isTauriDesktopApp() && typeof window !== 'undefined') {
    try {
      const tauriInternals = (
        window as unknown as {
          __TAURI_INTERNALS__?: {
            invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
          };
        }
      ).__TAURI_INTERNALS__;
      if (tauriInternals?.invoke) {
        const text = await tauriInternals.invoke<string>('fetch_trusted_release_text', {
          downloadUrl: url,
        });
        if (typeof text === 'string' && text.trim()) {
          return text;
        }
      }
    } catch {
      // ignore desktop bridge fallback errors
    }
  }

  return null;
}

async function fetchReleaseChecksums(assets: GitHubReleaseAsset[]): Promise<{
  map: Record<string, string>;
  checksumAssetUrl: string | null;
}> {
  const sumAssets = assets
    .filter((a) => {
      const n = a.name.toLowerCase();
      return (
        (n === 'sha256sums.txt' || n.endsWith('sha256sums.txt') || n.endsWith('.sha256')) &&
        isTrustedGitHubReleaseUrl(a.browser_download_url)
      );
    })
    .sort((a, b) => {
      const aPrimary = a.name.toLowerCase().includes('sha256sums') ? 0 : 1;
      const bPrimary = b.name.toLowerCase().includes('sha256sums') ? 0 : 1;
      return aPrimary - bPrimary;
    })
    .slice(0, 4);

  if (sumAssets.length === 0) {
    return { map: {}, checksumAssetUrl: null };
  }

  const combined: Record<string, string> = {};
  const primaryUrl = sumAssets[0].browser_download_url;

  for (const sumAsset of sumAssets) {
    const text = await fetchTrustedChecksumText(sumAsset.browser_download_url);
    if (text) {
      Object.assign(combined, parseSha256Sums(text, sumAsset.name));
    }
  }

  return { map: combined, checksumAssetUrl: primaryUrl };
}

/**
 * Extracts inline SHA-256 checksums embedded in GitHub Release body (for CORS-free web & Android access).
 * Supports `<hash>  <filename>` as well as `<filename>: <hash>` and Markdown table rows.
 */
export function extractChecksumsFromReleaseBody(body: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!body) return map;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/`/g, '').trim();
    if (!line) continue;

    // Pattern 1: "<64hex>  *?<filename.(apk|exe|msi)>"
    const hashFirst = line.match(/([a-fA-F0-9]{64})\s+\*?([^\s`|]+?\.(?:apk|exe|msi))\b/i);
    if (hashFirst) {
      const hash = normalizeSha256Hex(hashFirst[1]);
      const file = hashFirst[2].trim().split(/[\\/]/).pop()?.toLowerCase();
      if (hash && file) {
        map[file] = hash;
        continue;
      }
    }

    // Pattern 2: "<filename.(apk|exe|msi)> [:|-|] <64hex>"
    const fileFirst = line.match(/\b([^\s`|]+?\.(?:apk|exe|msi))[\s:|=-]+([a-fA-F0-9]{64})\b/i);
    if (fileFirst) {
      const file = fileFirst[1].trim().split(/[\\/]/).pop()?.toLowerCase();
      const hash = normalizeSha256Hex(fileFirst[2]);
      if (hash && file) {
        map[file] = hash;
      }
    }
  }

  return map;
}

/**
 * Checks the official public GitHub Releases API for the latest stable VIBE release.
 * Never embeds tokens, ignores draft/prerelease versions, and never flags older releases as updates.
 */
export async function checkForAppUpdates(): Promise<UpdateCheckResult> {
  const installed = await fetchAuthoritativeAppInfo();
  const checkedAt = new Date().toISOString();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      installed,
      latestRelease: getCachedLatestRelease(),
      checkedAt,
      errorMessage: 'You are currently offline. Connect to the internet to check for updates.',
    };
  }

  const { owner, repo } = getTrustedGitHubRepo();
  const latestEndpoint = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  const listEndpoint = `https://api.github.com/repos/${owner}/${repo}/releases?per_page=10`;

  const headers: HeadersInit = {
    Accept: 'application/vnd.github+json',
  };

  try {
    let releaseData: GitHubReleaseApiResponse | null = null;

    const latestResp = await fetch(latestEndpoint, { headers, cache: 'no-store' });
    if (latestResp.ok) {
      const candidate = (await latestResp.json()) as GitHubReleaseApiResponse;
      if (candidate && !candidate.draft && !candidate.prerelease) {
        releaseData = candidate;
      }
    } else if (latestResp.status === 404) {
      // Fallback: list releases and pick the newest non-draft, non-prerelease entry
      const listResp = await fetch(listEndpoint, { headers, cache: 'no-store' });
      if (listResp.ok) {
        const list = (await listResp.json()) as GitHubReleaseApiResponse[];
        releaseData =
          list.find((r) => !r.draft && !r.prerelease && parseSemver(r.tag_name)?.prerelease === null) ||
          null;
      } else if (listResp.status === 404) {
        setLastCheckedAt(checkedAt);
        return {
          status: 'no_releases',
          installed,
          latestRelease: null,
          checkedAt,
          errorMessage: 'No official GitHub releases have been published yet.',
        };
      }
    } else if (latestResp.status === 403 || latestResp.status === 429) {
      return {
        status: 'error',
        installed,
        latestRelease: getCachedLatestRelease(),
        checkedAt,
        errorMessage: 'GitHub API rate limit reached. Please try again in a few minutes.',
      };
    } else {
      throw new Error(`GitHub API responded with HTTP ${latestResp.status}`);
    }

    setLastCheckedAt(checkedAt);

    if (!releaseData) {
      return {
        status: 'no_releases',
        installed,
        latestRelease: null,
        checkedAt,
        errorMessage: 'No stable release found on GitHub yet.',
      };
    }

    const parsedTag = parseSemver(releaseData.tag_name);
    if (!parsedTag || parsedTag.prerelease) {
      return {
        status: 'up_to_date',
        installed,
        latestRelease: null,
        checkedAt,
      };
    }

    const assets = Array.isArray(releaseData.assets) ? releaseData.assets : [];
    const { map: fetchedSums, checksumAssetUrl } = await fetchReleaseChecksums(assets);
    const bodySums = extractChecksumsFromReleaseBody(releaseData.body || '');
    const combinedSums: Record<string, string> = { ...bodySums, ...fetchedSums };

    const androidAsset = selectAndroidAsset(
      assets,
      installed.supportedAbis,
      combinedSums,
      checksumAssetUrl
    );
    const windowsAsset = selectWindowsAsset(assets, combinedSums, checksumAssetUrl);

    const releaseInfo: VibeReleaseInfo = {
      tagName: releaseData.tag_name,
      version: parsedTag.raw,
      title: releaseData.name || `VIBE ${releaseData.tag_name}`,
      publishedAt: releaseData.published_at || checkedAt,
      htmlUrl: isTrustedGitHubReleaseUrl(releaseData.html_url)
        ? releaseData.html_url
        : `https://github.com/${owner}/${repo}/releases`,
      changelog: parseReleaseChangelog(releaseData.body || ''),
      androidAsset,
      windowsAsset,
      allAssets: assets.filter((a) => isTrustedGitHubReleaseUrl(a.browser_download_url)),
    };

    saveCachedLatestRelease(releaseInfo);

    const newer = isNewerStableVersion(releaseInfo.tagName, installed.versionName);
    return {
      status: newer ? 'update_available' : 'up_to_date',
      installed,
      latestRelease: releaseInfo,
      checkedAt,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'Could not reach GitHub Releases. Please check your internet connection.';
    return {
      status: 'error',
      installed,
      latestRelease: getCachedLatestRelease(),
      checkedAt,
      errorMessage: msg,
    };
  }
}

export function getPlatformAssetSelection(
  release: VibeReleaseInfo,
  platform: RuntimePlatform
): ReleaseAssetSelection {
  if (platform === 'windows') return release.windowsAsset;
  return release.androidAsset;
}

export async function reconcileWindowsUpdateState(): Promise<WindowsUpdateReconciliation> {
  const fallback = getInstalledAppInfo();
  if (!isTauriDesktopApp() || typeof window === 'undefined') {
    return {
      outcome: 'none',
      installedVersion: fallback.versionName,
    };
  }
  try {
    const tauriInternals = (
      window as unknown as {
        __TAURI_INTERNALS__?: {
          invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
        };
      }
    ).__TAURI_INTERNALS__;
    if (tauriInternals?.invoke) {
      const res = await tauriInternals.invoke<WindowsUpdateReconciliation>(
        'reconcile_windows_update_state'
      );
      if (res && typeof res.outcome === 'string' && typeof res.installedVersion === 'string') {
        return res;
      }
    }
  } catch {
    // Fallback cleanly if older binary lacks reconcile command
  }
  const authoritative = await fetchAuthoritativeAppInfo();
  return {
    outcome: 'none',
    installedVersion: authoritative.versionName,
  };
}

/**
 * Starts downloading and installing an update on the active platform:
 * - Android APK: Native Java downloader with live progress, SHA-256 verification, package & signing cert checks, and Android Package Installer
 * - Windows Desktop (Tauri): Native Rust downloader with SHA-256 verification & detached NSIS supervisor that closes VIBE, installs, verifies EXE version, and relaunches
 * - Web PWA: Opens the verified GitHub Release asset download cleanly
 */
export async function startPlatformUpdateDownload(
  release: VibeReleaseInfo,
  onProgress: (ev: UpdateDownloadProgress) => void
): Promise<void> {
  const installed = await fetchAuthoritativeAppInfo();
  let activeRelease = release;

  if (isNativeAndroidApp() || isTauriDesktopApp()) {
    const initialAsset = getPlatformAssetSelection(release, installed.platform).asset;
    onProgress({
      stage: 'downloading',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: initialAsset?.size || 0,
      message: 'Starting secure download from GitHub Releases...',
    });

    try {
      const refreshed = await Promise.race([
        checkForAppUpdates(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
      ]);
      if (
        refreshed &&
        (refreshed.status === 'update_available' || refreshed.status === 'up_to_date') &&
        refreshed.latestRelease &&
        isTrustedGitHubReleaseUrl(refreshed.latestRelease.htmlUrl)
      ) {
        activeRelease = refreshed.latestRelease;
      }
    } catch {
      // Fall back cleanly to the provided release snapshot if refresh fails
    }

    if (!isNewerStableVersion(activeRelease.version, installed.versionName)) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message: `VIBE v${installed.versionName} is already installed and up to date.`,
        errorCode: 'already_installed',
      });
      return;
    }
  }

  // 1. Native Android APK flow
  if (isNativeAndroidApp()) {
    const sel = activeRelease.androidAsset;
    if (!sel.asset) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message: sel.incompatibilityReason || 'No compatible Android APK asset found in this release.',
        errorCode: 'missing_asset',
      });
      return;
    }
    if (!isTrustedGitHubReleaseUrl(sel.asset.browser_download_url)) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message: 'Blocked update download from an untrusted URL.',
        errorCode: 'untrusted_url',
      });
      return;
    }

    let verifiedSha256 =
      parseAssetDigest(sel.asset.digest) || normalizeSha256Hex(sel.sha256);

    if (!verifiedSha256 && Array.isArray(activeRelease.allAssets) && activeRelease.allAssets.length > 0) {
      const { map } = await fetchReleaseChecksums(activeRelease.allAssets);
      verifiedSha256 =
        normalizeSha256Hex(map[sel.asset.name.toLowerCase()]) || normalizeSha256Hex(map['*']);
    }

    if (!verifiedSha256) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message:
          'Release is missing a verified SHA-256 checksum for this APK. Update cancelled for your safety.',
        errorCode: 'missing_checksum',
      });
      return;
    }

    onProgress({
      stage: 'downloading',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: sel.asset.size || 0,
      message: 'Starting secure download from GitHub Releases...',
    });

    const parsedNew = parseSemver(activeRelease.version);
    const minExpectedCode = parsedNew
      ? Math.max(installed.versionCode, parsedNew.major * 10000 + parsedNew.minor * 100 + parsedNew.patch)
      : installed.versionCode;

    markPendingPostUpdateVersion(activeRelease.version);

    const launched = startNativeAndroidApkUpdate(
      sel.asset.browser_download_url,
      verifiedSha256,
      minExpectedCode
    );
    if (!launched) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message:
          'Native updater bridge is not available in this older build. Please download the latest APK directly from GitHub Releases.',
        errorCode: 'bridge_unavailable',
      });
    }
    return;
  }

  // 2. Native Windows Desktop (Tauri v2) flow
  if (isTauriDesktopApp()) {
    const sel = activeRelease.windowsAsset;
    if (!sel.asset) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message:
          sel.incompatibilityReason || 'No Windows installer (.exe) was attached to this release.',
        errorCode: 'missing_asset',
      });
      return;
    }
    if (!isTrustedGitHubReleaseUrl(sel.asset.browser_download_url)) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message: 'Blocked installer download from an untrusted URL.',
        errorCode: 'untrusted_url',
      });
      return;
    }

    let verifiedWinSha256 =
      parseAssetDigest(sel.asset.digest) || normalizeSha256Hex(sel.sha256);

    if (!verifiedWinSha256 && Array.isArray(activeRelease.allAssets) && activeRelease.allAssets.length > 0) {
      const { map } = await fetchReleaseChecksums(activeRelease.allAssets);
      verifiedWinSha256 =
        normalizeSha256Hex(map[sel.asset.name.toLowerCase()]) || normalizeSha256Hex(map['*']);
    }

    if (!verifiedWinSha256) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message:
          'Release is missing a verified SHA-256 checksum for the Windows installer. Update cancelled for your safety.',
        errorCode: 'missing_checksum',
      });
      return;
    }

    try {
      const tauriInternals = (
        window as unknown as {
          __TAURI_INTERNALS__?: {
            invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
          };
        }
      ).__TAURI_INTERNALS__;

      if (!tauriInternals?.invoke) {
        throw new Error('Desktop updater IPC unavailable.');
      }

      onProgress({
        stage: 'downloading',
        progress: 5,
        bytesDownloaded: 0,
        totalBytes: sel.asset.size || 0,
        message: 'Downloading VIBE Windows installer...',
      });

      await tauriInternals.invoke('download_and_install_windows_update', {
        downloadUrl: sel.asset.browser_download_url,
        expectedSha256: verifiedWinSha256,
        fileName: sel.asset.name,
        targetVersion: activeRelease.version,
      });

      onProgress({
        stage: 'installing',
        progress: 100,
        bytesDownloaded: sel.asset.size || 0,
        totalBytes: sel.asset.size || 0,
        message:
          'Verified update ready. Closing VIBE to apply the update and restart automatically...',
      });
    } catch (err) {
      onProgress({
        stage: 'error',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: 0,
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Windows update download or verification failed.',
        errorCode: 'desktop_update_failed',
      });
    }
    return;
  }

  // 3. Web browser / PWA fallback: trigger direct download of verified asset or open release page
  const targetUrl = release.androidAsset.asset?.browser_download_url || release.htmlUrl;
  if (isTrustedGitHubReleaseUrl(targetUrl)) {
    void openExternalLink(targetUrl);
    onProgress({
      stage: 'installer_launched',
      progress: 100,
      bytesDownloaded: 0,
      totalBytes: 0,
      message: 'Download started from the official VIBE GitHub Releases page.',
    });
  }
}

export function cancelActiveUpdateDownload(): void {
  if (isNativeAndroidApp()) {
    cancelNativeAndroidApkUpdate();
  }
}

export function retryAndroidInstallAfterPermission(): void {
  if (isNativeAndroidApp()) {
    triggerNativeAndroidApkInstall();
  }
}

export function promptAndroidInstallPermission(): void {
  if (isNativeAndroidApp()) {
    openAndroidUnknownSourcesSettings();
  }
}

export function mapNativeEventToProgress(ev: NativeApkUpdateEvent): UpdateDownloadProgress {
  return {
    stage: ev.stage,
    progress: Math.max(0, Math.min(100, Number(ev.progress) || 0)),
    bytesDownloaded: Number(ev.bytesDownloaded) || 0,
    totalBytes: Number(ev.totalBytes) || 0,
    message: ev.message || '',
    errorCode: ev.errorCode,
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
