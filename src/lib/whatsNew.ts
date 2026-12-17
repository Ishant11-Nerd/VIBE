import versionConfig from '../../version.json';
import { compareSemver, parseSemver, RuntimePlatform } from './appVersion';
import type { ParsedChangelogSections } from './updater';

export const LAST_SEEN_APP_VERSION_KEY = 'vibe_last_seen_app_version_v1';
export const WHATS_NEW_SHOWN_VERSION_KEY = 'vibe_whats_new_shown_version_v1';
export const PENDING_POST_UPDATE_VERSION_KEY = 'vibe_pending_post_update_version_v1';

export interface ReleaseWhatsNewEntry {
  version: string;
  releaseLabel: string;
  title: string;
  subtitle: string;
  highlights: string[];
  note?: string;
}

const RELEASE_WHATS_NEW_BY_VERSION: Record<string, ReleaseWhatsNewEntry> = {
  '1.1.1': {
    version: '1.1.1',
    releaseLabel: 'VIBE 1.1',
    title: "Welcome to VIBE 1.1.1 — What's New",
    subtitle: 'Your update is installed! Here is what changed in this release:',
    highlights: [
      'Reliable Windows Self-Updater: Updates now wait for VIBE to close cleanly, verify the updated executable on disk before restarting, and prevent repeated update loops.',
      'Working Release & GitHub Links: Tapping Release or GitHub inside update screens now opens GitHub Releases directly in your browser on Android and Windows.',
      'Clean Post-Update Experience: Verified updates trigger this What\'s New summary once on launch without stale offline cache overrides.',
      'Includes All VIBE 1.1 Features: 3-state chevron delivery/read ticks, multiple 24-hour statuses with fullscreen uncropped viewer, Quick Reactions, expanded Love Mode, and rich link previews.',
    ],
    note: 'Note: Video calling remains postponed for a future release while WebRTC voice calling, voice messages, photos, and video attachments stay fully supported.',
  },
  '1.1.0': {
    version: '1.1.0',
    releaseLabel: 'VIBE 1.1',
    title: "Welcome to VIBE 1.1 — What's New",
    subtitle: 'Your update is installed! Here is everything new in this release:',
    highlights: [
      '3-State VIBE Chevron Ticks: See Sent (single tick), Delivered (double chevron), and Read (highlighted double chevron) backed by real delivery acknowledgements.',
      'Multiple 24-Hour Statuses & Uncropped Fullscreen Viewer: Post multiple photo or text updates in a row without overwriting earlier ones, viewed cleanly in full aspect ratio.',
      'Quick Reactions & Expanded Love Mode: Instant 8-category reaction drawer plus a larger, non-repeating Little Love message pool.',
      'Rich External Link Previews & Android Share Sheet: Share YouTube and web links directly into VIBE chats with rich preview cards.',
      'Improved Chat Ergonomics & Identity: Pinned chat headers, smooth keyboard resizing, per-user Love Mode nicknames, and the Cyber Neon icon as default.',
      'More Reliable Updates & Voice Calling: Hardened peer-to-peer WebRTC voice calling and smoother in-app updates across Android and Windows.',
    ],
    note: 'Note: Video calling is temporarily postponed for a future update while voice calling, voice messages, photos, and video attachments remain fully supported.',
  },
};

export interface PostUpdateDetectionResult {
  shouldShow: boolean;
  previousVersion: string | null;
  entry: ReleaseWhatsNewEntry;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getWhatsNewForVersion(
  version: string,
  fallbackChangelog?: ParsedChangelogSections | null
): ReleaseWhatsNewEntry {
  const parsed = parseSemver(version);
  const normalized = parsed?.raw || versionConfig.versionName;
  const known = RELEASE_WHATS_NEW_BY_VERSION[normalized];
  if (known) {
    return known;
  }

  const label = parsed
    ? `VIBE ${parsed.major}.${parsed.minor}`
    : versionConfig.releaseLabel || `VIBE ${normalized}`;

  const dynamicHighlights: string[] = [];
  if (fallbackChangelog) {
    for (const bucket of [
      fallbackChangelog.whatsNew,
      fallbackChangelog.newFeatures,
      fallbackChangelog.improvements,
      fallbackChangelog.bugFixes,
    ]) {
      for (const item of bucket) {
        if (item && !dynamicHighlights.includes(item) && dynamicHighlights.length < 7) {
          dynamicHighlights.push(item);
        }
      }
    }
  }

  return {
    version: normalized,
    releaseLabel: label,
    title: `Welcome to ${label} — What's New`,
    subtitle: `VIBE has been updated to v${normalized}.`,
    highlights:
      dynamicHighlights.length > 0
        ? dynamicHighlights
        : [
            'Messaging reliability, performance, and stability improvements across chats and calls.',
            'Updated cross-platform synchronization and security enhancements.',
          ],
  };
}

function hasLegacyVibeStorageEvidence(storage: Pick<Storage, 'length' | 'key' | 'getItem'>): boolean {
  const knownKeys = [
    'vibe_last_release_cache',
    'vibe_last_update_check',
    'vibe_auto_update_check',
    'vibe_release_announcement_state_v1',
    PENDING_POST_UPDATE_VERSION_KEY,
  ];
  for (const k of knownKeys) {
    if (storage.getItem(k) !== null) return true;
  }
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key) continue;
    if (
      key !== LAST_SEEN_APP_VERSION_KEY &&
      key !== WHATS_NEW_SHOWN_VERSION_KEY &&
      (key.startsWith('vibe_') || key.startsWith('vibe-') || key.startsWith('firebase:'))
    ) {
      return true;
    }
  }
  return false;
}

export function markPendingPostUpdateVersion(
  targetVersion: string,
  storage: Pick<Storage, 'setItem'> | null = defaultStorage()
): void {
  if (!storage) return;
  const normalized = parseSemver(targetVersion)?.raw || targetVersion;
  try {
    storage.setItem(PENDING_POST_UPDATE_VERSION_KEY, normalized);
  } catch {
    // ignore storage errors
  }
}

export function clearPendingPostUpdateVersion(
  storage: Pick<Storage, 'removeItem'> | null = defaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(PENDING_POST_UPDATE_VERSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export function acknowledgeWhatsNew(
  version: string,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null = defaultStorage()
): void {
  if (!storage) return;
  const normalized = parseSemver(version)?.raw || version;
  try {
    storage.setItem(LAST_SEEN_APP_VERSION_KEY, normalized);
    storage.setItem(WHATS_NEW_SHOWN_VERSION_KEY, normalized);
    storage.removeItem(PENDING_POST_UPDATE_VERSION_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Checks whether the current Android or Windows app launch happened right after upgrading from an older version.
 * Also catches upgrades from VIBE 1.0.0 (which did not write LAST_SEEN_APP_VERSION_KEY yet) via legacy storage keys.
 */
export function detectPostUpdateWhatsNew(params: {
  installedVersion: string;
  platform: RuntimePlatform;
  fallbackChangelog?: ParsedChangelogSections | null;
  storage?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'> | null;
}): PostUpdateDetectionResult {
  const { installedVersion, platform, fallbackChangelog, storage = defaultStorage() } = params;
  const parsedCurrent = parseSemver(installedVersion);
  const currentNormalized = parsedCurrent?.raw || versionConfig.versionName;
  const entry = getWhatsNewForVersion(currentNormalized, fallbackChangelog);

  if (!storage || (platform !== 'android' && platform !== 'windows')) {
    return { shouldShow: false, previousVersion: null, entry };
  }

  const lastSeenRaw = storage.getItem(LAST_SEEN_APP_VERSION_KEY);
  const lastShownRaw = storage.getItem(WHATS_NEW_SHOWN_VERSION_KEY);
  const pendingTargetRaw = storage.getItem(PENDING_POST_UPDATE_VERSION_KEY);

  // Never show automatically twice for the same (or older) version
  if (lastShownRaw && compareSemver(currentNormalized, lastShownRaw) <= 0) {
    try {
      storage.setItem(LAST_SEEN_APP_VERSION_KEY, currentNormalized);
      storage.removeItem(PENDING_POST_UPDATE_VERSION_KEY);
    } catch {
      // ignore
    }
    return { shouldShow: false, previousVersion: lastSeenRaw, entry };
  }

  let upgradedFrom: string | null = null;

  if (lastSeenRaw) {
    if (compareSemver(currentNormalized, lastSeenRaw) > 0) {
      upgradedFrom = parseSemver(lastSeenRaw)?.raw || lastSeenRaw;
    }
  } else if (pendingTargetRaw && compareSemver(currentNormalized, pendingTargetRaw) >= 0) {
    upgradedFrom = '1.0.0';
  } else if (hasLegacyVibeStorageEvidence(storage)) {
    // Existing VIBE 1.0.0 install upgraded to 1.1+ before LAST_SEEN_APP_VERSION_KEY existed
    if (compareSemver(currentNormalized, '1.0.0') > 0) {
      upgradedFrom = '1.0.0';
    }
  }

  try {
    storage.setItem(LAST_SEEN_APP_VERSION_KEY, currentNormalized);
  } catch {
    // ignore
  }

  return {
    shouldShow: Boolean(upgradedFrom),
    previousVersion: upgradedFrom,
    entry,
  };
}
