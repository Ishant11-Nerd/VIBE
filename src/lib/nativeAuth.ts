export interface NativeCallActionPayload {
  callId: string;
  action: 'accept' | 'decline' | 'open';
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
