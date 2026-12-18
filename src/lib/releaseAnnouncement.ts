import { doc, getDoc } from 'firebase/firestore';
import {
  compareSemver,
  getTrustedGitHubRepo,
  isNewerStableVersion,
  parseSemver,
  RuntimePlatform,
} from './appVersion';
import { db } from './firebase';
import { trackFirestoreRead } from './firestoreDiagnostics';

/**
 * Firestore document location for remotely managed release announcements.
 * Update or disable this single document from Firebase Console / Admin SDK for v1.1, v1.2, and beyond:
 *   Collection: app_config
 *   Document:   release_announcement
 */
export const RELEASE_ANNOUNCEMENT_COLLECTION = 'app_config';
export const RELEASE_ANNOUNCEMENT_DOC_ID = 'release_announcement';

const ANNOUNCEMENT_INTERACTION_STORAGE_KEY = 'vibe_release_announcement_state_v1';
export const ANNOUNCEMENT_SNOOZE_MS = 72 * 60 * 60 * 1000; // 3 days between "Maybe Later" reminders

export interface RemoteReleaseAnnouncement {
  version: string;
  title: string;
  subtitle: string;
  releaseDate: string;
  whatsNew: string[];
  androidDownloadUrl: string;
  windowsDownloadUrl: string;
  websiteUrl: string;
  minSupportedVersion: string;
  mandatory: boolean;
  enabled: boolean;
}

export interface AnnouncementInteractionState {
  version: string;
  status: 'dismissed' | 'snoozed';
  snoozedUntil?: number;
  updatedAt: number;
}

export interface AnnouncementDisplayDecision {
  shouldShow: boolean;
  isMandatory: boolean;
  reason:
    | 'disabled'
    | 'invalid_version'
    | 'up_to_date'
    | 'dismissed'
    | 'snoozed'
    | 'mandatory_flag'
    | 'below_min_supported'
    | 'new_version_available';
}

export interface PlatformAnnouncementAction {
  targetPlatform: 'android' | 'windows' | 'web';
  primaryLabel: string;
  downloadUrl: string;
  isDirectPackage: boolean;
}

/**
 * Validates that announcement links point only to official VIBE HTTPS origins
 * (GitHub Releases or the official VIBE GitHub Pages website).
 */
export function isTrustedVibeAnnouncementUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
    const { owner, repo } = getTrustedGitHubRepo();

    if (host === 'github.com') {
      return pathLower.startsWith(`/${owner}/${repo}/releases`.toLowerCase());
    }
    if (host === `${owner}.github.io`.toLowerCase()) {
      return pathLower === `/${repo}`.toLowerCase() || pathLower.startsWith(`/${repo}/`.toLowerCase());
    }
    return false;
  } catch {
    return false;
  }
}

function normalizeReleaseDateString(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw) {
    const fn = (raw as { toDate?: unknown }).toDate;
    if (typeof fn === 'function') {
      try {
        const dt = (fn as () => Date)();
        if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
          return dt.toISOString();
        }
      } catch {
        return '';
      }
    }
  }
  return '';
}

/**
 * Defensively parses a remote Firestore release announcement document.
 * Returns null if malformed or missing a valid semantic version.
 */
export function parseRemoteReleaseAnnouncement(
  raw: Record<string, unknown> | null | undefined
): RemoteReleaseAnnouncement | null {
  if (!raw || typeof raw !== 'object') return null;

  const rawVersion = typeof raw.version === 'string' ? raw.version.trim() : '';
  const parsed = parseSemver(rawVersion);
  if (!parsed) return null;

  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 120)
      : `VIBE ${parsed.major}.${parsed.minor} IS HERE!`;

  const subtitle =
    typeof raw.subtitle === 'string' ? raw.subtitle.trim().slice(0, 240) : '';

  const whatsNew = Array.isArray(raw.whatsNew)
    ? raw.whatsNew
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 200))
        .slice(0, 15)
    : [];

  const androidDownloadUrl =
    typeof raw.androidDownloadUrl === 'string' &&
    isTrustedVibeAnnouncementUrl(raw.androidDownloadUrl)
      ? raw.androidDownloadUrl.trim()
      : '';

  const windowsDownloadUrl =
    typeof raw.windowsDownloadUrl === 'string' &&
    isTrustedVibeAnnouncementUrl(raw.windowsDownloadUrl)
      ? raw.windowsDownloadUrl.trim()
      : '';

  const websiteUrl =
    typeof raw.websiteUrl === 'string' && isTrustedVibeAnnouncementUrl(raw.websiteUrl)
      ? raw.websiteUrl.trim()
      : '';

  const rawMin =
    typeof raw.minSupportedVersion === 'string' ? raw.minSupportedVersion.trim() : '';
  const minSupportedVersion = rawMin && parseSemver(rawMin) ? parseSemver(rawMin)!.raw : '';

  return {
    version: parsed.raw,
    title,
    subtitle,
    releaseDate: normalizeReleaseDateString(raw.releaseDate),
    whatsNew,
    androidDownloadUrl,
    windowsDownloadUrl,
    websiteUrl,
    minSupportedVersion,
    mandatory: raw.mandatory === true,
    enabled: raw.enabled === true,
  };
}

export async function fetchActiveReleaseAnnouncement(): Promise<RemoteReleaseAnnouncement | null> {
  try {
    const snap = await getDoc(
      doc(db, RELEASE_ANNOUNCEMENT_COLLECTION, RELEASE_ANNOUNCEMENT_DOC_ID)
    );
    trackFirestoreRead(
      'updates',
      snap.exists() ? 1 : 0,
      `${RELEASE_ANNOUNCEMENT_COLLECTION}/${RELEASE_ANNOUNCEMENT_DOC_ID}`
    );
    if (!snap.exists()) return null;
    return parseRemoteReleaseAnnouncement(snap.data() as Record<string, unknown>);
  } catch {
    // Non-fatal: release announcement should never block app boot or usage
    return null;
  }
}

export function getAnnouncementInteraction(): AnnouncementInteractionState | null {
  try {
    const raw = localStorage.getItem(ANNOUNCEMENT_INTERACTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AnnouncementInteractionState>;
    if (
      parsed &&
      typeof parsed.version === 'string' &&
      (parsed.status === 'dismissed' || parsed.status === 'snoozed')
    ) {
      return {
        version: parsed.version,
        status: parsed.status,
        snoozedUntil: typeof parsed.snoozedUntil === 'number' ? parsed.snoozedUntil : undefined,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function dismissAnnouncementForVersion(version: string): void {
  const normalized = parseSemver(version)?.raw || version;
  const next: AnnouncementInteractionState = {
    version: normalized,
    status: 'dismissed',
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(ANNOUNCEMENT_INTERACTION_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function snoozeAnnouncementForVersion(
  version: string,
  nowMs = Date.now(),
  snoozeDurationMs = ANNOUNCEMENT_SNOOZE_MS
): void {
  const normalized = parseSemver(version)?.raw || version;
  const next: AnnouncementInteractionState = {
    version: normalized,
    status: 'snoozed',
    snoozedUntil: nowMs + snoozeDurationMs,
    updatedAt: nowMs,
  };
  try {
    localStorage.setItem(ANNOUNCEMENT_INTERACTION_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

/**
 * Determines whether a remote release announcement should appear automatically on app launch.
 */
export function shouldShowReleaseAnnouncement(params: {
  announcement: RemoteReleaseAnnouncement | null;
  installedVersion: string;
  interaction: AnnouncementInteractionState | null;
  nowMs?: number;
}): AnnouncementDisplayDecision {
  const { announcement, installedVersion, interaction, nowMs = Date.now() } = params;

  if (!announcement || !announcement.enabled) {
    return { shouldShow: false, isMandatory: false, reason: 'disabled' };
  }

  const remoteParsed = parseSemver(announcement.version);
  const installedParsed = parseSemver(installedVersion);
  if (!remoteParsed || !installedParsed) {
    return { shouldShow: false, isMandatory: false, reason: 'invalid_version' };
  }

  if (!isNewerStableVersion(remoteParsed.raw, installedParsed.raw)) {
    return { shouldShow: false, isMandatory: false, reason: 'up_to_date' };
  }

  const belowMinSupported = Boolean(
    announcement.minSupportedVersion &&
      compareSemver(installedParsed.raw, announcement.minSupportedVersion) < 0
  );
  const isMandatory = announcement.mandatory || belowMinSupported;

  if (isMandatory) {
    return {
      shouldShow: true,
      isMandatory: true,
      reason: belowMinSupported ? 'below_min_supported' : 'mandatory_flag',
    };
  }

  if (interaction && interaction.version === remoteParsed.raw) {
    if (interaction.status === 'dismissed') {
      return { shouldShow: false, isMandatory: false, reason: 'dismissed' };
    }
    if (
      interaction.status === 'snoozed' &&
      typeof interaction.snoozedUntil === 'number' &&
      nowMs < interaction.snoozedUntil
    ) {
      return { shouldShow: false, isMandatory: false, reason: 'snoozed' };
    }
  }

  return {
    shouldShow: true,
    isMandatory: false,
    reason: 'new_version_available',
  };
}

/**
 * Selects the strictly appropriate update action for the active OS/platform so
 * Android users are never routed to Windows installers and vice versa.
 */
export function resolveAnnouncementPlatformAction(
  announcement: RemoteReleaseAnnouncement,
  installedPlatform: RuntimePlatform,
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
): PlatformAnnouncementAction {
  const { owner, repo } = getTrustedGitHubRepo();
  const fallbackReleasesUrl = `https://github.com/${owner}/${repo}/releases/tag/v${announcement.version}`;
  const fallbackSiteUrl = `https://${owner}.github.io/${repo}/`;

  if (installedPlatform === 'android') {
    return {
      targetPlatform: 'android',
      primaryLabel: 'Update Android',
      downloadUrl: announcement.androidDownloadUrl || fallbackReleasesUrl,
      isDirectPackage: Boolean(announcement.androidDownloadUrl),
    };
  }

  if (installedPlatform === 'windows') {
    return {
      targetPlatform: 'windows',
      primaryLabel: 'Update Windows',
      downloadUrl: announcement.windowsDownloadUrl || fallbackReleasesUrl,
      isDirectPackage: Boolean(announcement.windowsDownloadUrl),
    };
  }

  const uaLower = (userAgent || '').toLowerCase();
  if (uaLower.includes('android') && announcement.androidDownloadUrl) {
    return {
      targetPlatform: 'android',
      primaryLabel: 'Update Android',
      downloadUrl: announcement.androidDownloadUrl,
      isDirectPackage: true,
    };
  }
  if (uaLower.includes('windows') && announcement.windowsDownloadUrl) {
    return {
      targetPlatform: 'windows',
      primaryLabel: 'Update Windows',
      downloadUrl: announcement.windowsDownloadUrl,
      isDirectPackage: true,
    };
  }

  return {
    targetPlatform: 'web',
    primaryLabel: "Get Latest VIBE",
    downloadUrl: announcement.websiteUrl || fallbackSiteUrl,
    isDirectPackage: false,
  };
}
