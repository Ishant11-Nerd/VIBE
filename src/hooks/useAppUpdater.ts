import { useCallback, useEffect, useRef, useState } from 'react';
import { getInstalledAppInfo, InstalledAppInfo } from '../lib/appVersion';
import { consumeNativeApkUpdateEvent } from '../lib/nativeAuth';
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
  lastCheckedAt: string | null;
  autoCheckEnabled: boolean;
  errorMessage: string | null;
  modalOpen: boolean;
  downloadProgress: UpdateDownloadProgress;
  checkNow: (opts?: { openModalIfAvailable?: boolean; silent?: boolean }) => Promise<void>;
  toggleAutoCheck: (enabled: boolean) => void;
  openUpdateModal: () => void;
  dismissModal: () => void;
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
        const result = await checkForAppUpdates();
        setStatus(result.status);
        setLastCheckedAt(result.checkedAt);
        if (result.latestRelease) {
          setLatestRelease(result.latestRelease);
        }
        setErrorMessage(result.errorMessage || null);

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
    []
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
    setModalOpen(true);
  }, []);

  const dismissModal = useCallback(() => {
    if (latestRelease) {
      dismissUpdateForSession(latestRelease.tagName);
    }
    setModalOpen(false);
  }, [latestRelease]);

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
    lastCheckedAt,
    autoCheckEnabled,
    errorMessage,
    modalOpen,
    downloadProgress,
    checkNow,
    toggleAutoCheck,
    openUpdateModal,
    dismissModal,
    startDownload,
    cancelDownload,
    openAndroidInstallPermission: promptAndroidInstallPermission,
    retryAndroidInstall: retryAndroidInstallAfterPermission,
  };
}
