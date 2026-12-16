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
  consumePendingSharedText?: () => string;
  openExternalUrl?: (url: string) => boolean;
  setCallAudioRoute?: (speakerOn: boolean, inCall: boolean) => void;
  setCallKeepScreenOn?: (keepOn: boolean) => void;
  getCallMediaPermissionStatus?: () => string;
  requestCallMediaPermissions?: () => void;
  openAppSettings?: () => void;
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
  requestTrustedReleaseText?: (requestId: string, url: string) => void;
  consumeTrustedReleaseText?: (requestId: string) => string;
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

export function consumePendingSharedText(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.VibeAndroidBridge?.consumePendingSharedText?.() || '';
  } catch {
    return '';
  }
}

export function setAndroidCallAudioRoute(speakerOn: boolean, inCall: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.VibeAndroidBridge?.setCallAudioRoute?.(speakerOn, inCall);
  } catch {
    // ignore
  }
}

export function setAndroidCallKeepScreenOn(keepOn: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.VibeAndroidBridge?.setCallKeepScreenOn?.(keepOn);
  } catch {
    // ignore
  }
}

export function openAndroidAppSettings(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.VibeAndroidBridge?.openAppSettings;
  if (!fn) return false;
  try {
    fn();
    return true;
  } catch {
    return false;
  }
}

export async function ensureAndroidCallMediaPermissions(): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  const bridge = window.VibeAndroidBridge;
  if (!bridge?.requestCallMediaPermissions || !bridge?.getCallMediaPermissionStatus) {
    return true;
  }
  try {
    if (bridge.getCallMediaPermissionStatus() === 'granted') {
      return true;
    }
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (granted: boolean) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('vibe-media-perm', onResult);
        window.clearTimeout(timer);
        resolve(granted);
      };
      const onResult = (ev: Event) => {
        const detail = (ev as CustomEvent<string>).detail;
        done(detail === 'granted');
      };
      const timer = window.setTimeout(() => {
        done(bridge.getCallMediaPermissionStatus?.() === 'granted');
      }, 20_000);
      window.addEventListener('vibe-media-perm', onResult);
      bridge.requestCallMediaPermissions?.();
    });
  } catch {
    return true;
  }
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

export async function fetchNativeAndroidReleaseText(
  url: string,
  timeoutMs = 10_000
): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const bridge = window.VibeAndroidBridge;
  if (!bridge?.requestTrustedReleaseText || !bridge?.consumeTrustedReleaseText) {
    return null;
  }

  const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const eventName = `vibe-release-text-${reqId}`;

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener(eventName, onReady);
      window.clearTimeout(timer);
      resolve(value);
    };

    const onReady = () => {
      try {
        const text = bridge.consumeTrustedReleaseText?.(reqId) ?? '';
        finish(text ? text : null);
      } catch {
        finish(null);
      }
    };

    const timer = window.setTimeout(() => {
      try {
        const text = bridge.consumeTrustedReleaseText?.(reqId) ?? '';
        finish(text ? text : null);
      } catch {
        finish(null);
      }
    }, timeoutMs);

    window.addEventListener(eventName, onReady);
    try {
      bridge.requestTrustedReleaseText?.(reqId, url);
    } catch {
      finish(null);
    }
  });
}
