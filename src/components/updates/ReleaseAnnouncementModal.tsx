import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { InstalledAppInfo, parseSemver } from '../../lib/appVersion';
import { openExternalLink } from '../../lib/links';
import {
  RemoteReleaseAnnouncement,
  resolveAnnouncementPlatformAction,
} from '../../lib/releaseAnnouncement';
import {
  formatFileSize,
  getPlatformAssetSelection,
  isTrustedGitHubReleaseUrl,
  UpdateDownloadProgress,
  VibeReleaseInfo,
} from '../../lib/updater';
import { VibeMark } from '../common/VibeLogo';

interface ReleaseAnnouncementModalProps {
  installed: InstalledAppInfo;
  announcement: RemoteReleaseAnnouncement;
  isMandatory: boolean;
  matchingRelease: VibeReleaseInfo | null;
  progress: UpdateDownloadProgress;
  onStartInAppUpdate: () => void;
  onCancelDownload: () => void;
  onOpenInstallPermission: () => void;
  onRetryInstall: () => void;
  onMaybeLater: () => void;
  onDismissForVersion: () => void;
}

function formatDateLabel(raw: string): string {
  if (!raw) return '';
  try {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    return parsed.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return raw;
  }
}

export const ReleaseAnnouncementModal: React.FC<ReleaseAnnouncementModalProps> = ({
  installed,
  announcement,
  isMandatory,
  matchingRelease,
  progress,
  onStartInAppUpdate,
  onCancelDownload,
  onOpenInstallPermission,
  onRetryInstall,
  onMaybeLater,
  onDismissForVersion,
}) => {
  const action = resolveAnnouncementPlatformAction(announcement, installed.platform);

  // Check if GitHub Releases returned a verified native binary matching this announced version
  const releaseVersion = matchingRelease ? parseSemver(matchingRelease.version)?.raw : null;
  const announcedVersion = parseSemver(announcement.version)?.raw || announcement.version;
  const hasMatchingInAppAsset = Boolean(
    matchingRelease &&
      releaseVersion === announcedVersion &&
      (installed.platform === 'android' || installed.platform === 'windows') &&
      getPlatformAssetSelection(matchingRelease, installed.platform).asset
  );

  const isDownloading = progress.stage === 'downloading';
  const isVerifying = progress.stage === 'verifying';
  const isInstalling = progress.stage === 'installing';
  const isPermissionRequired = progress.stage === 'permission_required';
  const isReadyToInstall = progress.stage === 'ready_to_install';
  const isInstallerLaunched = progress.stage === 'installer_launched';
  const isError = progress.stage === 'error';
  const isBusy = isDownloading || isVerifying || isInstalling;

  const formattedDate = formatDateLabel(announcement.releaseDate);

  const handlePrimaryUpdate = () => {
    if (hasMatchingInAppAsset) {
      onStartInAppUpdate();
      return;
    }
    if (action.downloadUrl) {
      openExternalLink(action.downloadUrl);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vibe-announcement-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-2xl overflow-hidden">
        {/* Hero Header */}
        <div
          className="relative px-6 pt-6 pb-5 border-b border-[var(--vibe-border)]"
          style={{
            background:
              'linear-gradient(135deg, rgba(0,210,255,0.12) 0%, rgba(124,58,237,0.10) 55%, rgba(255,23,68,0.12) 100%)',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <VibeMark size={46} className="shrink-0 shadow-lg" />
              <div className="min-w-0">
                <p
                  className="text-[11px] font-extrabold tracking-wider uppercase flex items-center gap-1.5"
                  style={{ color: 'var(--vibe-accent)' }}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{isMandatory ? 'REQUIRED UPDATE' : 'NEW RELEASE ANNOUNCEMENT'}</span>
                </p>
                <h2
                  id="vibe-announcement-title"
                  className="mt-1 text-xl font-extrabold font-display tracking-tight break-words"
                >
                  {announcement.title}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--vibe-text-muted)]">
                  <span>
                    v{installed.versionName} →{' '}
                    <strong className="text-[var(--vibe-text)]">v{announcement.version}</strong>
                  </span>
                  {formattedDate && <span>Released {formattedDate}</span>}
                </div>
              </div>
            </div>

            {!isMandatory && !isBusy && (
              <button
                type="button"
                onClick={onDismissForVersion}
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-black/15 dark:hover:bg-white/10 flex items-center justify-center text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] shrink-0 cursor-pointer"
                aria-label="Dismiss announcement for this version"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {announcement.subtitle && (
            <p className="mt-3 text-xs text-[var(--vibe-text)] leading-relaxed">
              {announcement.subtitle}
            </p>
          )}
        </div>

        {/* Scrollable Feature Highlights & Download Progress */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {announcement.whatsNew.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--vibe-text-muted)]">
                What&apos;s New in v{announcement.version}
              </h3>
              <ul className="space-y-2 text-xs sm:text-sm text-[var(--vibe-text)] leading-relaxed">
                {announcement.whatsNew.map((item, idx) => (
                  <li key={`an-${idx}`} className="flex items-start gap-2.5">
                    <span
                      className="w-1.5 h-1.5 rounded-full mt-2 shrink-0"
                      style={{ backgroundColor: 'var(--vibe-accent)' }}
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {hasMatchingInAppAsset && matchingRelease && (
            <div className="rounded-2xl p-3 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] flex items-center gap-2.5 text-[11px]">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="text-[var(--vibe-text-muted)] truncate">
                Verified package:{' '}
                <strong className="text-[var(--vibe-text)]">
                  {getPlatformAssetSelection(matchingRelease, installed.platform).asset?.name}
                </strong>{' '}
                (
                {formatFileSize(
                  getPlatformAssetSelection(matchingRelease, installed.platform).asset?.size || 0
                )}
                )
              </span>
            </div>
          )}

          {(isDownloading || isVerifying || isInstalling) && (
            <div className="rounded-2xl p-3.5 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-2">
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin"
                    style={{ color: 'var(--vibe-accent)' }}
                  />
                  {isInstalling
                    ? progress.message || 'Installing update & restarting...'
                    : isVerifying
                      ? 'Verifying SHA-256 & signature...'
                      : progress.message || 'Downloading update...'}
                </span>
                <span className="tabular-nums font-bold">{progress.progress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--vibe-surface-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${progress.progress}%`,
                    backgroundColor: 'var(--vibe-accent)',
                  }}
                />
              </div>
              {(progress.totalBytes > 0 || progress.bytesDownloaded > 0 || isDownloading) && (
                <div className="flex items-center justify-between text-[11px] text-[var(--vibe-text-muted)] tabular-nums">
                  <span>
                    {progress.totalBytes > 0
                      ? `${formatFileSize(progress.bytesDownloaded)} / ${formatFileSize(progress.totalBytes)}`
                      : progress.bytesDownloaded > 0
                        ? `${formatFileSize(progress.bytesDownloaded)} downloaded`
                        : 'Preparing connection...'}
                  </span>
                  {isDownloading && (
                    <button
                      type="button"
                      onClick={onCancelDownload}
                      className="text-rose-500 font-semibold hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {isPermissionRequired && (
            <div className="rounded-2xl p-3.5 bg-amber-500/10 border border-amber-500/30 text-xs space-y-2.5">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Permission Required to Install Update
              </p>
              <p className="text-[var(--vibe-text-muted)] leading-relaxed">
                {progress.message ||
                  'Enable "Allow from this source" for VIBE in Android Settings to install the update.'}
              </p>
              <button
                type="button"
                onClick={onOpenInstallPermission}
                className="h-10 px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                Open Install Permission Settings
              </button>
            </div>
          )}

          {(isInstallerLaunched || isReadyToInstall) && (
            <div className="rounded-2xl p-3.5 bg-emerald-500/10 border border-emerald-500/30 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <div className="space-y-2 flex-1">
                <p className="text-[var(--vibe-text)] leading-relaxed">{progress.message}</p>
                {isReadyToInstall && (
                  <button
                    type="button"
                    onClick={onRetryInstall}
                    className="h-10 px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--vibe-accent)',
                      color: 'var(--vibe-accent-text)',
                    }}
                  >
                    Install Verified Update
                  </button>
                )}
              </div>
            </div>
          )}

          {isError && (
            <div
              role="alert"
              className="rounded-2xl p-3.5 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400 space-y-2.5 leading-relaxed"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{progress.message || 'Could not start update. Please try again.'}</span>
              </div>
              {matchingRelease &&
                getPlatformAssetSelection(matchingRelease, installed.platform).asset &&
                isTrustedGitHubReleaseUrl(
                  getPlatformAssetSelection(matchingRelease, installed.platform).asset!
                    .browser_download_url
                ) &&
                ![
                  'missing_checksum',
                  'checksum_mismatch',
                  'signature_mismatch',
                  'package_mismatch',
                  'downgrade_blocked',
                  'untrusted_url',
                  'already_installed',
                ].includes(progress.errorCode || '') && (
                  <button
                    type="button"
                    onClick={() =>
                      openExternalLink(
                        getPlatformAssetSelection(matchingRelease, installed.platform).asset!
                          .browser_download_url
                      )
                    }
                    className="h-8 px-3 rounded-xl border border-rose-500/30 bg-[var(--vibe-surface)] text-[var(--vibe-text)] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Download via Browser (GitHub)</span>
                  </button>
                )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[var(--vibe-border)] space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handlePrimaryUpdate}
              disabled={isBusy}
              className="flex-1 min-h-[48px] px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 shadow-md transition hover:opacity-95 active:scale-[0.99] cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {isInstalling
                      ? 'Installing...'
                      : isVerifying
                        ? 'Verifying...'
                        : `Downloading ${progress.progress}%`}
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>{action.primaryLabel}</span>
                </>
              )}
            </button>

            {announcement.websiteUrl && (
              <button
                type="button"
                onClick={() => openExternalLink(announcement.websiteUrl)}
                className="min-h-[48px] px-4 rounded-2xl text-xs sm:text-sm font-semibold border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>What&apos;s New</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-75" />
              </button>
            )}
          </div>

          {!isMandatory && (
            <div className="flex items-center justify-between text-xs pt-0.5">
              <button
                type="button"
                onClick={isBusy ? onCancelDownload : onMaybeLater}
                className="min-h-[36px] px-2 font-semibold text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
              >
                {isBusy ? 'Cancel Download' : 'Maybe Later'}
              </button>
              {!isBusy && (
                <button
                  type="button"
                  onClick={onDismissForVersion}
                  className="min-h-[36px] px-2 font-medium text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
                >
                  Skip v{announcement.version}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
