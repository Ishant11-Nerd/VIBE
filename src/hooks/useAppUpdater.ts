import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAuthoritativeAppInfo,
  getInstalledAppInfo,
  InstalledAppInfo,
} from '../lib/appVersion';
import { consumeNativeApkUpdateEvent, isNativeAndroidApp } from '../lib/nativeAuth';
import {
  dismissAnnouncementForVersion,
  fetchActiveReleaseAnnouncement,
  getAnnouncementInteraction,
  RemoteReleaseAnnouncement,
  shouldShowReleaseAnnouncement,
  snoozeAnnouncementForVersion,
} from '../lib/releaseAnnouncement';
import {
  AUTO_CHECK_INTERVAL_MS,
  cancelActiveUpdateDownload,
  checkForAppUpdates,
  dismissUpdateForSession,
  getAutoUpdateCheckEnabled,
  getCachedLatestRelease,
  getLastCheckedAt,
  isUpdateDismissedForSession,
  mapNativeEventToProgress,
  promptAndroidInstallPermission,
  reconcileWindowsUpdateState,
  retryAndroidInstallAfterPermission,
  setAutoUpdateCheckEnabled,
  shouldRunPeriodicAutoCheck,
  startPlatformUpdateDownload,
  UpdateCheckStatus,
  UpdateDownloadProgress,
  VibeReleaseInfo,
} from '../lib/updater';
import {
  acknowledgeWhatsNew,
  clearPendingPostUpdateVersion,
  detectPostUpdateWhatsNew,
  getWhatsNewForVersion,
  ReleaseWhatsNewEntry,
} from '../lib/whatsNew';

export interface AppUpdaterState {
  installed: InstalledAppInfo;
  status: UpdateCheckStatus;
  latestRelease: VibeReleaseInfo | null;
  remoteAnnouncement: RemoteReleaseAnnouncement | null;
  announcementOpen: boolean;
  announcementMandatory: boolean;
  whatsNewOpen: boolean;
  whatsNewEntry: ReleaseWhatsNewEntry;
  whatsNewPreviousVersion: string | null;
  lastCheckedAt: string | null;
  autoCheckEnabled: boolean;
  errorMessage: string | null;
  modalOpen: boolean;
  downloadProgress: UpdateDownloadProgress;
  checkNow: (opts?: { openModalIfAvailable?: boolean; silent?: boolean }) => Promise<void>;
  toggleAutoCheck: (enabled: boolean) => void;
  openUpdateModal: () => void;
  dismissModal: () => void;
  openWhatsNew: () => void;
  dismissWhatsNew: () => void;
  snoozeAnnouncement: () => void;
  dismissAnnouncement: () => void;
  startDownload: () => Promise<void>;
  cancelDownload: () => void;
  openAndroidInstallPermission: () => void;
  retryAndroidInstall: () => void;
}

const INITIAL_PROGRESS: UpdateDownloadProgress = {
  stage: 'idle',
  progress: 0,
  bytesDownloaded: 0,
  totalBytes: 0,
  message: '',
};

export function useAppUpdater(active: boolean): AppUpdaterState {
  const [installed, setInstalled] = useState<InstalledAppInfo>(() => getInstalledAppInfo());
  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [latestRelease, setLatestRelease] = useState<VibeReleaseInfo | null>(() =>
    getCachedLatestRelease()
  );
  const [remoteAnnouncement, setRemoteAnnouncement] =
    useState<RemoteReleaseAnnouncement | null>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [announcementMandatory, setAnnouncementMandatory] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [whatsNewPreviousVersion, setWhatsNewPreviousVersion] = useState<string | null>(null);
  const [whatsNewEntry, setWhatsNewEntry] = useState<ReleaseWhatsNewEntry>(() =>
    getWhatsNewForVersion(getInstalledAppInfo().versionName)
  );
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(() => getLastCheckedAt());
  const [autoCheckEnabled, setAutoCheckEnabledState] = useState<boolean>(() =>
    getAutoUpdateCheckEnabled()
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [downloadProgress, setDownloadProgress] =
    useState<UpdateDownloadProgress>(INITIAL_PROGRESS);

  const checkingRef = useRef(false);
  const initialLaunchCheckDoneRef = useRef(false);
  const whatsNewCheckedRef = useRef(false);
  const preStartEventSigRef = useRef<string | null>(null);
  const downloadStartedAtRef = useRef<number>(0);

  const checkNow = useCallback(
    async (opts?: { openModalIfAvailable?: boolean; silent?: boolean }) => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      setStatus('checking');
      setErrorMessage(null);

      try {
        const [result, announcement] = await Promise.all([
          checkForAppUpdates(),
          fetchActiveReleaseAnnouncement(),
        ]);

        setInstalled(result.installed);
        setStatus(result.status);
        setLastCheckedAt(result.checkedAt);
        if (result.latestRelease) {
          setLatestRelease(result.latestRelease);
        }
        setRemoteAnnouncement(announcement);
        setErrorMessage(result.errorMessage || null);

        // Coordinate remote Firestore Release Announcement vs GitHub Release modal (never stack both)
        const interaction = getAnnouncementInteraction();
        const annDecision = shouldShowReleaseAnnouncement({
          announcement,
          installedVersion: result.installed.versionName,
          interaction,
        });
        setAnnouncementMandatory(annDecision.isMandatory);

        const canShowRemoteForManual = Boolean(
          opts?.openModalIfAvailable &&
            announcement &&
            announcement.enabled &&
            annDecision.reason !== 'up_to_date' &&
            annDecision.reason !== 'invalid_version'
        );

        if (annDecision.shouldShow || canShowRemoteForManual) {
          if (opts?.openModalIfAvailable || !opts?.silent || annDecision.isMandatory) {
            setAnnouncementOpen(true);
            setModalOpen(false);
          }
          return;
        }

        if (result.status === 'update_available' && result.latestRelease) {
          const dismissed = isUpdateDismissedForSession(result.latestRelease.tagName);
          if (opts?.openModalIfAvailable || (!opts?.silent && !dismissed)) {
            setModalOpen(true);
          }
        } else if (result.status === 'up_to_date') {
          setModalOpen(false);
          setAnnouncementOpen(false);
        }
      } finally {
        checkingRef.current = false;
      }
    },
    []
  );

  // Sync authoritative native Windows version, reconcile pending Windows update state, and show What's New strictly after verified upgrade
  useEffect(() => {
    if (!active || whatsNewCheckedRef.current) return;
    whatsNewCheckedRef.current = true;
    let cancelled = false;
    let timerId: number | null = null;

    void Promise.all([fetchAuthoritativeAppInfo(), reconcileWindowsUpdateState()]).then(
      ([info, reconcile]) => {
        if (cancelled) return;
        setInstalled(info);

        if (reconcile.outcome === 'failed') {
          clearPendingPostUpdateVersion();
          const failMsg =
            reconcile.errorMessage ||
            `Update to v${reconcile.targetVersion || ''} did not complete. Your previous VIBE installation was preserved.`;
          setErrorMessage(failMsg);
          setDownloadProgress({
            stage: 'error',
            progress: 0,
            bytesDownloaded: 0,
            totalBytes: 0,
            message: failMsg,
            errorCode: 'installer_failed',
          });
          setWhatsNewOpen(false);
          return;
        }

        if (reconcile.outcome === 'succeeded') {
          setModalOpen(false);
          setAnnouncementOpen(false);
          clearPendingPostUpdateVersion();
          const entry = getWhatsNewForVersion(info.versionName, latestRelease?.changelog);
          setWhatsNewEntry(entry);
          setWhatsNewPreviousVersion(reconcile.previousVersion || null);
          timerId = window.setTimeout(() => {
            if (!cancelled) {
              setWhatsNewOpen(true);
            }
          }, 600);
          return;
        }

        const detection = detectPostUpdateWhatsNew({
          installedVersion: info.versionName,
          platform: info.platform,
          fallbackChangelog: latestRelease?.changelog,
        });
        setWhatsNewEntry(detection.entry);
        if (detection.shouldShow) {
          setWhatsNewPreviousVersion(detection.previousVersion);
          timerId = window.setTimeout(() => {
            if (!cancelled) {
              setWhatsNewOpen(true);
            }
          }, 700);
        }
      }
    );

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [active, latestRelease?.changelog]);

  // Check on launch (after short settle delay so UI boots instantaneously) & periodically every 4 hours
  useEffect(() => {
    if (!active || !autoCheckEnabled) return;

    if (!initialLaunchCheckDoneRef.current) {
      initialLaunchCheckDoneRef.current = true;
      const bootTimer = window.setTimeout(() => {
        void checkNow({ silent: false });
      }, 2200);
      return () => window.clearTimeout(bootTimer);
    }

    const periodicId = window.setInterval(() => {
      if (shouldRunPeriodicAutoCheck()) {
        void checkNow({ silent: false });
      }
    }, Math.min(AUTO_CHECK_INTERVAL_MS, 60 * 60 * 1000));

    return () => window.clearInterval(periodicId);
  }, [active, autoCheckEnabled, checkNow]);

  const applyNativeProgressEvent = useCallback(
    (fallbackTotalBytes: number) => {
      const ev = consumeNativeApkUpdateEvent();
      if (!ev) return;
      const mapped = mapNativeEventToProgress(ev);
      const sig = `${mapped.stage}|${mapped.progress}|${mapped.bytesDownloaded}|${mapped.totalBytes}|${mapped.message}|${mapped.errorCode || ''}`;
      if (preStartEventSigRef.current && sig === preStartEventSigRef.current && mapped.stage !== 'downloading') {
        return;
      }
      preStartEventSigRef.current = null;

      setDownloadProgress((prev) => {
        const resolvedTotal = mapped.totalBytes > 0 ? mapped.totalBytes : prev.totalBytes || fallbackTotalBytes;
        const resolvedPct =
          mapped.progress > 0
            ? mapped.progress
            : resolvedTotal > 0 && mapped.bytesDownloaded > 0
              ? Math.min(99, Math.round((mapped.bytesDownloaded * 100) / resolvedTotal))
              : mapped.stage === 'verifying' || mapped.stage === 'installer_launched'
                ? 100
                : 0;
        if (
          prev.stage === mapped.stage &&
          prev.progress === resolvedPct &&
          prev.bytesDownloaded === mapped.bytesDownloaded &&
          prev.totalBytes === resolvedTotal &&
          prev.message === mapped.message &&
          prev.errorCode === mapped.errorCode
        ) {
          return prev;
        }
        return {
          ...mapped,
          progress: resolvedPct,
          totalBytes: resolvedTotal,
        };
      });
    },
    []
  );

  // Listen to native Android APK and Windows Tauri desktop download/verification/installer progress events
  useEffect(() => {
    const fallbackSize = latestRelease?.androidAsset.asset?.size || 0;
    const onNativeProgress = () => {
      applyNativeProgressEvent(fallbackSize);
    };
    const onDesktopProgress = (e: Event) => {
      const detail = (e as CustomEvent<UpdateDownloadProgress>).detail;
      if (detail && typeof detail.stage === 'string') {
        setDownloadProgress(detail);
      }
    };
    window.addEventListener('vibe-apk-update-progress', onNativeProgress);
    window.addEventListener('vibe-desktop-update-progress', onDesktopProgress);

    let unlistenTauri: (() => void) | null = null;
    let disposed = false;
    const tauriListen = (
      window as unknown as {
        __TAURI__?: {
          event?: {
            listen?: (
              event: string,
              handler: (event: { payload: UpdateDownloadProgress }) => void
            ) => Promise<() => void>;
          };
        };
      }
    ).__TAURI__?.event?.listen;

    if (typeof tauriListen === 'function') {
      void tauriListen('vibe-desktop-update-progress', (ev) => {
        if (ev?.payload && typeof ev.payload.stage === 'string') {
          setDownloadProgress(ev.payload);
        }
      }).then((unlisten) => {
        if (disposed) {
          unlisten();
        } else {
          unlistenTauri = unlisten;
        }
      });
    }

    return () => {
      disposed = true;
      window.removeEventListener('vibe-apk-update-progress', onNativeProgress);
      window.removeEventListener('vibe-desktop-update-progress', onDesktopProgress);
      if (unlistenTauri) {
        unlistenTauri();
      }
    };
  }, [applyNativeProgressEvent, latestRelease]);

  // Safety-net polling + 15s stall watchdog while a native Android APK download is active
  useEffect(() => {
    if (
      !isNativeAndroidApp() ||
      (downloadProgress.stage !== 'downloading' && downloadProgress.stage !== 'verifying')
    ) {
      return;
    }

    const fallbackSize = latestRelease?.androidAsset.asset?.size || 0;
    const pollTimer = window.setInterval(() => {
      applyNativeProgressEvent(fallbackSize);
      const startedAt = downloadStartedAtRef.current;
      if (
        startedAt > 0 &&
        Date.now() - startedAt > 15_000 &&
        downloadProgress.stage === 'downloading' &&
        downloadProgress.bytesDownloaded === 0 &&
        downloadProgress.message === 'Starting secure download from GitHub Releases...'
      ) {
        cancelActiveUpdateDownload();
        setDownloadProgress({
          stage: 'error',
          progress: 0,
          bytesDownloaded: 0,
          totalBytes: fallbackSize,
          message:
            'In-app download did not respond at 0%. Tap Retry or use Download in Browser below to install this release safely.',
          errorCode: 'download_stalled',
        });
      }
    }, 250);

    return () => window.clearInterval(pollTimer);
  }, [
    applyNativeProgressEvent,
    downloadProgress.bytesDownloaded,
    downloadProgress.message,
    downloadProgress.stage,
    latestRelease,
  ]);

  const toggleAutoCheck = useCallback((enabled: boolean) => {
    setAutoUpdateCheckEnabled(enabled);
    setAutoCheckEnabledState(enabled);
  }, []);

  const openUpdateModal = useCallback(() => {
    if (remoteAnnouncement && remoteAnnouncement.enabled) {
      const decision = shouldShowReleaseAnnouncement({
        announcement: remoteAnnouncement,
        installedVersion: installed.versionName,
        interaction: null,
      });
      if (decision.shouldShow) {
        setAnnouncementMandatory(decision.isMandatory);
        setAnnouncementOpen(true);
        return;
      }
    }
    setModalOpen(true);
  }, [remoteAnnouncement, installed.versionName]);

  const dismissModal = useCallback(() => {
    if (latestRelease) {
      dismissUpdateForSession(latestRelease.tagName);
    }
    setModalOpen(false);
  }, [latestRelease]);

  const snoozeAnnouncement = useCallback(() => {
    if (announcementMandatory) return;
    if (remoteAnnouncement) {
      snoozeAnnouncementForVersion(remoteAnnouncement.version);
    }
    setAnnouncementOpen(false);
  }, [announcementMandatory, remoteAnnouncement]);

  const dismissAnnouncement = useCallback(() => {
    if (announcementMandatory) return;
    if (remoteAnnouncement) {
      dismissAnnouncementForVersion(remoteAnnouncement.version);
    }
    setAnnouncementOpen(false);
  }, [announcementMandatory, remoteAnnouncement]);

  const startDownload = useCallback(async () => {
    if (!latestRelease) return;
    if (isNativeAndroidApp()) {
      const prev = consumeNativeApkUpdateEvent();
      if (prev) {
        const mapped = mapNativeEventToProgress(prev);
        preStartEventSigRef.current = `${mapped.stage}|${mapped.progress}|${mapped.bytesDownloaded}|${mapped.totalBytes}|${mapped.message}|${mapped.errorCode || ''}`;
      } else {
        preStartEventSigRef.current = null;
      }
      downloadStartedAtRef.current = Date.now();
    }
    await startPlatformUpdateDownload(latestRelease, (progress) => {
      setDownloadProgress(progress);
    });
    if (isNativeAndroidApp()) {
      applyNativeProgressEvent(latestRelease.androidAsset.asset?.size || 0);
    }
  }, [applyNativeProgressEvent, latestRelease]);

  const cancelDownload = useCallback(() => {
    cancelActiveUpdateDownload();
    setDownloadProgress({
      stage: 'cancelled',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      message: 'Download cancelled.',
    });
  }, []);

  const openWhatsNew = useCallback(() => {
    setWhatsNewEntry(getWhatsNewForVersion(installed.versionName, latestRelease?.changelog));
    setWhatsNewOpen(true);
  }, [installed.versionName, latestRelease?.changelog]);

  const dismissWhatsNew = useCallback(() => {
    acknowledgeWhatsNew(installed.versionName);
    setWhatsNewOpen(false);
  }, [installed.versionName]);

  return {
    installed,
    status,
    latestRelease,
    remoteAnnouncement,
    announcementOpen,
    announcementMandatory,
    whatsNewOpen,
    whatsNewEntry,
    whatsNewPreviousVersion,
    lastCheckedAt,
    autoCheckEnabled,
    errorMessage,
    modalOpen,
    downloadProgress,
    checkNow,
    toggleAutoCheck,
    openUpdateModal,
    dismissModal,
    openWhatsNew,
    dismissWhatsNew,
    snoozeAnnouncement,
    dismissAnnouncement,
    startDownload,
    cancelDownload,
    openAndroidInstallPermission: promptAndroidInstallPermission,
    retryAndroidInstall: retryAndroidInstallAfterPermission,
  };
}
