import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppUpdaterState } from '../../hooks/useAppUpdater';
import { isNewerStableVersion } from '../../lib/appVersion';
import { openExternalLink } from '../../lib/links';
import {
  formatFileSize,
  getPlatformAssetSelection,
  isTrustedGitHubReleaseUrl,
} from '../../lib/updater';

interface ApplicationUpdatesSectionProps {
  updater: AppUpdaterState;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Never';
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Never';
  }
}

export const ApplicationUpdatesSection: React.FC<ApplicationUpdatesSectionProps> = ({
  updater,
}) => {
  const [showChangelog, setShowChangelog] = useState(false);

  const {
    installed,
    status,
    latestRelease,
    remoteAnnouncement,
    lastCheckedAt,
    autoCheckEnabled,
    errorMessage,
    downloadProgress,
    checkNow,
    toggleAutoCheck,
    openUpdateModal,
    openWhatsNew,
    startDownload,
    cancelDownload,
    openAndroidInstallPermission,
    retryAndroidInstall,
  } = updater;

  const isChecking = status === 'checking';
  const hasAnnouncementUpdate = Boolean(
    remoteAnnouncement?.enabled &&
      isNewerStableVersion(remoteAnnouncement.version, installed.versionName)
  );
  const hasUpdate = (status === 'update_available' && Boolean(latestRelease)) || hasAnnouncementUpdate;
  const isDownloading = downloadProgress.stage === 'downloading';
  const isVerifying = downloadProgress.stage === 'verifying';
  const isInstalling = downloadProgress.stage === 'installing';
  const isBusy = isDownloading || isVerifying || isInstalling;

  const assetSel = latestRelease
    ? getPlatformAssetSelection(latestRelease, installed.platform)
    : null;

  const platformLabel =
    installed.platform === 'android'
      ? 'Android App'
      : installed.platform === 'windows'
        ? 'Windows Desktop'
        : 'Web App';

  const statusMeta = (() => {
    switch (status) {
      case 'checking':
        return { text: 'Checking GitHub Releases...', tone: 'muted' as const };
      case 'update_available':
        return {
          text: `Update available: v${latestRelease?.version || ''}`,
          tone: 'accent' as const,
        };
      case 'up_to_date':
        return { text: 'You are on the latest stable version', tone: 'success' as const };
      case 'offline':
        return { text: 'Offline — connect to check for updates', tone: 'warn' as const };
      case 'no_releases':
        return { text: 'No GitHub Releases published yet', tone: 'muted' as const };
      case 'error':
        return { text: errorMessage || 'Could not check for updates', tone: 'error' as const };
      default:
        return { text: 'Ready to check for updates', tone: 'muted' as const };
    }
  })();

  return (
    <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
            <span className="tracking-wide uppercase text-xs font-extrabold">
              APPLICATION UPDATES
            </span>
          </div>
          <p className="text-xs text-[var(--vibe-text-muted)]">
            Official signed releases verified via SHA-256 from GitHub Releases
          </p>
        </div>

        <button
          type="button"
          onClick={() => void checkNow({ openModalIfAvailable: true })}
          disabled={isChecking || isBusy}
          className="h-10 px-4 rounded-xl text-xs font-semibold border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
          <span>{isChecking ? 'Checking...' : 'Check for Updates'}</span>
        </button>
      </div>

      {/* Installed Version + Update Status Grid */}
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vibe-text-muted)]">
              Installed Version
            </p>
            <button
              type="button"
              onClick={openWhatsNew}
              className="text-[11px] font-semibold hover:underline cursor-pointer"
              style={{ color: 'var(--vibe-accent)' }}
            >
              What&apos;s New
            </button>
          </div>
          <p className="text-base font-extrabold font-display">
            v{installed.versionName}
          </p>
          <p className="text-[11px] text-[var(--vibe-text-muted)]">
            {platformLabel} · Build {installed.versionCode}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vibe-text-muted)]">
            Update Status
          </p>
          <p
            className={`text-xs font-bold flex items-center gap-1.5 ${
              statusMeta.tone === 'success'
                ? 'text-emerald-600 dark:text-emerald-400'
                : statusMeta.tone === 'error'
                  ? 'text-rose-500'
                  : statusMeta.tone === 'warn'
                    ? 'text-amber-500'
                    : ''
            }`}
            style={statusMeta.tone === 'accent' ? { color: 'var(--vibe-accent)' } : undefined}
          >
            {statusMeta.tone === 'success' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
            {statusMeta.tone === 'error' && <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            <span>{statusMeta.text}</span>
          </p>
          <p className="text-[11px] text-[var(--vibe-text-muted)]">
            Last checked: {formatDateTime(lastCheckedAt)}
          </p>
        </div>
      </div>

      {/* Automatic Update Checking Toggle */}
      <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
        <div className="min-w-0">
          <p className="text-xs font-semibold">Automatic update checking</p>
          <p className="text-[11px] text-[var(--vibe-text-muted)]">
            Check for new stable VIBE releases on launch and periodically in the background
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoCheckEnabled}
          onClick={() => toggleAutoCheck(!autoCheckEnabled)}
          className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
            autoCheckEnabled ? '' : 'bg-[var(--vibe-surface-elevated)] border border-[var(--vibe-border)]'
          }`}
          style={autoCheckEnabled ? { backgroundColor: 'var(--vibe-accent)' } : undefined}
        >
          <span
            className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
              autoCheckEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Remote Release Announcement Card (when enabled in Firestore) */}
      {hasAnnouncementUpdate && remoteAnnouncement && (
        <div className="rounded-2xl p-4 bg-[var(--vibe-app-bg)] border border-[var(--vibe-accent)]/40 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-extrabold" style={{ color: 'var(--vibe-accent)' }}>
              {remoteAnnouncement.title}
            </p>
            <p className="text-[11px] text-[var(--vibe-text-muted)]">
              Version v{remoteAnnouncement.version} available
              {remoteAnnouncement.releaseDate ? ` · ${remoteAnnouncement.releaseDate}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={openUpdateModal}
            className="h-9 px-3.5 rounded-xl text-xs font-bold cursor-pointer"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            View Release & Update
          </button>
        </div>
      )}

      {/* Latest Release Info & Actions */}
      {latestRelease && (
        <div className="rounded-2xl p-4 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold">
                Latest Release: {latestRelease.title || `VIBE v${latestRelease.version}`}
              </p>
              <p className="text-[11px] text-[var(--vibe-text-muted)]">
                Version v{latestRelease.version} · Published{' '}
                {formatDateTime(latestRelease.publishedAt)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowChangelog((prev) => !prev)}
                className="h-8 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] hover:bg-[var(--vibe-surface-elevated)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>View Changelog</span>
                {showChangelog ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void openExternalLink(latestRelease.htmlUrl)}
                className="h-8 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] hover:bg-[var(--vibe-surface-elevated)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>GitHub</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>

          {assetSel?.asset && (
            <div className="flex items-center gap-2 text-[11px] text-[var(--vibe-text-muted)]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">
                Package: <strong className="text-[var(--vibe-text)]">{assetSel.asset.name}</strong>{' '}
                ({formatFileSize(assetSel.asset.size)})
                {assetSel.sha256 ? ' · SHA-256 verified' : ''}
              </span>
            </div>
          )}

          {/* Expandable Changelog */}
          {showChangelog && (
            <div className="pt-2 border-t border-[var(--vibe-border)] space-y-2.5 text-xs">
              {latestRelease.changelog.whatsNew.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase text-[var(--vibe-text-muted)]">
                    What&apos;s New
                  </p>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[var(--vibe-text)]">
                    {latestRelease.changelog.whatsNew.map((line, i) => (
                      <li key={`swn-${i}`}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              {latestRelease.changelog.newFeatures.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase text-[var(--vibe-text-muted)]">
                    New Features
                  </p>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[var(--vibe-text)]">
                    {latestRelease.changelog.newFeatures.map((line, i) => (
                      <li key={`snf-${i}`}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              {latestRelease.changelog.improvements.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase text-[var(--vibe-text-muted)]">
                    Improvements
                  </p>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[var(--vibe-text)]">
                    {latestRelease.changelog.improvements.map((line, i) => (
                      <li key={`sim-${i}`}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              {latestRelease.changelog.bugFixes.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase text-[var(--vibe-text-muted)]">
                    Bug Fixes
                  </p>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[var(--vibe-text)]">
                    {latestRelease.changelog.bugFixes.map((line, i) => (
                      <li key={`sbf-${i}`}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              {latestRelease.changelog.whatsNew.length === 0 &&
                latestRelease.changelog.newFeatures.length === 0 &&
                latestRelease.changelog.improvements.length === 0 &&
                latestRelease.changelog.bugFixes.length === 0 && (
                  <p className="text-[var(--vibe-text-muted)] whitespace-pre-wrap">
                    {latestRelease.changelog.rawNotes || 'See full notes on GitHub Releases.'}
                  </p>
                )}
            </div>
          )}

          {/* Live Download Progress inside Settings */}
          {(isDownloading || isVerifying || isInstalling) && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--vibe-accent)' }} />
                  {downloadProgress.message || 'Downloading update...'}
                </span>
                <span className="tabular-nums">{downloadProgress.progress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--vibe-surface-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${downloadProgress.progress}%`,
                    backgroundColor: 'var(--vibe-accent)',
                  }}
                />
              </div>
              {(downloadProgress.totalBytes > 0 || downloadProgress.bytesDownloaded > 0) && (
                <p className="text-[11px] text-[var(--vibe-text-muted)] tabular-nums">
                  {downloadProgress.totalBytes > 0
                    ? `${formatFileSize(downloadProgress.bytesDownloaded)} / ${formatFileSize(downloadProgress.totalBytes)}`
                    : `${formatFileSize(downloadProgress.bytesDownloaded)} downloaded`}
                </p>
              )}
            </div>
          )}

          {downloadProgress.stage === 'permission_required' && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-2">
              <p className="text-[var(--vibe-text)]">{downloadProgress.message}</p>
              <button
                type="button"
                onClick={openAndroidInstallPermission}
                className="h-9 px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                Allow Installing Updates
              </button>
            </div>
          )}

          {downloadProgress.stage === 'ready_to_install' && (
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs">
              <span>{downloadProgress.message}</span>
              <button
                type="button"
                onClick={retryAndroidInstall}
                className="shrink-0 h-8 px-3 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                Install Now
              </button>
            </div>
          )}

          {downloadProgress.stage === 'error' && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{downloadProgress.message}</span>
              </div>
              {assetSel?.asset &&
                isTrustedGitHubReleaseUrl(assetSel.asset.browser_download_url) &&
                ![
                  'missing_checksum',
                  'checksum_mismatch',
                  'signature_mismatch',
                  'package_mismatch',
                  'downgrade_blocked',
                  'untrusted_url',
                  'already_installed',
                ].includes(downloadProgress.errorCode || '') && (
                  <button
                    type="button"
                    onClick={() => openExternalLink(assetSel.asset!.browser_download_url)}
                    className="h-8 px-3 rounded-xl border border-rose-500/30 bg-[var(--vibe-surface)] text-[var(--vibe-text)] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Download via Browser (GitHub)</span>
                  </button>
                )}
            </div>
          )}

          {/* Primary Download Update Button */}
          {hasUpdate && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void startDownload()}
                disabled={isBusy}
                className="h-10 px-4 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {isBusy
                    ? isInstalling
                      ? 'Installing...'
                      : isVerifying
                        ? 'Verifying...'
                        : `Downloading ${downloadProgress.progress}%`
                    : 'Download & Update'}
                </span>
              </button>
              {isDownloading ? (
                <button
                  type="button"
                  onClick={cancelDownload}
                  className="h-10 px-3.5 rounded-xl text-xs font-semibold border border-[var(--vibe-border)] text-rose-500 cursor-pointer"
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openUpdateModal}
                  className="h-10 px-3.5 rounded-xl text-xs font-semibold border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                >
                  Open Update Details
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
