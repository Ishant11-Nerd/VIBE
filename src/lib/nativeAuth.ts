export interface NativeCallActionPayload {
  callId: string;
  action: 'accept' | 'decline' | 'open';
}

export interface NativeInstalledAppInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
  supportedAbis: string[];
  signingCertSha256: string;
}

export type NativeUpdateStage =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'permission_required'
  | 'ready_to_install'
  | 'installer_launched'
  | 'cancelled'
  | 'error';

export interface NativeApkUpdateEvent {
  stage: NativeUpdateStage;
  progress: number;
  bytesDownloaded: number;
  totalBytes: number;
  message: string;
  errorCode?: string;
}

interface VibeAndroidBridgeApi {
  showIncomingCallNotification?: (
    callId: string,
    callerName: string,
    callKind: string,
    callerPhotoUrl: string
  ) => void;
  dismissIncomingCallNotification?: (callId: string) => void;
  consumePendingCallAction?: () => string;
  setCanGoBack?: (canGoBack: boolean) => void;
  updateSystemBars?: (bgColorHex: string, lightIcons: boolean) => void;
  getNotificationPermissionStatus?: () => string;
  requestNotificationPermission?: () => void;
  showLocalNotification?: (title: string, body: string, channelType: string) => void;
  setAppLauncherIcon?: (logoId: string) => boolean;
  getAppLauncherIcon?: () => string;
  consumePendingInviteUsername?: () => string;
  setPresenceCredentials?: (
    projectId: string,
    databaseId: string,
    uid: string,
    idToken: string
  ) => void;
  clearPresenceCredentials?: () => void;
  // Native App Update & Package Installer Bridge
  getInstalledAppInfo?: () => string;
  canRequestPackageInstalls?: () => boolean;
  openInstallUnknownAppsSettings?: () => void;
  startApkUpdateDownload?: (
    downloadUrl: string,
    expectedSha256: string,
    expectedVersionCode: number
  ) => void;
  cancelApkUpdateDownload?: () => void;
  installDownloadedApk?: () => void;
  consumeLastUpdateEvent?: () => string;
}

declare global {
  interface Window {
    VibeAndroidBridge?: VibeAndroidBridgeApi;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.VibeAndroidBridge) {
    return true;
  }
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android') {
    return true;
  }
  return false;
}

export function setAndroidCanGoBack(canGoBack: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.VibeAndroidBridge?.setCanGoBack?.(canGoBack);
  } catch {
    // ignore
  }
}

export function syncAndroidSystemBars(bgColorHex: string, lightIcons: boolean): void {
  if (typeof window === 'undefined') return;
  if (!/^#[0-9a-fA-F]{6}$/.test(bgColorHex)) return;
  try {
    window.VibeAndroidBridge?.updateSystemBars?.(bgColorHex, lightIcons);
  } catch {
    // ignore
  }
}

export function consumePendingNativeCallAction(): NativeCallActionPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.VibeAndroidBridge?.consumePendingCallAction?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NativeCallActionPayload;
    if (parsed && typeof parsed.callId === 'string' && parsed.callId) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function getInstalledAndroidAppInfo(): NativeInstalledAppInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.VibeAndroidBridge?.getInstalledAppInfo?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeInstalledAppInfo>;
    if (parsed && typeof parsed.packageName === 'string') {
      return {
        packageName: parsed.packageName,
        versionName: parsed.versionName || '',
        versionCode: Number(parsed.versionCode || 0),
        supportedAbis: Array.isArray(parsed.supportedAbis) ? parsed.supportedAbis : [],
        signingCertSha256: parsed.signingCertSha256 || '',
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function canAndroidInstallPackages(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.VibeAndroidBridge?.canRequestPackageInstalls?.());
  } catch {
    return false;
  }
}

export function openAndroidUnknownSourcesSettings(): void {
  if (typeof window === 'undefined') return;
  try {
    window.VibeAndroidBridge?.openInstallUnknownAppsSettings?.();
  } catch {
    // ignore
  }
}

export function startNativeAndroidApkUpdate(
  downloadUrl: string,
  expectedSha256: string,
  expectedVersionCode = 0
): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.VibeAndroidBridge?.startApkUpdateDownload;
  if (!fn) return false;
  fn(downloadUrl, expectedSha256, expectedVersionCode);
  return true;
}

export function cancelNativeAndroidApkUpdate(): void {
  if (typeof window === 'undefined') return;
  try {
    window.VibeAndroidBridge?.cancelApkUpdateDownload?.();
  } catch {
    // ignore
  }
}

export function triggerNativeAndroidApkInstall(): void {
  if (typeof window === 'undefined') return;
  try {
    window.VibeAndroidBridge?.installDownloadedApk?.();
  } catch {
    // ignore
  }
}

export function consumeNativeApkUpdateEvent(): NativeApkUpdateEvent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.VibeAndroidBridge?.consumeLastUpdateEvent?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NativeApkUpdateEvent;
    if (parsed && typeof parsed.stage === 'string') {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}
