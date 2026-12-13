export type AppNotificationStatus = 'granted' | 'denied' | 'default' | 'unsupported';

interface NativeNotificationBridge {
  getNotificationPermissionStatus?: () => string;
  requestNotificationPermission?: () => void;
  showLocalNotification?: (title: string, body: string, channelType: string) => void;
}

const PROMPT_DISMISSED_KEY = 'vibe_notif_prompt_dismissed';

function getAndroidBridge(): NativeNotificationBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { VibeAndroidBridge?: NativeNotificationBridge })
    .VibeAndroidBridge;
  if (bridge && typeof bridge.showLocalNotification === 'function') {
    return bridge;
  }
  return null;
}

export function getNotificationStatus(): AppNotificationStatus {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.getNotificationPermissionStatus === 'function') {
    const status = androidBridge.getNotificationPermissionStatus();
    if (status === 'granted' || status === 'denied') return status;
    return 'default';
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'default';
}

export async function requestAppNotificationPermission(): Promise<AppNotificationStatus> {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.requestNotificationPermission === 'function') {
    const current = getNotificationStatus();
    if (current === 'granted') return 'granted';
    return new Promise<AppNotificationStatus>((resolve) => {
      let settled = false;
      const done = (status: AppNotificationStatus) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('vibe-notif-perm', onPerm as EventListener);
        window.clearTimeout(timer);
        resolve(status);
      };
      const onPerm = (ev: Event) => {
        const detail = (ev as CustomEvent<string>).detail;
        done(detail === 'granted' ? 'granted' : 'denied');
      };
      window.addEventListener('vibe-notif-perm', onPerm as EventListener);
      const timer = window.setTimeout(() => {
        done(getNotificationStatus());
      }, 15000);
      androidBridge.requestNotificationPermission?.();
    });
  }

  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') return 'granted';
    if (result === 'denied') return 'denied';
    return 'default';
  } catch {
    return getNotificationStatus();
  }
}

export function sendAppNotification(params: {
  title: string;
  body: string;
  kind?: 'message' | 'update' | 'friend';
  tag?: string;
}): boolean {
  const title = params.title.trim() || 'VIBE';
  const body = params.body.trim() || 'New activity on VIBE';
  const kind = params.kind || 'message';

  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.showLocalNotification === 'function') {
    if (getNotificationStatus() !== 'granted') return false;
    try {
      androidBridge.showLocalNotification(title, body, kind);
      return true;
    } catch {
      return false;
    }
  }

  if (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: params.tag,
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function isNotificationPromptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markNotificationPromptDismissed(): void {
  try {
    localStorage.setItem(PROMPT_DISMISSED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}
