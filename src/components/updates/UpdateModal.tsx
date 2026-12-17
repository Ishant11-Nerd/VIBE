import React from 'react';
import {
  AlertCircle,
  Bug,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { InstalledAppInfo } from '../../lib/appVersion';
import { openExternalLink } from '../../lib/links';
import {
  formatFileSize,
  getPlatformAssetSelection,
  isTrustedGitHubReleaseUrl,
  UpdateDownloadProgress,
  VibeReleaseInfo,
} from '../../lib/updater';

interface UpdateModalProps {
  installed: InstalledAppInfo;
  release: VibeReleaseInfo;
  progress: UpdateDownloadProgress;
  onDownloadAndUpdate: () => void;
  onNotNow: () => void;
  onCancelDownload: () => void;
  onOpenInstallPermission: () => void;
  onRetryInstall: () => void;
}

function formatReleaseDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Recent release';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Recent release';
  }
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  installed,
  release,
  progress,
  onDownloadAndUpdate,
  onNotNow,
  onCancelDownload,
  onOpenInstallPermission,
  onRetryInstall,
}) => {
  const isWindows = installed.platform === 'windows';
  const selection = getPlatformAssetSelection(release, installed.platform);
  const isDownloading = progress.stage === 'downloading';
  const isVerifying = progress.stage === 'verifying';
  const isInstalling = progress.stage === 'installing';
  const isPermissionRequired = progress.stage === 'permission_required';
  const isReadyToInstall = progress.stage === 'ready_to_install';
  const isInstallerLaunched = progress.stage === 'installer_launched';
  const isError = progress.stage === 'error';
  const isBusy = isDownloading || isVerifying || isInstalling;

  const { whatsNew, newFeatures, improvements, bugFixes, rawNotes } = release.changelog;
  const hasStructuredNotes =
    whatsNew.length > 0 ||
    newFeatures.length > 0 ||
    improvements.length > 0 ||
    bugFixes.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vibe-update-modal-title"
    >
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-[var(--vibe-border)] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-extrabold tracking-wider uppercase" style={{ color: 'var(--vibe-accent)' }}>
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span id="vibe-update-modal-title">NEW UPDATE AVAILABLE</span>
            </div>
            <h2 className="mt-1.5 text-xl font-extrabold font-display tracking-tight truncate">
              {release.title || `VIBE v${release.version}`}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--vibe-text-muted)]">
              <span>
                Latest: <strong className="text-[var(--vibe-text)]">v{release.version}</strong>
              </span>
              <span>
                Installed: <strong className="text-[var(--vibe-text)]">v{installed.versionName}</strong>
              </span>
              <span>Released {formatReleaseDate(release.publishedAt)}</span>
            </div>
          </div>

          {!isBusy && (
            <button
              type="button"
              onClick={onNotNow}
              className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] shrink-0 cursor-pointer"
              aria-label="Close update notification"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scrollable Changelog & Release Notes */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {whatsNew.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--vibe-text-muted)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--vibe-accent)' }} />
                What&apos;s New
              </h3>
              <ul className="space-y-1 text-xs text-[var(--vibe-text)] leading-relaxed list-disc pl-4">
                {whatsNew.map((item, idx) => (
                  <li key={`wn-${idx}`}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {newFeatures.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--vibe-text-muted)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                New Features
              </h3>
              <ul className="space-y-1 text-xs text-[var(--vibe-text)] leading-relaxed list-disc pl-4">
                {newFeatures.map((item, idx) => (
                  <li key={`nf-${idx}`}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {improvements.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--vibe-text-muted)] flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-sky-500" />
                Improvements
              </h3>
              <ul className="space-y-1 text-xs text-[var(--vibe-text)] leading-relaxed list-disc pl-4">
                {improvements.map((item, idx) => (
                  <li key={`im-${idx}`}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {bugFixes.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--vibe-text-muted)] flex items-center gap-1.5">
                <Bug className="w-3.5 h-3.5 text-amber-500" />
                Bug Fixes
              </h3>
              <ul className="space-y-1 text-xs text-[var(--vibe-text)] leading-relaxed list-disc pl-4">
                {bugFixes.map((item, idx) => (
                  <li key={`bf-${idx}`}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {!hasStructuredNotes && (
            <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed whitespace-pre-wrap">
              {rawNotes || 'Stability improvements, security enhancements, and refinements across VIBE.'}
            </p>
          )}

          {/* Asset Verification Summary */}
          <div className="rounded-2xl p-3 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] flex items-center justify-between gap-3 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold truncate">
                  {selection.asset
                    ? `${selection.asset.name} (${formatFileSize(selection.asset.size)})`
                    : selection.incompatibilityReason || 'Official GitHub Release'}
                </p>
                <p className="text-[var(--vibe-text-muted)] truncate">
                  {selection.sha256
                    ? `SHA-256 verified · ${selection.sha256.slice(0, 14)}…`
                    : 'Verified GitHub Releases HTTPS distribution'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void openExternalLink(release.htmlUrl)}
              className="shrink-0 inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
              style={{ color: 'var(--vibe-accent)' }}
            >
              <span>Release</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          {/* Live Download & Verification Progress */}
          {(isDownloading || isVerifying || isInstalling) && (
            <div className="rounded-2xl p-3.5 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--vibe-accent)' }} />
                  {isInstalling
                    ? progress.message || 'Installing verified update & restarting...'
                    : isVerifying
                      ? 'Verifying SHA-256 & package signature...'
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

          {/* Install Unknown Apps Permission Needed (Android 8+) */}
          {isPermissionRequired && (
            <div className="rounded-2xl p-3.5 bg-amber-500/10 border border-amber-500/30 text-xs space-y-2.5">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Permission Required to Install Update
              </p>
              <p className="text-[var(--vibe-text-muted)] leading-relaxed">
                {progress.message ||
                  'Enable "Allow from this source" for VIBE in Android Settings to install the verified APK.'}
              </p>
              <button
                type="button"
                onClick={onOpenInstallPermission}
                className="h-9 px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                Open Install Permission Settings
              </button>
            </div>
          )}

          {/* Installer Opened / Ready Feedback */}
          {(isInstallerLaunched || isReadyToInstall) && (
            <div className="rounded-2xl p-3.5 bg-emerald-500/10 border border-emerald-500/30 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <div className="space-y-2 flex-1">
                <p className="text-[var(--vibe-text)] leading-relaxed">{progress.message}</p>
                {isReadyToInstall && (
                  <button
                    type="button"
                    onClick={onRetryInstall}
                    className="h-9 px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
                  >
                    Install Verified Update
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Error Feedback */}
          {isError && (
            <div
              role="alert"
              className="rounded-2xl p-3.5 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400 space-y-2.5 leading-relaxed"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{progress.message || 'Update could not be completed. Please try again.'}</span>
              </div>
              {selection.asset &&
                isTrustedGitHubReleaseUrl(selection.asset.browser_download_url) &&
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
                    onClick={() => openExternalLink(selection.asset!.browser_download_url)}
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
        <div className="px-6 py-4 border-t border-[var(--vibe-border)] flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onDownloadAndUpdate}
            disabled={isBusy}
            className="flex-1 h-12 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 shadow-md transition hover:opacity-95 active:scale-[0.99] cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            {isBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {isInstalling
                    ? 'INSTALLING...'
                    : isVerifying
                      ? 'VERIFYING...'
                      : `DOWNLOADING ${progress.progress}%`}
                </span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>{isWindows ? 'UPDATE NOW' : 'DOWNLOAD & UPDATE'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={isBusy ? onCancelDownload : onNotNow}
            className="sm:w-36 h-12 px-4 rounded-2xl text-sm font-semibold border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] transition cursor-pointer"
          >
            {isBusy ? 'CANCEL' : isWindows ? 'LATER' : 'NOT NOW'}
          </button>
        </div>
      </div>
    </div>
  );
};
