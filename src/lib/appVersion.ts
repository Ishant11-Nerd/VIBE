import versionConfig from '../../version.json';
import { getInstalledAndroidAppInfo, isNativeAndroidApp } from './nativeAuth';

export type RuntimePlatform = 'android' | 'windows' | 'web';

export interface InstalledAppInfo {
  appName: string;
  versionName: string;
  versionCode: number;
  releaseLabel: string;
  platform: RuntimePlatform;
  packageId: string;
  supportedAbis: string[];
  signingCertSha256: string;
  githubOwner: string;
  githubRepo: string;
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
  raw: string;
}

export function isTauriDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ ||
      (window as unknown as { __TAURI__?: unknown }).__TAURI__
  );
}

export function detectRuntimePlatform(): RuntimePlatform {
  if (isNativeAndroidApp()) return 'android';
  if (isTauriDesktopApp()) return 'windows';
  return 'web';
}

export function getTrustedGitHubRepo(): { owner: string; repo: string; fullName: string } {
  const owner = versionConfig.githubOwner;
  const repo = versionConfig.githubRepo;
  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
  };
}

export function getInstalledAppInfo(): InstalledAppInfo {
  const platform = detectRuntimePlatform();
  const base: InstalledAppInfo = {
    appName: versionConfig.appName,
    versionName: versionConfig.versionName,
    versionCode: versionConfig.versionCode,
    releaseLabel: versionConfig.releaseLabel,
    platform,
    packageId:
      platform === 'windows' ? versionConfig.windowsIdentifier : versionConfig.androidPackageId,
    supportedAbis: [],
    signingCertSha256: '',
    githubOwner: versionConfig.githubOwner,
    githubRepo: versionConfig.githubRepo,
  };

  if (platform === 'android') {
    const nativeInfo = getInstalledAndroidAppInfo();
    if (nativeInfo) {
      return {
        ...base,
        versionName: nativeInfo.versionName || base.versionName,
        versionCode:
          Number.isFinite(nativeInfo.versionCode) && nativeInfo.versionCode > 0
            ? nativeInfo.versionCode
            : base.versionCode,
        packageId: nativeInfo.packageName || base.packageId,
        supportedAbis: Array.isArray(nativeInfo.supportedAbis) ? nativeInfo.supportedAbis : [],
        signingCertSha256: nativeInfo.signingCertSha256 || '',
      };
    }
  }

  return base;
}

export async function fetchAuthoritativeAppInfo(): Promise<InstalledAppInfo> {
  const base = getInstalledAppInfo();
  if (base.platform !== 'windows' || typeof window === 'undefined') {
    return base;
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
      const nativeVer = await tauriInternals.invoke<string>('get_windows_app_version');
      const parsed = parseSemver(nativeVer);
      if (parsed) {
        return {
          ...base,
          versionName: parsed.raw,
          releaseLabel: `VIBE ${parsed.major}.${parsed.minor}`,
        };
      }
    }
  } catch {
    // Fallback to bundled version.json value
  }
  return base;
}

/**
 * Parses a semantic version tag such as "v2.1.0", "1.0.0", or "v1.2.0-beta.1".
 * Returns null for invalid strings.
 */
export function parseSemver(input: string): ParsedSemver | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim().replace(/^v/i, '');
  const match = trimmed.match(/^(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  const patch = match[3] ? Number.parseInt(match[3], 10) : 0;
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return null;
  }
  return {
    major,
    minor,
    patch,
    prerelease: match[4] || null,
    raw: `${major}.${minor}.${patch}${match[4] ? `-${match[4]}` : ''}`,
  };
}

/**
 * Compares two semantic versions:
 *  > 0 if a > b
 *  < 0 if a < b
 *    0 if equal
 * Stable releases are strictly greater than prereleases of the same major.minor.patch.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  if (!pa.prerelease && !pb.prerelease) return 0;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;

  return (pa.prerelease || '').localeCompare(pb.prerelease || '', undefined, { numeric: true });
}

export function isNewerStableVersion(candidateTag: string, currentVersion: string): boolean {
  const candidate = parseSemver(candidateTag);
  const current = parseSemver(currentVersion);
  if (!candidate || !current) return false;
  // Never treat prereleases as stable updates
  if (candidate.prerelease) return false;
  return compareSemver(candidate.raw, current.raw) > 0;
}
