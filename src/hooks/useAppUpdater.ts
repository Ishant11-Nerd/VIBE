import { useCallback, useEffect, useRef, useState } from 'react';
import { getInstalledAppInfo, InstalledAppInfo } from '../lib/appVersion';
import { consumeNativeApkUpdateEvent } from '../lib/nativeAuth';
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
  retryAndroidInstallAfterPermission,
  setAutoUpdateCheckEnabled,
  shouldRunPeriodicAutoCheck,
  startPlatformUpdateDownload,
  UpdateCheckStatus,
  UpdateDownloadProgress,
  VibeReleaseInfo,
} from '../lib/updater';

export interface AppUpdaterState {
  installed: InstalledAppInfo;
  status: UpdateCheckStatus;
  latestRelease: VibeReleaseInfo | null;
  remoteAnnouncement: RemoteReleaseAnnouncement | null;
  announcementOpen: boolean;
  announcementMandatory: boolean;
  lastCheckedAt: string | null;
  autoCheckEnabled: boolean;
  errorMessage: string | null;
  modalOpen: boolean;
  downloadProgress: UpdateDownloadProgress;
  checkNow: (opts?: { openModalIfAvailable?: boolean; silent?: boolean }) => Promise<void>;
  toggleAutoCheck: (enabled: boolean) => void;
  openUpdateModal: () => void;
  dismissModal: () => void;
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
  const [installed] = useState<InstalledAppInfo>(() => getInstalledAppInfo());
  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [latestRelease, setLatestRelease] = useState<VibeReleaseInfo | null>(() =>
    getCachedLatestRelease()
  );
  const [remoteAnnouncement, setRemoteAnnouncement] =
    useState<RemoteReleaseAnnouncement | null>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [announcementMandatory, setAnnouncementMandatory] = useState(false);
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
          installedVersion: installed.versionName,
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
        }
      } finally {
        checkingRef.current = false;
      }
    },
    [installed.versionName]
  );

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

  // Listen to native Android APK and Windows Tauri desktop download/verification/installer progress events
  useEffect(() => {
    const onNativeProgress = () => {
      const ev = consumeNativeApkUpdateEvent();
      if (ev) {
        setDownloadProgress(mapNativeEventToProgress(ev));
      }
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
  }, []);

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
    await startPlatformUpdateDownload(latestRelease, (progress) => {
      setDownloadProgress(progress);
    });
  }, [latestRelease]);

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

  return {
    installed,
    status,
    latestRelease,
    remoteAnnouncement,
    announcementOpen,
    announcementMandatory,
    lastCheckedAt,
    autoCheckEnabled,
    errorMessage,
    modalOpen,
    downloadProgress,
    checkNow,
    toggleAutoCheck,
    openUpdateModal,
    dismissModal,
    snoozeAnnouncement,
    dismissAnnouncement,
    startDownload,
    cancelDownload,
    openAndroidInstallPermission: promptAndroidInstallPermission,
    retryAndroidInstall: retryAndroidInstallAfterPermission,
  };
}
